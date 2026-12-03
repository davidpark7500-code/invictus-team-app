// Supabase Edge Function: push a notification when a new event or resource is published,
// or tell the admins a member sent a photo to Invictus Culture, sent feedback, or (editors) sent
// an event, resource or profile change for approval, and tell the editor when it's decided.
// Called by database triggers (migrations 0007, 0023, 0025, 0026, 0030) with { table: 'events' |
// 'resources' | 'culture_items' | 'feedback' | 'content_submissions', id }.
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
  if (body?.table === 'content_submissions' && body?.id) return Response.json(await submissionDecisionAlert(db, body.id as string));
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

/** An editor sent an event, resource or profile change for approval (to the admins), or it was decided (to the editor). */
async function submissionDecisionAlert(db: SupabaseClient, id: string) {
  const { data: item } = await db.from('content_submissions').select('kind, target_id, title, status, note, submitted_by').eq('id', id).maybeSingle();
  if (!item) return { skipped: 'not found' };
  const thing = item.kind === 'event' ? 'an event' : item.kind === 'profile' ? 'a profile' : 'a resource';
  if (item.status === 'pending') {
    const [{ data: sender }, { data: admins }] = await Promise.all([
      db.from('profiles').select('full_name').eq('id', item.submitted_by).maybeSingle(),
      db.from('profiles').select('id').eq('role', 'admin'),
    ]);
    return sendPush(
      db,
      (admins ?? []).map((a) => a.id as string),
      {
        title: `${item.target_id ? `Change to ${thing}` : `New ${thing.replace(/^an? /, '')}`} to approve`,
        body: `${sender?.full_name ?? 'An editor'}: ${item.title}`,
        url: '/review',
      },
    );
  }
  const approved = item.status === 'approved';
  let url = '/review';
  if (approved && item.target_id) {
    // The app links to an item by its slug when it has one.
    if (item.kind === 'profile') {
      const { data: target } = await db.from('team_profiles').select('id, slug').eq('id', item.target_id).maybeSingle();
      if (target) url = `/profiles/${target.slug ?? target.id}`;
    } else {
      const table = item.kind === 'event' ? 'events' : 'resources';
      const { data: target } = await db.from(table).select('id, slug, published').eq('id', item.target_id).maybeSingle();
      if (target?.published) url = `/${table}/${target.slug ?? target.id}`;
    }
  }
  return sendPush(db, [item.submitted_by as string], {
    title: approved ? 'Approved' : 'Not approved',
    body: approved ? `“${item.title}” is approved.` : `“${item.title}” wasn’t approved${item.note ? `: ${item.note}` : '.'}`,
    url,
  });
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
