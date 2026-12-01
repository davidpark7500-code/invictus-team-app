// Supabase Edge Function: tell a seller their sale got kudos.
// Called by a database trigger on INSERT into public.sale_kudos (migration 0019) with { sale_id }.
//
// - one push per sale every few minutes, so a burst of kudos is one alert:
//   "Chris and 3 others gave you kudos for your membership"
// - only if the seller keeps "Kudos on your sales" on (profiles.notify_kudos)
// - prunes device tokens Expo reports as no longer registered
//
// The caller proves itself with the shared secret in "x-notify-secret" (same as notify-sale).
import { createClient } from 'npm:@supabase/supabase-js@2';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
/** Kudos within this long of the last alert wait for the next one. */
const QUIET_MINUTES = 5;

Deno.serve(async (req) => {
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });
  const { data: ok } = await db.rpc('notify_secret_ok', { secret: req.headers.get('x-notify-secret') ?? '' });
  if (ok !== true) return new Response('forbidden', { status: 403 });

  const body = await req.json().catch(() => null);
  const saleId: string | undefined = body?.sale_id;
  if (!saleId) return Response.json({ skipped: 'no sale' });

  // Claim this alert: only if the sale hasn't had one in the last few minutes.
  const quietSince = new Date(Date.now() - QUIET_MINUTES * 60 * 1000).toISOString();
  const { data: sale } = await db
    .from('sales')
    .update({ kudos_notified_at: new Date().toISOString() })
    .eq('id', saleId)
    .or(`kudos_notified_at.is.null,kudos_notified_at.lt.${quietSince}`)
    .select('id, user_id, kind')
    .maybeSingle();
  if (!sale) return Response.json({ skipped: 'recently notified' });

  const [{ data: seller }, { data: kudos }] = await Promise.all([
    db.from('profiles').select('notify_kudos').eq('id', sale.user_id).single(),
    db.from('sale_kudos').select('user_id, created_at').eq('sale_id', saleId).order('created_at', { ascending: false }),
  ]);
  if (seller?.notify_kudos === false || !kudos?.length) return Response.json({ sent: 0 });

  const { data: tokens } = await db.from('expo_push_tokens').select('token').eq('user_id', sale.user_id);
  const list = (tokens ?? []).map((t) => t.token as string);
  if (!list.length) return Response.json({ sent: 0 });

  // Givers link to auth.users (migration 0020), so look the newest one's name up separately.
  const { data: giver } = await db.from('profiles').select('full_name').eq('id', kudos[0].user_id).maybeSingle();
  const latest = giver?.full_name ?? 'A teammate';
  const others = kudos.length - 1;
  const who = others === 0 ? latest : `${latest} and ${others} ${others === 1 ? 'other' : 'others'}`;
  const what = sale.kind === 'membership' ? 'your membership' : 'your $150+ order';

  const res = await fetch(EXPO_PUSH_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify(
      list.map((to) => ({
        to,
        title: 'Kudos',
        body: `${who} gave you kudos for ${what}`,
        sound: 'default',
        data: { url: '/leaderboard' },
      })),
    ),
  });
  const json = await res.json().catch(() => ({}));
  const tickets: { status: string; details?: { error?: string } }[] = json?.data ?? [];
  const dead = list.filter((_, j) => tickets[j]?.details?.error === 'DeviceNotRegistered');
  if (dead.length) await db.from('expo_push_tokens').delete().in('token', dead);
  return Response.json({ sent: tickets.filter((t) => t.status === 'ok').length, pruned: dead.length });
});
