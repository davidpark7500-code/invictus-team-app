import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSpring } from 'react-native-reanimated';

import { setRingAnchor } from '@/components/motion/GoldRings';
import { Icon } from '@/components/ui/Icon';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme/ThemeProvider';
import { Spacing } from '@/theme/tokens';

import { initialsOf, type RankedRow } from './rank';

/** Step heights for 1st, 2nd and 3rd. */
const STEP = [92, 68, 52];
/** Tied people share a rank, so the step, colour and number follow the rank, not the spot. */
const tier = (rank: number) => Math.min(rank, 3) - 1;
/** Left to right on screen: 2nd, 1st, 3rd. */
const ORDER = [1, 0, 2];

/**
 * The top three on steps, 1st in the middle. The steps rise in one after another when the
 * Leaderboard opens and whenever the top three change; switching to another board (other week,
 * all time) just shows its top three. Shown only when three people have points.
 */
export function Podium({ rows, meId, boardKey }: { rows: RankedRow[]; meId: string; boardKey: string }) {
  const top = rows.filter((r) => r.points > 0).slice(0, 3);
  // Replaying when the line-up changes makes a new #1 feel like an event.
  const lineup = top.map((r) => r.userId).join('|');
  const [shown, setShown] = useState({ boardKey, lineup, animate: true });
  if (shown.boardKey !== boardKey || shown.lineup !== lineup) setShown({ boardKey, lineup, animate: shown.boardKey === boardKey });
  if (top.length < 3) return null;
  return (
    <View style={styles.wrap} accessibilityRole="summary" accessibilityLabel={`Top three: ${top.map((r) => r.fullName).join(', ')}`}>
      {ORDER.map((place, i) => (
        <Place
          key={`${boardKey}-${lineup}-${place}`}
          row={top[place]}
          delay={[260, 120, 400][i]}
          animate={shown.animate}
          me={top[place].userId === meId}
        />
      ))}
    </View>
  );
}

function Place({ row, delay, animate, me }: { row: RankedRow; delay: number; animate: boolean; me: boolean }) {
  const { colors } = useTheme();
  const reduce = useReducedMotion();
  const still = reduce || !animate;
  const rise = useSharedValue(still ? 1 : 0);
  useEffect(() => {
    if (!still) rise.set(withDelay(delay, withSpring(1, { damping: 14, stiffness: 140 })));
  }, [rise, delay, still]);

  const level = tier(row.rank);
  const ring = [colors.brand, colors.rank2, colors.rank3][level];
  // The step slides up inside its full-height slot (a transform, not a growing height), so the
  // ranking list below never moves while it plays.
  const stepStyle = useAnimatedStyle(() => ({ transform: [{ translateY: Math.max(0, 1 - rise.value) * STEP[level] }] }));
  const personStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, rise.value * 1.4),
    transform: [{ translateY: (1 - rise.value) * (STEP[level] * 0.6) }, { scale: 0.85 + rise.value * 0.15 }],
  }));
  const first = row.rank === 1;
  const size = first ? 64 : 52;

  return (
    <View style={styles.place}>
      <Animated.View style={[styles.person, personStyle]}>
        {first ? <Icon name="cup" size={18} color={colors.brand} style={styles.trophy} /> : null}
        <View
          ref={me ? (v) => setRingAnchor('podium', v) : undefined}
          style={[styles.ring, { borderColor: ring, width: size + 8, height: size + 8, borderRadius: (size + 8) / 2 }]}>
          {row.photoUrl ? (
            <Image source={{ uri: row.photoUrl }} style={{ width: size, height: size, borderRadius: size / 2 }} contentFit="cover" />
          ) : (
            <View style={[styles.initials, { width: size, height: size, borderRadius: size / 2, backgroundColor: colors.fillStrong }]}>
              <Text style={[styles.initialsText, { color: colors.textSecondary }]}>{initialsOf(row.fullName)}</Text>
            </View>
          )}
        </View>
        <Text variant="footnote" numberOfLines={1} style={[styles.name, me && { color: colors.brandText }]}>
          {me ? 'You' : firstName(row.fullName)}
        </Text>
        <Text variant="caption" color="textSecondary" style={styles.points}>
          {row.points} pts
        </Text>
      </Animated.View>
      <View style={[styles.step, { height: STEP[level] }]}>
        <Animated.View style={[styles.stepInner, stepStyle]}>
          <LinearGradient colors={[`${ring}55`, `${ring}10`]} style={[StyleSheet.absoluteFill, styles.stepFill]} />
          <Text style={[styles.placeNumber, { color: ring }]}>{row.rank}</Text>
        </Animated.View>
      </View>
    </View>
  );
}

function firstName(full: string) {
  return (
    full
      .replace(/\(.*?\)/g, '')
      .trim()
      .split(/\s+/)[0] ?? full
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.sm, paddingTop: Spacing.sm },
  place: { flex: 1, alignItems: 'center' },
  person: { alignItems: 'center', gap: 2, marginBottom: Spacing.sm },
  trophy: { marginBottom: 2 },
  ring: { borderWidth: 3, alignItems: 'center', justifyContent: 'center' },
  initials: { alignItems: 'center', justifyContent: 'center' },
  initialsText: { fontSize: 16, fontWeight: '700' },
  name: { fontWeight: '700', marginTop: 4, maxWidth: '100%' },
  points: { fontVariant: ['tabular-nums'] },
  step: { width: '100%', overflow: 'hidden' },
  stepInner: { flex: 1, borderTopLeftRadius: 14, borderTopRightRadius: 14, overflow: 'hidden', alignItems: 'center', paddingTop: 8 },
  stepFill: { borderTopLeftRadius: 14, borderTopRightRadius: 14 },
  placeNumber: { fontSize: 22, fontWeight: '800' },
});
