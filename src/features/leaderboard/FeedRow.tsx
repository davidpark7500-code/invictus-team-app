import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  interpolateColor,
  LinearTransition,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { Burst } from '@/components/motion/Burst';
import { Icon } from '@/components/ui/Icon';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme/ThemeProvider';

import type { FeedItem } from './useLeaderboard';

type Props = {
  item: FeedItem;
  meId: string;
  /** Arrived while the screen was open: slides in and glows for a moment. */
  fresh: boolean;
  when: string;
  canUndo: boolean;
  onUndo: () => void;
  /** Gives or takes back your kudos; returns an error message or null. */
  onKudos: (on: boolean) => Promise<string | null>;
};

/** One line of Live activity: who sold what, when, and a kudos button for teammates' sales. */
export function FeedRow({ item, meId, fresh, when, canUndo, onUndo, onKudos }: Props) {
  const { colors } = useTheme();
  const reduce = useReducedMotion();
  const mine = item.userId === meId;

  // Your tap shows at once; fresh numbers from the server replace it.
  const [local, setLocal] = useState<{ base: FeedItem; on: boolean } | null>(null);
  const serverOn = item.kudosBy.includes(meId);
  const on = local?.base === item ? local.on : serverOn;
  const count = item.kudosBy.length + (on === serverOn ? 0 : on ? 1 : -1);
  const [burst, setBurst] = useState(0);

  // New rows drop in from above and glow gold, then settle. Transform and colour only:
  // fading a row's opacity in can blink on iPhone.
  const enter = useSharedValue(fresh && !reduce ? 0 : 1);
  useEffect(() => {
    if (fresh && !reduce) enter.set(withSpring(1, { damping: 16, stiffness: 180 }));
  }, [enter, fresh, reduce]);
  const glow = useSharedValue(fresh ? 1 : 0);
  useEffect(() => {
    if (fresh) glow.set(withDelay(900, withTiming(0, { duration: 1400 })));
  }, [glow, fresh]);
  const rowStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: (1 - enter.value) * -14 }, { scale: 0.97 + enter.value * 0.03 }],
    backgroundColor: interpolateColor(glow.value, [0, 1], ['rgba(0,0,0,0)', colors.brandSoft]),
  }));

  const press = useSharedValue(1);
  const thumbStyle = useAnimatedStyle(() => ({ transform: [{ scale: press.value }] }));

  const toggle = async () => {
    const next = !on;
    setLocal({ base: item, on: next });
    if (next) {
      setBurst((b) => b + 1);
      press.set(withSequence(withTiming(1.35, { duration: 110 }), withSpring(1, { damping: 8, stiffness: 300 })));
      if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    const failed = await onKudos(next);
    if (failed) setLocal({ base: item, on: !next });
  };

  return (
    <Animated.View layout={reduce ? undefined : LinearTransition.springify().damping(20)} style={[styles.row, rowStyle]}>
      <View style={[styles.dot, { backgroundColor: item.kind === 'membership' ? colors.brand : colors.blue }]} />
      <Text variant="subheadline" style={styles.text}>
        <Text style={{ fontWeight: '600' }}>{mine ? 'You' : item.fullName}</Text>
        {item.kind === 'membership' ? ' added a membership' : ' added a $150+ order'}
      </Text>
      {canUndo ? (
        <Pressable onPress={onUndo} accessibilityRole="button" accessibilityLabel="Undo this sale" hitSlop={8} style={styles.undo}>
          <Icon name="undo" size={13} color={colors.textSecondary} />
          <Text variant="caption" color="textSecondary" style={{ fontWeight: '600' }}>
            Undo
          </Text>
        </Pressable>
      ) : (
        <Text variant="caption" color="textTertiary">
          {when}
        </Text>
      )}
      {mine ? (
        // Your own sale: just how many kudos it got.
        count > 0 ? (
          <View style={styles.kudos} accessibilityLabel={`${count} kudos`}>
            <Icon name="kudosFill" size={14} color={colors.brandText} />
            <Text variant="caption" style={[styles.count, { color: colors.brandText }]}>
              {count}
            </Text>
          </View>
        ) : null
      ) : (
        <Pressable
          onPress={toggle}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityState={{ selected: on }}
          accessibilityLabel={on ? `Take back your kudos for ${item.fullName}` : `Give ${item.fullName} kudos`}
          style={[styles.kudos, styles.kudosButton, { backgroundColor: on ? colors.brandSoft : colors.fill }]}>
          <Animated.View style={thumbStyle}>
            <Icon
              key={on ? `on-${burst}` : 'off'}
              name={on ? 'kudosFill' : 'kudos'}
              size={14}
              color={on ? colors.brandText : colors.textSecondary}
              animationSpec={on && burst ? { effect: { type: 'bounce', direction: 'up' } } : undefined}
            />
          </Animated.View>
          {count > 0 ? (
            <Text variant="caption" style={[styles.count, { color: on ? colors.brandText : colors.textSecondary }]}>
              {count}
            </Text>
          ) : null}
          <Burst trigger={burst} x={14} y={10} kind="kudos" />
        </Pressable>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: -8, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 12 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  text: { flex: 1 },
  undo: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  kudos: { flexDirection: 'row', alignItems: 'center', gap: 4, minWidth: 28 },
  kudosButton: { paddingHorizontal: 8, height: 28, borderRadius: 14, justifyContent: 'center', overflow: 'visible' },
  count: { fontWeight: '700', fontVariant: ['tabular-nums'] },
});
