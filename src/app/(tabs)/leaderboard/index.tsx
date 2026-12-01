import { useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Glass } from '@/components/glass/Glass';
import { Icon } from '@/components/ui/Icon';
import { TabHeader, useTabRootScroll } from '@/components/ui/TabHeader';
import { Text } from '@/components/ui/Text';
import { currentWeek, formatWeekEnd, formatWeekRange, LAUNCH_WEEK, shiftWeek } from '@/features/leaderboard/period';
import { FixCountSheet } from '@/features/leaderboard/FixCountSheet';
import { allTimeRows, ME_ID, placeholderFeed, weekRows } from '@/features/leaderboard/placeholder';
import { useScreenGlowStyle } from '@/features/leaderboard/GlowBackground';
import { Celebration, useCelebrationMoments } from '@/features/leaderboard/Celebration';
import { FeedRow } from '@/features/leaderboard/FeedRow';
import { Podium } from '@/features/leaderboard/Podium';
import { RankingCard } from '@/features/leaderboard/RankingCard';
import { Shimmer } from '@/components/motion/Shimmer';
import { pointsOf, rankRows, type SaleKind } from '@/features/leaderboard/rank';
import { SaleButton } from '@/features/leaderboard/SaleButton';
import { logSale, setKudos, timeAgo, UNDO_WINDOW_MS, undoSale, useLeaderboard, type FeedItem } from '@/features/leaderboard/useLeaderboard';
import { useAuth } from '@/lib/AuthProvider';
import { useTheme } from '@/theme/ThemeProvider';
import { MaxContentWidth, Radius, Spacing } from '@/theme/tokens';

type Period = 'week' | 'all';
/** What the lower half of Pulse shows. */
type View_ = 'ranking' | 'live';

export default function LeaderboardScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const tabTop = useTabRootScroll();
  const thisWeek = currentWeek();
  const [period, setPeriod] = useState<Period>('week');
  const [view, setView] = useState<View_>('ranking');
  const [week, setWeek] = useState(thisWeek);
  const { session, demoMode } = useAuth();
  const live = !demoMode && !!session;
  const meId = live ? session.user.id : ME_ID;
  const board = useLeaderboard({ week, allTime: period === 'all', enabled: live });
  // Taps show at once. They belong to the board they were made on: once fresh numbers arrive
  // (which include them), they no longer count.
  const [pending, setPending] = useState({ base: board.rows, membership: 0, order: 0 });
  const extra = pending.base === board.rows ? pending : { membership: 0, order: 0 };
  const bump = (kind: SaleKind, by: number) =>
    setPending((p) => {
      const cur = p.base === board.rows ? p : { base: board.rows, membership: 0, order: 0 };
      return { ...cur, [kind]: Math.max(0, cur[kind] + by) };
    });
  const [notice, setNotice] = useState<string | null>(null);
  const [fixing, setFixing] = useState(false);
  const [query, setQuery] = useState('');
  const [now, setNow] = useState(() => Date.now());

  // Keeps "2m ago" and the Undo buttons current.
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  const counting = period === 'all' || week === thisWeek;
  const rows = useMemo(() => {
    const base = live ? (board.rows ?? []) : period === 'week' ? weekRows(week) : allTimeRows();
    return rankRows(
      base.map((r) =>
        r.userId === meId && counting
          ? {
              ...r,
              memberships: r.memberships + extra.membership,
              orders: r.orders + extra.order,
              total: r.total + extra.membership + extra.order,
              points: r.points + pointsOf(extra.membership, extra.order),
            }
          : r,
      ),
    );
  }, [live, board.rows, period, week, meId, counting, extra.membership, extra.order]);

  const glow = useScreenGlowStyle();
  const me = rows.find((r) => r.userId === meId);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? rows.filter((r) => r.fullName.toLowerCase().includes(q)) : rows;
  }, [rows, query]);
  const feed: FeedItem[] = live
    ? board.feed
    : placeholderFeed.map((f) => ({
        id: f.id,
        userId: f.id,
        kind: f.kind,
        fullName: f.fullName,
        createdAt: new Date(now - f.minutesAgo * 60000).toISOString(),
        kudosBy: DEMO_KUDOS[f.id] ?? [],
      }));
  const fresh = useFreshIds(feed);
  // New sales that came in while you were looking at the ranking: a count on the Live activity tab.
  // `before` is what had already been seen before this visit: those don't slide in again.
  const [seen, setSeen] = useState({ now: new Set<string>(), before: new Set<string>() });
  const unseen = view === 'live' ? 0 : [...fresh].filter((id) => !seen.now.has(id)).length;
  const showView = (v: View_) => {
    setView(v);
    if (v === 'live') setSeen((s) => ({ before: s.now, now: new Set(fresh) }));
  };
  const boardKey = `${period}-${week}`;
  const moment = useCelebrationMoments(me, boardKey, counting && period === 'week');

  async function tap(kind: SaleKind) {
    setNotice(null);
    // Logging always counts toward this week, so bring the view there if it's on a past week.
    if (period === 'week' && week !== thisWeek) setWeek(thisWeek);
    bump(kind, 1);
    if (!live) return;
    const failed = await logSale(kind);
    if (failed) {
      bump(kind, -1);
      setNotice(`That sale wasn’t saved. ${failed}`);
    }
  }

  async function undo(id: string) {
    setNotice(null);
    const failed = await undoSale(id);
    if (failed) setNotice(failed);
    else board.reload();
  }

  return (
    <View style={styles.root}>
      <ScrollView
        style={[styles.scroll, glow]}
        contentInsetAdjustmentBehavior={tabTop.contentInsetAdjustmentBehavior}
        contentContainerStyle={[
          styles.content,
          { paddingTop: tabTop.paddingTop, paddingBottom: insets.bottom + (Platform.OS === 'ios' ? 72 : 120) },
        ]}>
        <View style={styles.column}>
          <TabHeader title="Pulse" subtitle="Membership Leaderboard" />

          <View style={styles.buttons}>
            <SaleButton kind="membership" count={me?.memberships ?? 0} onTap={() => tap('membership')} />
            <SaleButton kind="order" count={me?.orders ?? 0} onTap={() => tap('order')} />
          </View>

          {notice || board.error ? (
            <Text variant="footnote" style={[styles.center, { color: colors.danger }]}>
              {notice ?? board.error}
            </Text>
          ) : null}

          {live && period === 'week' && week === thisWeek && me && me.total > 0 ? (
            <Pressable onPress={() => setFixing(true)} accessibilityRole="button" style={styles.fixLink} hitSlop={6}>
              <Icon name="tune" size={15} color={colors.textSecondary} />
              <Text variant="footnote" color="textSecondary" style={{ fontWeight: '600' }}>
                Tapped too many? Fix this week’s count
              </Text>
            </Pressable>
          ) : null}

          <ViewSwitch view={view} onChange={showView} unseen={unseen} />

          {view === 'ranking' ? (
            <>
            {/* One row: the week (with arrows) on the left, Week / All time on the right. */}
            <View style={styles.periodRow}>
              {period === 'week' ? (
                <>
                  <WeekArrow dir="prev" disabled={week <= LAUNCH_WEEK} onPress={() => setWeek(shiftWeek(week, -1))} />
                  <View style={styles.weekLabel}>
                    <Text variant="subheadline" numberOfLines={1} style={styles.weekRange}>
                      {formatWeekRange(week)}
                    </Text>
                    <Text variant="caption" color="textSecondary" numberOfLines={1}>
                      {week === thisWeek ? `Closes ${formatWeekEnd(week)}` : `Closed ${formatWeekEnd(week)}`}
                    </Text>
                  </View>
                  <WeekArrow dir="next" disabled={week >= thisWeek} onPress={() => setWeek(shiftWeek(week, 1))} />
                </>
              ) : (
                <View style={[styles.weekLabel, styles.allTimeLabel]}>
                  <Text variant="headline">All time</Text>
                  <Text variant="caption" color="textSecondary">
                    Every sale since launch
                  </Text>
                </View>
              )}
              <PeriodChip period={period} onChange={setPeriod} />
            </View>

            <Text variant="caption" color="textSecondary" style={styles.center}>
              <Text variant="caption" style={{ fontWeight: '700', color: colors.brandText }}>1 point</Text> per membership ·{' '}
              <Text variant="caption" style={{ fontWeight: '700', color: colors.blueText }}>2 points</Text> per $150+ order
            </Text>

            {rows.length > 12 ? (
              <View style={[styles.search, { backgroundColor: colors.fill }]}>
                <Icon name="search" size={16} color={colors.textTertiary} />
                <TextInput
                  value={query}
                  onChangeText={setQuery}
                  placeholder="Find a name"
                  placeholderTextColor={colors.textTertiary}
                  autoCorrect={false}
                  clearButtonMode="while-editing"
                  returnKeyType="search"
                  style={[styles.searchInput, { color: colors.text }]}
                />
              </View>
            ) : null}

            {live && board.rows === null && !board.error ? (
              <BoardSkeleton />
            ) : (
              <>
                {query ? null : <Podium rows={rows} meId={meId} />}
                <RankingCard rows={shown} meId={meId} title="Ranking" boardKey={boardKey} />
              </>
            )}
            </>
          ) : (
            <Glass content radius={22} tintColor={colors.cardGlass} style={[styles.feed, { borderColor: colors.border }]}>
              <Text variant="footnote" color="textSecondary" style={styles.feedTitle}>
                Every sale as it happens. Tap the thumbs-up to give a teammate kudos.
              </Text>
              {feed.length === 0 ? (
                <Text variant="subheadline" color="textSecondary">
                  No sales yet. The first one shows up here.
                </Text>
              ) : null}
              {feed.map((f) => (
                <FeedRow
                  key={f.id}
                  item={f}
                  meId={meId}
                  fresh={fresh.has(f.id) && !seen.before.has(f.id)}
                  when={timeAgo(f.createdAt, now)}
                  canUndo={live && f.userId === meId && now - new Date(f.createdAt).getTime() < UNDO_WINDOW_MS}
                  onUndo={() => undo(f.id)}
                  onKudos={(on) => (live ? setKudos(f.id, on) : Promise.resolve(null))}
                />
              ))}
            </Glass>
          )}

          {!live ? (
            <Text variant="caption" color="textTertiary" style={styles.center}>
              Demo with sample numbers. Taps aren’t saved.
            </Text>
          ) : null}
        </View>
      </ScrollView>
      <Celebration moment={moment} week={week} />
      <FixCountSheet
        open={fixing}
        onClose={() => setFixing(false)}
        current={{ memberships: me?.memberships ?? 0, orders: me?.orders ?? 0 }}
      />
    </View>
  );
}

/** Ranking or Live activity: underlined text tabs, light enough not to compete with the sale buttons. */
function ViewSwitch({ view, onChange, unseen }: { view: View_; onChange: (v: View_) => void; unseen: number }) {
  const { colors } = useTheme();
  const tabs: { key: View_; label: string }[] = [
    { key: 'ranking', label: 'Ranking' },
    { key: 'live', label: 'Live activity' },
  ];
  return (
    <View style={[styles.tabs, { borderBottomColor: colors.border }]} accessibilityRole="tablist">
      {tabs.map((t) => {
        const on = view === t.key;
        return (
          <Pressable
            key={t.key}
            onPress={() => onChange(t.key)}
            hitSlop={8}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={t.key === 'live' && unseen ? `${t.label}, ${unseen} new` : t.label}
            style={styles.tab}>
            <View style={styles.tabLabel}>
              {t.key === 'live' ? <LiveDot /> : null}
              <Text variant="headline" style={{ color: on ? colors.text : colors.textSecondary }}>
                {t.label}
              </Text>
              {t.key === 'live' && unseen > 0 ? (
                <View style={[styles.badge, { backgroundColor: colors.brand }]}>
                  <Text style={[styles.badgeText, { color: colors.onBrand }]}>{unseen > 9 ? '9+' : unseen}</Text>
                </View>
              ) : null}
            </View>
            <View style={[styles.underline, { backgroundColor: on ? colors.brand : 'transparent' }]} />
          </Pressable>
        );
      })}
    </View>
  );
}

/** This week or All time, as a small two-part chip beside the week. */
function PeriodChip({ period, onChange }: { period: Period; onChange: (p: Period) => void }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.chip, { backgroundColor: colors.fill }]}>
      {(['week', 'all'] as Period[]).map((p) => {
        const on = period === p;
        return (
          <Pressable
            key={p}
            onPress={() => onChange(p)}
            hitSlop={4}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={p === 'week' ? 'Show by week' : 'Show all time'}
            style={[styles.chipItem, on && { backgroundColor: colors.backgroundElevated }]}>
            <Text variant="caption" style={{ fontWeight: '700', color: on ? colors.text : colors.textSecondary }}>
              {p === 'week' ? 'Week' : 'All time'}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A small "on air" dot that breathes, so Live activity reads as live. Still with Reduce Motion. */
function LiveDot() {
  const { colors } = useTheme();
  const reduce = useReducedMotion();
  const pulse = useSharedValue(0);
  useEffect(() => {
    if (!reduce) pulse.set(withRepeat(withTiming(1, { duration: 1200, easing: Easing.out(Easing.quad) }), -1, false));
  }, [pulse, reduce]);
  const ring = useAnimatedStyle(() => ({ opacity: 0.6 * (1 - pulse.value), transform: [{ scale: 1 + pulse.value * 1.6 }] }));
  return (
    <View style={styles.liveDot}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.liveRing, { backgroundColor: colors.success }, ring]} />
      <View style={[StyleSheet.absoluteFill, styles.liveRing, { backgroundColor: colors.success }]} />
    </View>
  );
}

/** Sample kudos for the demo board. */
const DEMO_KUDOS: Record<string, string[]> = { f1: ['a', 'b', 'c'], f3: ['a'] };

/**
 * Sales that arrived while the screen was open (not the ones already there when it loaded),
 * worked out by comparing with the previous feed while rendering.
 */
function useFreshIds(feed: FeedItem[]) {
  const ids = feed.map((f) => f.id).join(',');
  const [prev, setPrev] = useState({ ids, fresh: new Set<string>() });
  if (prev.ids !== ids) {
    const before = new Set(prev.ids ? prev.ids.split(',') : []);
    // The first list to arrive is what was already there: nothing is fresh.
    const fresh = prev.ids ? new Set(feed.map((f) => f.id).filter((id) => !before.has(id))) : new Set<string>();
    setPrev({ ids, fresh });
  }
  return prev.ids === ids ? prev.fresh : new Set<string>();
}

/** Placeholder rows in the board's shape while it loads. */
function BoardSkeleton() {
  const { colors } = useTheme();
  return (
    <Glass content radius={22} tintColor={colors.cardGlass} style={[styles.skeleton, { borderColor: colors.border }]}>
      <Shimmer width={90} height={16} />
      {[0, 1, 2, 3, 4].map((i) => (
        <View key={i} style={styles.skeletonRow}>
          <Shimmer width={40} height={40} radius={20} />
          <View style={styles.skeletonName}>
            <Shimmer width={`${70 - i * 8}%`} height={14} />
          </View>
          <Shimmer width={28} height={14} />
          <Shimmer width={28} height={14} />
        </View>
      ))}
    </Glass>
  );
}

function WeekArrow({ dir, disabled, onPress }: { dir: 'prev' | 'next'; disabled: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityLabel={dir === 'prev' ? 'Previous week' : 'Next week'}
      hitSlop={8}
      style={disabled && styles.disabled}>
      <Glass interactive radius={Radius.pill} style={styles.round}>
        <Icon name={dir === 'prev' ? 'chevronLeft' : 'chevron'} size={16} color={colors.text} />
      </Glass>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { flex: 1, backgroundColor: 'transparent' },
  content: { alignItems: 'center', paddingHorizontal: Spacing.lg },
  column: { width: '100%', maxWidth: MaxContentWidth, gap: Spacing.lg },
  round: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  meInitials: { fontSize: 14, fontWeight: '700' },
  buttons: { flexDirection: 'row', gap: Spacing.md },
  tabs: { flexDirection: 'row', gap: Spacing.xl, borderBottomWidth: StyleSheet.hairlineWidth, paddingHorizontal: Spacing.xs },
  tab: { paddingTop: 4 },
  tabLabel: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingBottom: 10 },
  underline: { height: 3, borderRadius: 2, marginBottom: -StyleSheet.hairlineWidth },
  periodRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  weekRange: { fontWeight: '700' },
  allTimeLabel: { alignItems: 'flex-start', paddingLeft: Spacing.xs },
  chip: { flexDirection: 'row', padding: 3, borderRadius: 999, gap: 2 },
  chipItem: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999 },
  badge: { minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontSize: 11, fontWeight: '800', fontVariant: ['tabular-nums'] },
  liveDot: { width: 8, height: 8 },
  liveRing: { borderRadius: 4 },
  weekLabel: { flex: 1, alignItems: 'center', gap: 2 },
  disabled: { opacity: 0.35 },
  feed: { borderWidth: StyleSheet.hairlineWidth, padding: Spacing.lg, gap: Spacing.md },
  feedTitle: { marginBottom: 2 },
  center: { textAlign: 'center' },
  fixLink: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: -Spacing.xs },
  search: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, borderRadius: Radius.input, paddingHorizontal: Spacing.md, height: 42 },
  searchInput: { flex: 1, fontSize: 16, height: '100%' },
  skeleton: { borderWidth: StyleSheet.hairlineWidth, padding: Spacing.lg, gap: Spacing.lg },
  skeletonRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  skeletonName: { flex: 1 },
});
