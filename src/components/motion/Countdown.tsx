import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme/ThemeProvider';

const DIGIT_H = 30;

/** Days, hours, minutes and seconds to `until`, each digit rolling like a departure board. */
export function Countdown({ until }: { until: string }) {
  const { colors } = useTheme();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const left = Math.max(0, Math.floor((new Date(until).getTime() - now) / 1000));
  const parts = [
    { label: 'days', value: Math.floor(left / 86400) },
    { label: 'hrs', value: Math.floor((left % 86400) / 3600) },
    { label: 'min', value: Math.floor((left % 3600) / 60) },
    { label: 'sec', value: left % 60 },
  ];
  const spoken = `Starts in ${parts[0].value} days, ${parts[1].value} hours, ${parts[2].value} minutes`;

  return (
    <View style={styles.row} accessible accessibilityLabel={spoken}>
      {parts.map((p) => (
        <View key={p.label} style={[styles.unit, { backgroundColor: colors.fill }]}>
          <View style={styles.digits}>
            {String(p.value)
              .padStart(2, '0')
              .split('')
              .map((d, i) => (
                <RollingDigit key={i} digit={Number(d)} />
              ))}
          </View>
          <Text variant="caption" color="textSecondary" style={styles.label}>
            {p.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

function RollingDigit({ digit }: { digit: number }) {
  const reduce = useReducedMotion();
  const y = useSharedValue(-digit * DIGIT_H);
  useEffect(() => {
    y.set(withTiming(-digit * DIGIT_H, { duration: reduce ? 0 : 420, easing: Easing.out(Easing.cubic) }));
  }, [y, digit, reduce]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return (
    <View style={styles.window}>
      <Animated.View style={style}>
        {DIGITS.map((n) => (
          <Text key={n} style={styles.digit}>
            {n}
          </Text>
        ))}
      </Animated.View>
    </View>
  );
}

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8 },
  unit: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 12 },
  digits: { flexDirection: 'row' },
  window: { height: DIGIT_H, overflow: 'hidden' },
  digit: { height: DIGIT_H, lineHeight: DIGIT_H, fontSize: 24, fontWeight: '800', fontVariant: ['tabular-nums'], textAlign: 'center', width: 15 },
  label: { marginTop: 1, letterSpacing: 0.6 },
});
