import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { supabase } from '@/lib/supabase';
import { noteEngaged } from '@/features/account/engagement';

import { currentWeek } from './period';
import { type BoardRow, type SaleKind } from './rank';

/** Ported from Pulse Board. A member can undo their own tap for this long. */
export const UNDO_WINDOW_MS = 15 * 60 * 1000;

export type FeedItem = {
  id: string;
  userId: string;
  kind: SaleKind;
  fullName: string;
  createdAt: string;
  /** Who gave this sale kudos. */
  kudosBy: string[];
};

type RpcRow = {
  user_id: string;
  full_name: string;
  memberships: number;
  orders: number;
  total: number;
  points: number;
  photo_url: string | null;
};

const toRow = (r: RpcRow): BoardRow => ({
  userId: r.user_id,
  fullName: r.full_name,
  memberships: r.memberships,
  orders: r.orders,
  total: r.total,
  points: r.points,
  photoUrl: r.photo_url,
});

/** Whether two loads came back with the same contents. */
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The device's own calendar day ("YYYY-MM-DD"), as Pulse Board sends it, so a late-evening sale lands on the right day. */
function localDate(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function friendly(message: string) {
  if (/network|fetch/i.test(message)) return 'No connection. Try again in a moment.';
  if (/row-level security|permission/i.test(message)) return 'That can’t be changed any more.';
  return message;
}

/**
 * The live board for one period, plus the recent-sales feed. Both reload when anyone's sale is
 * added or removed (Supabase Realtime on `sales`), when the tab comes back into view and when the
 * app returns to the foreground.
 */
export function useLeaderboard({ week, allTime, enabled }: { week: string; allTime: boolean; enabled: boolean }) {
  // Every board loaded so far, by key ("all" or a week's Wednesday). Switching This week / All time
  // shows the other one at once (it's fetched alongside), instead of the old numbers reshuffling
  // into the new ones when they arrive.
  const [boards, setBoards] = useState<Record<string, BoardRow[]>>({});
  const [feed, setFeed] = useState<FeedItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const request = useRef(0);
  const key = allTime ? 'all' : week;

  const load = useCallback(async () => {
    if (!supabase || !enabled) return;
    const client = supabase;
    const id = ++request.current;
    const fetchBoard = (k: string) => (k === 'all' ? client.rpc('leaderboard_all_time') : client.rpc('leaderboard', { p_week: k }));
    // The board on screen, plus the one the switch would show next.
    const other = allTime ? currentWeek() : 'all';
    const [board, second, recent, { data: auth }] = await Promise.all([
      fetchBoard(key),
      fetchBoard(other),
      client
        .from('sales')
        .select('id, user_id, kind, created_at, profiles(full_name, hide_from_leaderboard), sale_kudos(user_id)')
        .order('created_at', { ascending: false })
        .limit(30),
      client.auth.getSession(),
    ]);
    const me = auth.session?.user.id;
    if (id !== request.current) return; // A newer load already landed.
    if (board.error || recent.error) {
      setError(friendly((board.error ?? recent.error)!.message));
      return;
    }
    setError(null);
    setBoards((b) => {
      const next = { ...b, [key]: (board.data as RpcRow[]).map(toRow) };
      if (!second.error) next[other] = (second.data as RpcRow[]).map(toRow);
      // Same numbers as on screen (most reloads on focus): keep the old lists, so the whole
      // board doesn't redraw for nothing.
      for (const k of [key, other]) if (b[k] && next[k] && same(b[k], next[k])) next[k] = b[k];
      return next[key] === b[key] && next[other] === b[other] ? b : next;
    });
    const items: FeedItem[] = (recent.data ?? [])
      // Accounts kept off the board (the store reviewers' sign-in) only see their own sales here.
      .filter((s) => !(s.profiles as unknown as { hide_from_leaderboard: boolean } | null)?.hide_from_leaderboard || s.user_id === me)
      .slice(0, 15)
      .map((s) => {
        const profile = s.profiles as unknown as { full_name: string } | null;
        const kudos = (s.sale_kudos as unknown as { user_id: string }[] | null) ?? [];
        return {
          id: s.id as string,
          userId: s.user_id as string,
          kind: s.kind as SaleKind,
          fullName: profile?.full_name ?? 'Someone',
          createdAt: s.created_at as string,
          kudosBy: kudos.map((k) => k.user_id),
        };
      });
    setFeed((f) => (same(f, items) ? f : items));
  }, [allTime, key, enabled]);

  // Every tab is built in the background when the app starts, so load right away: by the time
  // the Leaderboard is opened its numbers are already drawn, instead of placeholder rows that
  // turn into the full board a moment later (that swap was the pause on first open).
  const latest = useRef(load);
  useEffect(() => {
    latest.current = load;
  });
  useEffect(() => {
    if (enabled) latest.current();
  }, [enabled]);

  // Runs on first view, whenever the period changes and each time the tab comes back into view.
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => state === 'active' && load());
    return () => sub.remove();
  }, [load]);

  useEffect(() => {
    if (!supabase || !enabled) return;
    const client = supabase;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // A burst of taps arrives as a burst of events; reload once after it settles.
    const reload = () => {
      clearTimeout(timer);
      timer = setTimeout(load, 250);
    };
    const channel = client
      .channel('leaderboard-sales')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sales' }, reload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sale_kudos' }, reload)
      .subscribe();
    return () => {
      clearTimeout(timer);
      client.removeChannel(channel);
    };
  }, [load, enabled]);

  return { rows: boards[key] ?? null, feed, error, reload: load };
}

/** Logs one sale for the signed-in person. Returns an error message, or null. */
export async function logSale(kind: SaleKind): Promise<string | null> {
  if (!supabase) return 'Not connected.';
  const { error } = await supabase.from('sales').insert({ kind, sale_date: localDate() });
  if (error) return friendly(error.message);
  noteEngaged('sale');
  return null;
}

/** Gives (or takes back) your kudos on a teammate's sale. Returns an error message, or null. */
export async function setKudos(saleId: string, on: boolean): Promise<string | null> {
  if (!supabase) return null;
  const { error } = on
    ? await supabase.from('sale_kudos').insert({ sale_id: saleId })
    : await supabase
        .from('sale_kudos')
        .delete()
        .eq('sale_id', saleId)
        .eq('user_id', (await supabase.auth.getUser()).data.user?.id ?? '');
  // Tapping twice quickly can try to add it again: that's fine.
  if (error && !/duplicate key/i.test(error.message)) return friendly(error.message);
  if (on) noteEngaged('kudos');
  return null;
}

/** Removes one sale (your own within 15 minutes; admins any). Returns an error message, or null. */
export async function undoSale(id: string): Promise<string | null> {
  if (!supabase) return 'Not connected.';
  const { error, count } = await supabase.from('sales').delete({ count: 'exact' }).eq('id', id);
  if (error) return friendly(error.message);
  return count === 0 ? 'That sale can’t be undone any more.' : null;
}

/** Lowers this week's count for one kind: the most recent taps come off first. */
export async function removeMySales(kind: SaleKind, count: number): Promise<string | null> {
  if (!supabase) return 'Not connected.';
  const { error } = await supabase.rpc('remove_my_sales', { p_kind: kind, p_count: count });
  return error ? friendly(error.message) : null;
}

/** "just now", "4m ago", "2h ago", "3d ago" */
export function timeAgo(iso: string, now = Date.now()) {
  const mins = Math.floor((now - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}
