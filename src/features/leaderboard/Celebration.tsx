import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Glass } from '@/components/glass/Glass';
import { Burst } from '@/components/motion/Burst';
import { Icon } from '@/components/ui/Icon';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme/ThemeProvider';
import { Spacing } from '@/theme/tokens';

import type { RankedRow } from './rank';

export type CelebrationKind = 'number-one' | 'first-membership';

const MESSAGE: Record<CelebrationKind, string> = {
  'number-one': 'You’re #1 this week',
  'first-membership': 'First membership of the week',
};

/**
 * Spots the moments worth a celebration as your numbers change: taking #1 this week, and your
 * first membership of the week. Compares with the previous numbers while rendering, so it only
 * fires on a change you see happen, never just for opening the app while already #1.
 */
export function useCelebrationMoments(me: RankedRow | undefined, boardKey: string, thisWeek: boolean) {
  const [prev, setPrev] = useState({ me, boardKey });
  const [moment, setMoment] = useState<{ kind: CelebrationKind; n: number } | null>(null);
  if (prev.me !== me || prev.boardKey !== boardKey) {
    if (prev.boardKey === boardKey && thisWeek && me && prev.me) {
      const kind: CelebrationKind | null =
        me.rank === 1 && prev.me.rank > 1 && me.points > 0
          ? 'number-one'
          : me.memberships === 1 && prev.me.memberships === 0
            ? 'first-membership'
            : null;
      if (kind) setMoment({ kind, n: (moment?.n ?? 0) + 1 });
    }
    setPrev({ me, boardKey });
  }
  return moment;
}

/**
 * Gold confetti, a success buzz and a short banner. Each moment plays once per week per phone,
 * so it stays special.
 */
export function Celebration({ moment, week }: { moment: { kind: CelebrationKind; n: number } | null; week: string }) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [play, setPlay] = useState<{ kind: CelebrationKind; n: number } | null>(null);

  useEffect(() => {
    if (!moment) return;
    const key = `invictus.celebrated.${week}.${moment.kind}`;
    AsyncStorage.getItem(key)
      .then((seen) => {
        if (seen) return;
        AsyncStorage.setItem(key, '1').catch(() => {});
        setPlay(moment);
        if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      })
      .catch(() => {});
  }, [moment, week]);

  if (!play) return null;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Burst trigger={play.n} x={width / 2} y={insets.top + 150} />
      <Banner key={play.n} text={MESSAGE[play.kind]} top={insets.top + Spacing.sm} />
    </View>
  );
}

function Banner({ text, top }: { text: string; top: number }) {
  const { colors } = useTheme();
  const y = useSharedValue(-90);
  useEffect(() => {
    y.set(withSequence(withSpring(0, { damping: 14, stiffness: 180 }), withDelay(2600, withTiming(-90, { duration: 300 }))));
  }, [y]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return (
    <Animated.View style={[styles.banner, { top }, style]} accessibilityLiveRegion="polite" accessibilityRole="alert">
      <Glass radius={999} tintColor={colors.brandSoft} style={styles.pill}>
        <Icon name="cup" size={16} color={colors.brandText} animationSpec={{ effect: { type: 'bounce' } }} />
        <Text variant="subheadline" style={{ fontWeight: '700' }}>
          {text}
        </Text>
      </Glass>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  banner: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 18, paddingVertical: 10 },
});
