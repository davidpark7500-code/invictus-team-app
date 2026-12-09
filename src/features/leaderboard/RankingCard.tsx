import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { Fragment, useEffect, useState } from 'react';
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  LinearTransition,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { Glass } from '@/components/glass/Glass';
import { setRingAnchor } from '@/components/motion/GoldRings';
import { Icon } from '@/components/ui/Icon';
import { Pressable } from '@/components/ui/Pressable';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme/ThemeProvider';
import { Spacing } from '@/theme/tokens';

import { initialsOf, type RankedRow } from './rank';

/** Points get a little more room than MEM and ORD: they run higher and are the bold column. */
const PTS_EXTRA = 6;

function statWidth(screen: number) {
  if (screen < 360) return 36;
  if (screen < 400) return 40;
  return 44;
}

function RankBadge({ rank }: { rank: number }) {
  const { colors } = useTheme();
  const palette = [
    { bg: colors.brand, fg: colors.onBrand },
    { bg: colors.rank2, fg: '#FFFFFF' },
    { bg: colors.rank3, fg: '#FFFFFF' },
  ];
  const tone = palette[rank - 1] ?? { bg: colors.badgeBg, fg: colors.text };
  return (
    <View style={[styles.badge, { backgroundColor: tone.bg, borderColor: colors.background }]}>
      <Text style={[styles.badgeText, { color: tone.fg }]}>{rank}</Text>
    </View>
  );
}

function Avatar({ row, me }: { row: RankedRow; me: boolean }) {
  const { colors } = useTheme();
  return (
    // Your photo is where the gold rings start when you take #1 (if the podium isn't on screen).
    <View ref={me ? (v) => setRingAnchor('row', v) : undefined} style={styles.avatarWrap}>
      {row.photoUrl ? (
        <Image source={{ uri: row.photoUrl }} style={styles.avatar} contentFit="cover" />
      ) : (
        <View style={[styles.avatar, styles.initials, { backgroundColor: colors.fillStrong }]}>
          <Text style={[styles.initialsText, { color: colors.textSecondary }]}>{initialsOf(row.fullName)}</Text>
        </View>
      )}
      {/* No badge for people with zero sales: a wall of identical badges reads as blobs. */}
      {row.points > 0 ? <RankBadge rank={row.rank} /> : null}
    </View>
  );
}

type Move = { by: number; stamp: number };

/**
 * Who moved up since the last numbers arrived, worked out while rendering (React's pattern for
 * "compare with the previous props"). A new board (other week, all time) starts clean.
 */
function useRankMoves(rows: RankedRow[], boardKey: string) {
  const [prev, setPrev] = useState({ rows, boardKey, tick: 0 });
  const [moves, setMoves] = useState<Record<string, Move>>({});
  if (prev.rows !== rows || prev.boardKey !== boardKey) {
    const next: Record<string, Move> = boardKey === prev.boardKey ? { ...moves } : {};
    if (boardKey === prev.boardKey) {
      const before = new Map(prev.rows.map((r) => [r.userId, r.rank]));
      for (const r of rows) {
        const old = before.get(r.userId);
        if (old !== undefined && r.rank < old && r.points > 0) next[r.userId] = { by: old - r.rank, stamp: prev.tick + 1 };
      }
    }
    setPrev({ rows, boardKey, tick: prev.tick + 1 });
    setMoves(next);
  }
  return moves;
}

export function RankingCard({ rows, meId, title, boardKey = '' }: { rows: RankedRow[]; meId: string; title: string; boardKey?: string }) {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const w = statWidth(width);
  const moves = useRankMoves(rows, boardKey);
  const reduce = useReducedMotion();
  const router = useRouter();

  // A firm tap on the phone when you move up a place (#1 also gets the celebration's buzz).
  const myClimb = moves[meId]?.stamp;
  useEffect(() => {
    if (myClimb && Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
  }, [myClimb]);

  return (
    <Glass content radius={22} tintColor={colors.cardGlass} style={[styles.card, { borderColor: colors.border }]}>
      <View style={styles.header}>
        <Text variant="headline" style={styles.title}>
          {title}
        </Text>
        <Text style={[styles.col, { width: w, color: colors.brandText }]}>MEM</Text>
        <Text style={[styles.col, { width: w, color: colors.blueText }]}>ORD</Text>
        <Text numberOfLines={1} style={[styles.col, { width: w + PTS_EXTRA, color: colors.text }]}>
          PTS
        </Text>
      </View>
      {/* A different board (other week, all time) draws fresh: only live changes on the same board slide. */}
      <Fragment key={boardKey}>
      {rows.map((row, i) => {
        const me = row.userId === meId;
        return (
          <Animated.View
            key={row.userId}
            // Rows slide to their new place when the order changes.
            layout={reduce ? undefined : LinearTransition.springify().damping(20).stiffness(180)}
            style={[
              styles.row,
              i > 0 && { borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth },
              me && { backgroundColor: colors.brandSoft },
            ]}>
            <Avatar row={row} me={me} />
            {/* Names wrap; never truncate. The tinted row marks "you". */}
            <View style={styles.nameCol}>
              <View style={styles.nameWrap}>
                <Text style={styles.name} accessibilityLabel={me ? `${row.fullName}, you` : row.fullName}>
                  {row.fullName}
                </Text>
                {moves[row.userId] ? <RankUp key={moves[row.userId].stamp} by={moves[row.userId].by} /> : null}
              </View>
              {/* Your own row, no photo yet: a quiet nudge (most of the team has initials only). */}
              {me && !row.photoUrl ? (
                <Pressable accessibilityRole="button" onPress={() => router.push('/add-photo')} hitSlop={8} style={styles.addPhoto}>
                  <Icon name="photo" size={12} color={colors.brandText} />
                  <Text style={[styles.addPhotoText, { color: colors.brandText }]}>Add your photo</Text>
                </Pressable>
              ) : null}
            </View>
            <Text style={[styles.stat, { width: w, color: row.memberships ? colors.brandText : colors.textTertiary }]}>{row.memberships}</Text>
            <Text style={[styles.stat, { width: w, color: row.orders ? colors.blueText : colors.textTertiary }]}>{row.orders}</Text>
            <Points value={row.points} boardKey={boardKey} width={w + PTS_EXTRA} />
          </Animated.View>
        );
      })}
      </Fragment>
    </Glass>
  );
}

/**
 * Points pop and turn gold for a moment when they go up, so everyone sees who just scored.
 * Switching boards (this week, all time) changes the numbers without the pop.
 */
function Points({ value, boardKey, width }: { value: number; boardKey: string; width: number }) {
  const { colors } = useTheme();
  const reduce = useReducedMotion();
  const [prev, setPrev] = useState({ value, boardKey });
  const [lit, setLit] = useState({ n: 0, on: false });
  if (prev.value !== value || prev.boardKey !== boardKey) {
    if (prev.boardKey === boardKey && value > prev.value) setLit({ n: lit.n + 1, on: true });
    setPrev({ value, boardKey });
  }

  const pop = useSharedValue(1);
  useEffect(() => {
    if (!lit.n) return;
    if (!reduce) pop.set(withSequence(withTiming(1.35, { duration: 140 }), withSpring(1, { damping: 13, stiffness: 240 })));
    const id = setTimeout(() => setLit((l) => ({ ...l, on: false })), 1400);
    return () => clearTimeout(id);
  }, [lit.n, pop, reduce]);
  const popStyle = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }] }));

  const color = lit.on ? colors.brandText : value ? colors.text : colors.textTertiary;
  return (
    <Animated.View style={[{ width, transformOrigin: 'right center' }, popStyle]}>
      <Text style={[styles.stat, styles.total, { color }]}>{value}</Text>
    </Animated.View>
  );
}

/** "▲ 2": shows for a few seconds after someone climbs, then fades. */
function RankUp({ by }: { by: number }) {
  const { colors } = useTheme();
  const shown = useSharedValue(0);
  // Gone from the layout once it has faded, so it never leaves a blank line under the name.
  const [done, setDone] = useState(false);
  useEffect(() => {
    shown.set(withSequence(withSpring(1, { damping: 12, stiffness: 220 }), withDelay(4000, withTiming(0, { duration: 400 }))));
    const id = setTimeout(() => setDone(true), 4700);
    return () => clearTimeout(id);
  }, [shown]);
  const style = useAnimatedStyle(() => ({
    opacity: Math.min(1, shown.value),
    transform: [{ scale: 0.6 + shown.value * 0.4 }],
  }));
  if (done) return null;
  return (
    <Animated.View style={[styles.rankUp, { backgroundColor: colors.brandSoft }, style]} accessibilityLabel={`Up ${by}`}>
      <Icon name="rankUp" size={10} color={colors.brandText} weight="bold" />
      <Text style={[styles.rankUpText, { color: colors.brandText }]}>{by}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  addPhoto: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', marginTop: 3 },
  addPhotoText: { fontSize: 13, fontWeight: '600' },
  card: { borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden', paddingBottom: Spacing.xs },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.lg,
    paddingBottom: Spacing.sm,
  },
  title: { flex: 1 },
  col: { fontSize: 11, fontWeight: '700', letterSpacing: 0.9, textAlign: 'right' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 58,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
  },
  avatarWrap: { width: 40, height: 40, marginRight: Spacing.md },
  avatar: { width: 40, height: 40, borderRadius: 20 },
  initials: { alignItems: 'center', justifyContent: 'center' },
  initialsText: { fontSize: 14, fontWeight: '600' },
  badge: {
    position: 'absolute',
    top: -6,
    left: -6,
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontSize: 11, fontWeight: '800', lineHeight: 13, fontVariant: ['tabular-nums'] },
  nameCol: { flex: 1, paddingRight: Spacing.xs },
  nameWrap: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { flexShrink: 1, fontSize: 15, fontWeight: '600', lineHeight: 19 },
  rankUp: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 999 },
  rankUpText: { fontSize: 11, fontWeight: '800', fontVariant: ['tabular-nums'] },
  stat: { fontSize: 15, fontWeight: '700', textAlign: 'right', fontVariant: ['tabular-nums'] },
  total: { fontSize: 16, fontWeight: '800' },
});
