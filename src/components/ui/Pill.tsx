import { StyleSheet, View, type ViewProps } from 'react-native';

import { Foil, FOIL_INK } from '@/components/motion/Foil';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme/ThemeProvider';
import { Radius, Spacing } from '@/theme/tokens';

type Props = ViewProps & {
  label: string;
  color?: string;
  /** Filled = solid color with white text. Soft = tinted fill with colored text. */
  filled?: boolean;
  textColor?: string;
  /** Holographic foil, for things people earn (pins). */
  foil?: boolean;
};

export function Pill({ label, color, filled = false, textColor, foil = false, style, ...rest }: Props) {
  const { colors } = useTheme();
  const tone = color ?? colors.accent;
  return (
    <View
      {...rest}
      style={[
        styles.pill,
        filled ? { backgroundColor: tone } : { backgroundColor: colors.fill },
        foil && styles.foil,
        style,
      ]}>
      {foil ? <Foil style={{ borderRadius: Radius.pill }} /> : null}
      <Text
        variant="caption"
        style={[{ color: textColor ?? (foil ? FOIL_INK : filled ? colors.onAccent : tone) }, foil && styles.foilText]}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    paddingHorizontal: Spacing.sm + 2,
    paddingVertical: Spacing.xs,
    borderRadius: Radius.pill,
    alignSelf: 'flex-start',
  },
  foil: { overflow: 'hidden' },
  foilText: { fontWeight: '700', letterSpacing: 0.3 },
});
