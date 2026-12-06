import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect } from 'react';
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
 * The top three on steps, 1st in the middle. The steps rise in one after another whenever
 * the top three change. Shown only when three people have points.
 */
export function Podium({ rows, meId }: { rows: RankedRow[]; meId: string }) {
  const top = rows.filter((r) => r.points > 0).slice(0, 3);
  if (top.length < 3) return null;
  // Replaying when the line-up changes makes a new #1 feel like an event.
  const lineup = top.map((r) => r.userId).join('|');
  return (
    <View style={styles.wrap} accessibilityRole="summary" accessibilityLabel={`Top three: ${top.map((r) => r.fullName).join(', ')}`}>
      {ORDER.map((place, i) => (
        <Place key={`${lineup}-${place}`} row={top[place]} delay={[260, 120, 400][i]} me={top[place].userId === meId} />
      ))}
    </View>
  );
}

function Place({ row, delay, me }: { row: RankedRow; delay: number; me: boolean }) {
  const { colors } = useTheme();
  const reduce = useReducedMotion();
  const rise = useSharedValue(reduce ? 1 : 0);
  useEffect(() => {
    if (!reduce) rise.set(withDelay(delay, withSpring(1, { damping: 14, stiffness: 140 })));
  }, [rise, delay, reduce]);

  const level = tier(row.rank);
  const ring = [colors.brand, colors.rank2, colors.rank3][level];
  const stepStyle = useAnimatedStyle(() => ({ height: STEP[level] * rise.value }));
  const personStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, rise.value * 1.4),
    transform: [{ translateY: (1 - rise.value) * 24 }, { scale: 0.85 + rise.value * 0.15 }],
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
      <Animated.View style={[styles.step, stepStyle]}>
        <LinearGradient colors={[`${ring}55`, `${ring}10`]} style={[StyleSheet.absoluteFill, styles.stepFill]} />
        <Text style={[styles.placeNumber, { color: ring }]}>{row.rank}</Text>
      </Animated.View>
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
  step: { width: '100%', borderTopLeftRadius: 14, borderTopRightRadius: 14, overflow: 'hidden', alignItems: 'center', paddingTop: 8 },
  stepFill: { borderTopLeftRadius: 14, borderTopRightRadius: 14 },
  placeNumber: { fontSize: 22, fontWeight: '800' },
});
