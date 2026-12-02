// Supabase Edge Function: push a notification when a new event or resource is published,
// or tell the admins a member sent a photo to Invictus Culture or sent feedback.
// Called by database triggers (migrations 0007, 0023, 0025) with { table: 'events' | 'resources' |
// 'culture_items' | 'feedback', id }.
//
// - notifies everyone who opted in (profiles.notify_events / notify_resources)
// - sends at most once per item (claims notified_at atomically)
// - sends to the phone apps and to browsers (../_shared/push.ts), pruning dead devices
//
// The caller proves itself with the shared secret in "x-notify-secret", checked by
// public.notify_secret_ok() (service role only). SUPABASE_URL and
// SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

import { sendPush } from '../_shared/push.ts';

type Kind = 'events' | 'resources';

Deno.serve(async (req) => {
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });

  const { data: ok } = await db.rpc('notify_secret_ok', { secret: req.headers.get('x-notify-secret') ?? '' });
  if (ok !== true) return new Response('forbidden', { status: 403 });

  const body = await req.json().catch(() => null);
  if (body?.table === 'culture_items' && body?.id) return Response.json(await submissionAlert(db, body.id as string));
  if (body?.table === 'feedback' && body?.id) return Response.json(await feedbackAlert(db, body.id as string));
  const table = body?.table as Kind | undefined;
  const id = body?.id as string | undefined;
  if ((table !== 'events' && table !== 'resources') || !id) {
    return Response.json({ skipped: 'not an event or resource' });
  }

  // Claim the item exactly once, and only while it's published.
  const { data: item } = await db
    .from(table)
    .update({ notified_at: new Date().toISOString() })
    .eq('id', id)
    .eq('published', true)
    .is('notified_at', null)
    .select('*')
    .maybeSingle();
  if (!item) return Response.json({ skipped: 'already notified or not published' });

  const prefColumn = table === 'events' ? 'notify_events' : 'notify_resources';
  const { data: recipients } = await db.from('profiles').select('id').eq(prefColumn, true);
  const ids = (recipients ?? []).map((r) => r.id);
  const slug = (item.slug as string | null) ?? (item.id as string);
  const message =
    table === 'events'
      ? { title: 'New event', body: `${item.title} · ${formatDay(item.event_date as string)}`, url: `/events/${slug}` }
      : { title: 'New in Resources', body: item.title as string, url: `/resources/${slug}` };
  return Response.json(await sendPush(db, ids, message));
});

/**
 * A member sent a photo for review. One alert per person per few minutes, so sending eight
 * photos at once is one notification.
 */
async function submissionAlert(db: SupabaseClient, id: string) {
  const { data: item } = await db.from('culture_items').select('id, album, created_by, created_at, pending').eq('id', id).maybeSingle();
  if (!item?.pending || !item.created_by) return { skipped: 'not pending' };
  const since = new Date(new Date(item.created_at).getTime() - 10 * 60 * 1000).toISOString();
  const { count } = await db
    .from('culture_items')
    .select('id', { count: 'exact', head: true })
    .eq('created_by', item.created_by)
    .eq('pending', true)
    .gte('created_at', since)
    .lt('created_at', item.created_at);
  if (count) return { skipped: 'already told the admins about this batch' };

  const [{ data: sender }, { data: admins }] = await Promise.all([
    db.from('profiles').select('full_name').eq('id', item.created_by).maybeSingle(),
    db.from('profiles').select('id').eq('role', 'admin'),
  ]);
  const name = sender?.full_name ?? 'A teammate';
  return sendPush(
    db,
    (admins ?? []).map((a) => a.id as string),
    { title: 'Invictus Culture', body: `${name} sent photos for “${item.album}”. Tap to review.`, url: '/culture' },
  );
}

/** Someone sent feedback (Account > Feedback & ideas): tell the admins, with the start of it. */
async function feedbackAlert(db: SupabaseClient, id: string) {
  const { data: item } = await db.from('feedback').select('user_id, kind, message').eq('id', id).maybeSingle();
  if (!item) return { skipped: 'not found' };
  const [{ data: sender }, { data: admins }] = await Promise.all([
    db.from('profiles').select('full_name').eq('id', item.user_id).maybeSingle(),
    db.from('profiles').select('id').eq('role', 'admin'),
  ]);
  const what = item.kind === 'problem' ? 'Problem reported' : item.kind === 'idea' ? 'New idea' : 'New feedback';
  const text = String(item.message).replace(/\s+/g, ' ').trim();
  return sendPush(
    db,
    (admins ?? []).map((a) => a.id as string).filter((a) => a !== item.user_id),
    { title: `${what} from ${sender?.full_name ?? 'a teammate'}`, body: text.length > 140 ? `${text.slice(0, 137)}…` : text, url: '/feedback' },
  );
}

/** "Fri, Dec 4" from "2026-12-04". */
function formatDay(date: string) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}
