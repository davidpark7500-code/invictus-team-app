import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet } from 'react-native';
import Animated, { Extrapolation, interpolate, type SharedValue, useAnimatedStyle } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '@/theme/ThemeProvider';

/**
 * Keeps scrolled text from running under the clock and battery on screens with no
 * navigation bar. Given the screen's scroll distance, it stays hidden while the screen
 * is at rest and fades in over the first few points of scroll, so it never sits on the
 * screen as a bar. The fade is eased over a tall band (strong behind the status bar,
 * gone well below it), so there's no visible edge across a photo.
 * Nothing in Safari itself, where the status bar has its own space (top inset 0).
 */
export function StatusBarFade({ scrollY }: { scrollY?: SharedValue<number> }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const shown = useAnimatedStyle(() => ({
    opacity: scrollY ? interpolate(scrollY.get(), [0, 28], [0, 1], Extrapolation.CLAMP) : 1,
  }));
  if (insets.top === 0) return null;

  const height = insets.top + FADE;
  const top = 0.95;
  // An ease-out curve in steps: a straight two-stop fade shows a line where it ends.
  const bar = insets.top / height;
  const stops = [0, bar * 0.7, bar, bar + (1 - bar) * 0.35, bar + (1 - bar) * 0.65, 1];
  const alphas = [top, top, top * 0.8, top * 0.4, top * 0.12, 0];
  return (
    <Animated.View pointerEvents="none" style={[styles.fade, { height }, shown]}>
      <LinearGradient
        colors={alphas.map((a) => withAlpha(colors.background, a)) as [string, string, ...string[]]}
        locations={stops as [number, number, ...number[]]}
        style={StyleSheet.absoluteFill}
      />
    </Animated.View>
  );
}

const FADE = 44;

export function withAlpha(hex: string, a: number) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.replace(/./g, '$&$&') : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

const styles = StyleSheet.create({
  fade: { position: 'absolute', top: 0, left: 0, right: 0 },
});
