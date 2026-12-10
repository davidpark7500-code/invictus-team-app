import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { StyleSheet, View, type ViewProps } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import { useTheme } from '@/theme/ThemeProvider';

/**
 * Holographic foil: champagne gold through ice blue, lilac and mint. Kept to things people earn
 * (#1 on the podium, pins), so it stays special. No warm orange tones (owner's rule).
 */
export const FOIL_COLORS = ['#F3E4A6', '#C3E7F3', '#DCCDF6', '#CBEFDF', '#F1D87E', '#C3E7F3', '#F3E4A6'] as const;
/** Deeper foil for light mode: the pale one disappears on a pale screen. */
const FOIL_COLORS_LIGHT = ['#DDBF52', '#86C3DE', '#AE98E6', '#88D0B0', '#D4B13C', '#86C3DE', '#DDBF52'] as const;

/** Dark ink for text sitting on foil. */
export const FOIL_INK = '#1B1A22';

/**
 * Fills its parent with slowly drifting foil. The gradient is wider than the box and slides
 * back and forth on the UI thread, so the colours shift the way foil does when light moves.
 * Still under Reduce Motion.
 */
export function Foil({ style, duration = 5200, ...rest }: ViewProps & { duration?: number }) {
  const reduce = useReducedMotion();
  const { scheme } = useTheme();
  const [width, setWidth] = useState(0);
  const t = useSharedValue(0.5);
  useEffect(() => {
    if (reduce || !width) return;
    t.set(0);
    t.set(withRepeat(withTiming(1, { duration, easing: Easing.inOut(Easing.sin) }), -1, true));
  }, [t, reduce, width, duration]);
  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: -t.value * width * 1.5 }] }));

  return (
    <View
      {...rest}
      pointerEvents="none"
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={[StyleSheet.absoluteFill, styles.clip, style]}>
      {width ? (
        <Animated.View style={[styles.band, { width: width * 2.5 }, slide]}>
          <LinearGradient
            colors={scheme === 'dark' ? FOIL_COLORS : FOIL_COLORS_LIGHT}
            start={{ x: 0, y: 0.15 }}
            end={{ x: 1, y: 0.85 }}
            style={StyleSheet.absoluteFill}
          />
          {/* A soft white glint that travels with the colours. */}
          <LinearGradient
            colors={['rgba(255,255,255,0)', 'rgba(255,255,255,0.55)', 'rgba(255,255,255,0)']}
            locations={[0.42, 0.5, 0.58]}
            start={{ x: 0, y: 0.3 }}
            end={{ x: 1, y: 0.7 }}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  band: { position: 'absolute', top: 0, bottom: 0, left: 0 },
});
