// Shared by the notify-* Edge Functions: send one notification to a set of people, on every
// device they turned notifications on for:
// - the iPhone/Android app, through Expo (public.expo_push_tokens);
// - browsers (Android Chrome, computers, iPhone Home Screen web app), through Web Push
//   (public.web_push_subscriptions, migration 0021).
// Dead devices are pruned as the push services report them.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import * as webpush from 'jsr:@negrel/webpush@0.5.0';

export type PushMessage = { title: string; body: string; url: string; data?: Record<string, unknown> };
export type PushResult = { sent: number; pruned: number };

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
// Push services may contact this address if this app misbehaves. Not anyone's personal inbox.
const CONTACT = 'mailto:noreply@pulseinvictus.com';

type StoredKeys = { vapid: webpush.ExportedVapidKeys; public_key: string };

/**
 * The app's VAPID keys. Made here the first time they're needed and kept in the database
 * (private.web_push_keys), so the private key is never copied anywhere by a person.
 */
export async function vapidKeys(db: SupabaseClient): Promise<StoredKeys> {
  const { data } = await db.rpc('get_web_push_keys');
  if (data?.vapid) return data as StoredKeys;
  const keys = await webpush.generateVapidKeys({ extractable: true });
  const { data: saved, error } = await db.rpc('save_web_push_keys', {
    p_vapid: await webpush.exportVapidKeys(keys),
    p_public_key: await webpush.exportApplicationServerKey(keys),
  });
  if (error || !saved?.vapid) throw new Error(`couldn't store web push keys: ${error?.message}`);
  return saved as StoredKeys;
}

export async function sendPush(db: SupabaseClient, userIds: string[], message: PushMessage): Promise<PushResult> {
  if (!userIds.length) return { sent: 0, pruned: 0 };
  const [expo, web] = await Promise.all([sendExpo(db, userIds, message), sendWeb(db, userIds, message)]);
  return { sent: expo.sent + web.sent, pruned: expo.pruned + web.pruned };
}

async function sendExpo(db: SupabaseClient, userIds: string[], message: PushMessage): Promise<PushResult> {
  const { data: tokens } = await db.from('expo_push_tokens').select('token').in('user_id', userIds);
  const list = (tokens ?? []).map((t) => t.token as string);
  const dead: string[] = [];
  let sent = 0;
  // Expo accepts up to 100 messages per request.
  for (let i = 0; i < list.length; i += 100) {
    const chunk = list.slice(i, i + 100);
    const res = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(
        chunk.map((to) => ({
          to,
          title: message.title,
          body: message.body,
          sound: 'default',
          data: { ...message.data, url: message.url },
        })),
      ),
    }).catch(() => null);
    const json = await res?.json().catch(() => ({}));
    const tickets: { status: string; details?: { error?: string } }[] = json?.data ?? [];
    tickets.forEach((t, j) => {
      if (t.status === 'ok') sent++;
      else if (t.details?.error === 'DeviceNotRegistered') dead.push(chunk[j]);
    });
  }
  if (dead.length) await db.from('expo_push_tokens').delete().in('token', dead);
  return { sent, pruned: dead.length };
}

async function sendWeb(db: SupabaseClient, userIds: string[], message: PushMessage): Promise<PushResult> {
  const { data: subs } = await db.from('web_push_subscriptions').select('endpoint, p256dh, auth').in('user_id', userIds);
  if (!subs?.length) return { sent: 0, pruned: 0 };

  const stored = await vapidKeys(db);
  const server = await webpush.ApplicationServer.new({
    contactInformation: CONTACT,
    vapidKeys: await webpush.importVapidKeys(stored.vapid, { extractable: false }),
  });
  const payload = JSON.stringify({ title: message.title, body: message.body, url: message.url });

  const dead: string[] = [];
  let sent = 0;
  for (let i = 0; i < subs.length; i += 20) {
    const results = await Promise.allSettled(
      subs.slice(i, i + 20).map((s) =>
        server
          .subscribe({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } })
          .pushTextMessage(payload, { ttl: 24 * 60 * 60 }),
      ),
    );
    results.forEach((r, j) => {
      if (r.status === 'fulfilled') sent++;
      else if (r.reason instanceof webpush.PushMessageError && r.reason.isGone()) dead.push(subs[i + j].endpoint);
    });
  }
  if (dead.length) await db.from('web_push_subscriptions').delete().in('endpoint', dead);
  return { sent, pruned: dead.length };
}
