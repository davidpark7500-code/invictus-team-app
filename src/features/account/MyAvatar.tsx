import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui/Text';
import { useAuth } from '@/lib/AuthProvider';
import { useTheme } from '@/theme/ThemeProvider';

import { useAccount } from './useAccount';

/** Your photo in a circle, or your initials until you add one. */
export function MyAvatar({ size, tone = 'brand' }: { size: number; tone?: 'brand' | 'plain' }) {
  const { colors } = useTheme();
  const { photoUrl } = useAuth();
  const { initials } = useAccount();
  const round = { width: size, height: size, borderRadius: size / 2 };
  if (photoUrl) return <Image source={{ uri: photoUrl }} style={round} contentFit="cover" contentPosition="top" accessibilityIgnoresInvertColors />;
  return (
    <View
      style={[
        styles.center,
        round,
        tone === 'brand'
          ? { backgroundColor: colors.brandSoft }
          : { backgroundColor: colors.fillStrong, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
      ]}>
      <Text style={{ fontSize: size * 0.36, fontWeight: '700', color: tone === 'brand' ? colors.brandText : colors.text }}>{initials}</Text>
    </View>
  );
}

const styles = StyleSheet.create({ center: { alignItems: 'center', justifyContent: 'center' } });
