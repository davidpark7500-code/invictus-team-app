// Supabase Edge Function: the weekly recap notification (migration 0022).
// pg_cron calls it Wednesday mornings, right after a board week (Wednesday to Tuesday) closes.
// Each person who keeps "Weekly recap" on gets their own line:
//   had sales:  "You finished #4 with 3 memberships and 1 order (5 pts). 2 pts behind Sam for #3."
//   no sales:   "The team logged 62 sales. Alex took #1 with 12 pts. A new week starts today."
// One run per week (claim_weekly_recap). POST {"dry": true} returns the messages without sending,
// and {"week": "2026-11-25"} picks a week (dry runs only).
// The caller proves itself with the shared secret in "x-notify-secret" (same as notify-sale).
import { createClient } from 'npm:@supabase/supabase-js@2';

import { sendPush } from '../_shared/push.ts';

type Row = { user_id: string; full_name: string; memberships: number; orders: number; points: number };
type Ranked = Row & { rank: number };

/** Same order and ties as the app's Ranking (src/features/leaderboard/rank.ts). */
function rank(rows: Row[]): Ranked[] {
  const sorted = [...rows].sort(
    (a, b) => b.points - a.points || b.memberships - a.memberships || b.orders - a.orders || a.full_name.localeCompare(b.full_name),
  );
  return sorted.map((r) => ({
    ...r,
    rank: 1 + sorted.filter((o) => o.points > r.points || (o.points === r.points && o.memberships > r.memberships)).length,
  }));
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const firstName = (full: string) => full.split(/\s*(?:&|\band\b)\s*/i)[0].trim().split(/\s+/)[0] || full;

/** Yesterday in Kansas City: the last day of the week that just closed. */
function lastDayOfWeek() {
  const now = new Date(Date.now() - 24 * 60 * 60 * 1000);
  return now.toLocaleDateString('en-CA', { timeZone: 'America/Chicago' }); // YYYY-MM-DD
}

export function messageFor(me: Ranked, board: Ranked[]) {
  const scored = board.filter((r) => r.points > 0);
  if (me.points === 0) {
    const leader = scored[0];
    const sales = board.reduce((n, r) => n + r.memberships + r.orders, 0);
    return {
      title: 'Weekly recap',
      body: leader
        ? `The team logged ${plural(sales, 'sale', 'sales')} last week. ${firstName(leader.full_name)} took #1 with ${plural(leader.points, 'pt', 'pts')}. A new week starts today.`
        : 'A new week on the leaderboard starts today. Log your first sale to get on the board.',
    };
  }
  const what = [me.memberships && plural(me.memberships, 'membership', 'memberships'), me.orders && plural(me.orders, 'order', 'orders')]
    .filter(Boolean)
    .join(' and ');
  let next = '';
  if (me.rank === 1) next = ' Defend it starting today.';
  else {
    // The nearest person ranked above.
    const above = scored.filter((r) => r.rank < me.rank).pop();
    if (above && above.points === me.points)
      next = ` Tied with ${firstName(above.full_name)} on points; one more membership takes #${above.rank}.`;
    else if (above) next = ` ${plural(above.points - me.points, 'pt', 'pts')} behind ${firstName(above.full_name)} for #${above.rank}.`;
  }
  return { title: `You finished #${me.rank} last week`, body: `${what} (${plural(me.points, 'pt', 'pts')}).${next}` };
}

Deno.serve(async (req) => {
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });
  const { data: ok } = await db.rpc('notify_secret_ok', { secret: req.headers.get('x-notify-secret') ?? '' });
  if (ok !== true) return new Response('forbidden', { status: 403 });

  const body = await req.json().catch(() => ({}));
  const dry = body?.dry === true;
  const day = dry && typeof body?.week === 'string' ? body.week : lastDayOfWeek();

  const { data: weekStart } = await db.rpc('week_start', { d: day });
  const { data: rows, error } = await db.rpc('leaderboard', { p_week: day });
  if (error) return Response.json({ error: error.message }, { status: 500 });
  const board = rank((rows ?? []) as Row[]);

  const { data: wanted } = await db.from('profiles').select('id').eq('notify_recap', true);
  const ids = new Set((wanted ?? []).map((r) => r.id as string));
  const people = board.filter((r) => ids.has(r.user_id));

  if (dry) {
    return Response.json({
      week: weekStart,
      people: people.length,
      samples: people.slice(0, 8).map((r) => ({ name: r.full_name, ...messageFor(r, board) })),
    });
  }

  const { data: claimed } = await db.rpc('claim_weekly_recap', { p_week: weekStart });
  if (claimed !== true) return Response.json({ skipped: 'already sent', week: weekStart });

  let sent = 0;
  let pruned = 0;
  for (let i = 0; i < people.length; i += 10) {
    const results = await Promise.all(
      people.slice(i, i + 10).map((r) => sendPush(db, [r.user_id], { ...messageFor(r, board), url: '/leaderboard' })),
    );
    results.forEach((r) => {
      sent += r.sent;
      pruned += r.pruned;
    });
  }
  return Response.json({ week: weekStart, people: people.length, sent, pruned });
});
