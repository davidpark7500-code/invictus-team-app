import { useRouter } from 'expo-router';
import { StyleSheet } from 'react-native';

import { Icon } from '@/components/ui/Icon';
import { Pressable } from '@/components/ui/Pressable';
import { Text } from '@/components/ui/Text';
import { useAuth } from '@/lib/AuthProvider';
import { useTheme } from '@/theme/ThemeProvider';
import { Spacing } from '@/theme/tokens';

/** Admins only: opens the screen for putting sections and links in order. */
export function ReorderLink({ label = 'Change order' }: { label?: string }) {
  const { role } = useAuth();
  const router = useRouter();
  const { colors } = useTheme();
  if (role !== 'admin') return null;
  return (
    <Pressable
      onPress={() => router.push('/resources/reorder', { withAnchor: true })}
      haptic={false}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={styles.link}>
      <Icon name="reorder" size={15} color={colors.brandText} />
      <Text variant="subheadline" color="brandText" style={styles.label}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  link: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingHorizontal: Spacing.xs, paddingVertical: 4 },
  label: { fontWeight: '600' },
});
