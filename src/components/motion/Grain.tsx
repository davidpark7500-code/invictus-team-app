import { Image, StyleSheet, type StyleProp, View, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';

/**
 * A very fine film grain laid over the background glow. It makes the glow read as a surface
 * instead of a flat screen gradient, and it breaks up the colour bands smooth dark gradients
 * show on phones. A 128pt tile, repeated.
 */
export function Grain({ style }: { style?: StyleProp<ViewStyle> }) {
  const { scheme, reduceTransparency } = useTheme();
  if (reduceTransparency) return null;
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, { opacity: scheme === 'dark' ? 0.3 : 0.14 }, style]}>
      {/* Sized explicitly: on the web an image otherwise takes the tile's own 256px size. Tiles
          come at 1x, 2x and 3x, so each grain is one screen pixel. */}
      <Image source={require('@/assets/images/grain.png')} resizeMode="repeat" style={styles.fill} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { width: '100%', height: '100%' },
});
