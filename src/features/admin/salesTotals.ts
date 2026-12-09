import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { currentWeek, shiftWeek } from '@/features/leaderboard/period';
import { supabase } from '@/lib/supabase';

/** Every $150 order is worth this much. */
export const ORDER_PRICE = 150;

export type WeekTotals = { week: string; memberships: number; orders: number };

export type SalesTotals = {
  /** Newest first, from the first week with a sale through this week (weeks with none show 0). */
  weeks: WeekTotals[];
  thisWeek: WeekTotals;
  toDate: { memberships: number; orders: number };
};

type RpcRow = { week_start: string; memberships: number; orders: number };

function summarise(rows: RpcRow[], now = new Date()): SalesTotals {
  const byWeek = new Map(rows.map((r) => [r.week_start, r]));
  const current = currentWeek(now);
  const first = rows[0]?.week_start ?? current;
  const weeks: WeekTotals[] = [];
  for (let w = first; w <= current; w = shiftWeek(w, 1)) {
    const r = byWeek.get(w);
    weeks.unshift({ week: w, memberships: r?.memberships ?? 0, orders: r?.orders ?? 0 });
  }
  return {
    weeks,
    thisWeek: weeks[0],
    toDate: {
      memberships: rows.reduce((n, r) => n + r.memberships, 0),
      orders: rows.reduce((n, r) => n + r.orders, 0),
    },
  };
}

/**
 * Admins: the team's memberships and $150 orders this week, each week and to date. Reloads when
 * anyone logs or removes a sale (Supabase Realtime on `sales`), when the screen comes back into
 * view and when the app returns to the foreground. `undefined` while loading, `null` on failure.
 */
export function useSalesTotals() {
  const [totals, setTotals] = useState<SalesTotals | null | undefined>(undefined);
  const request = useRef(0);

  const load = useCallback(async () => {
    if (!supabase) return setTotals(null);
    const id = ++request.current;
    const { data, error } = await supabase.rpc('admin_sales_totals');
    if (id !== request.current) return; // A newer load already landed.
    // Keep the last good numbers on screen if a refresh fails.
    if (error) return setTotals((t) => (t === undefined ? null : t));
    setTotals(summarise((data ?? []) as RpcRow[]));
  }, []);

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
    if (!supabase) return;
    const client = supabase;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // A burst of taps arrives as a burst of events; reload once after it settles.
    const reload = () => {
      clearTimeout(timer);
      timer = setTimeout(load, 250);
    };
    const channel = client.channel('admin-sales-totals').on('postgres_changes', { event: '*', schema: 'public', table: 'sales' }, reload).subscribe();
    return () => {
      clearTimeout(timer);
      client.removeChannel(channel);
    };
  }, [load]);

  return totals;
}
