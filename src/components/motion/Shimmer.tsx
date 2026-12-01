import { LinearGradient } from 'expo-linear-gradient';
import { useEffect } from 'react';
import { type DimensionValue, StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import { useTheme } from '@/theme/ThemeProvider';

/**
 * A grey placeholder in the shape of what's loading, with a soft light sweeping left to right.
 * A sweep feels shorter to wait through than a pulse or a spinner. Still with Reduce Motion on.
 */
export function Shimmer({ width = '100%', height, radius = 8 }: { width?: DimensionValue; height: number; radius?: number }) {
  const { colors } = useTheme();
  const reduce = useReducedMotion();
  const w = useSharedValue(0);
  const t = useSharedValue(0);

  useEffect(() => {
    if (reduce) return;
    t.set(withRepeat(withTiming(1, { duration: 1300, easing: Easing.inOut(Easing.ease) }), -1, false));
  }, [t, reduce]);

  const sweep = useAnimatedStyle(() => ({
    transform: [{ translateX: -w.value * 0.6 + t.value * w.value * 1.6 }],
  }));

  return (
    <View
      onLayout={(e) => w.set(e.nativeEvent.layout.width)}
      style={[styles.block, { width, height, borderRadius: radius, backgroundColor: colors.fill }]}>
      {reduce ? null : (
        <Animated.View style={[styles.band, sweep]}>
          <LinearGradient
            colors={['rgba(255,255,255,0)', 'rgba(255,255,255,0.10)', 'rgba(255,255,255,0)']}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { overflow: 'hidden' },
  band: { position: 'absolute', top: 0, bottom: 0, left: 0, width: '60%' },
});
