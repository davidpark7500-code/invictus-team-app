import { Alert, Platform, Pressable, StyleSheet, Switch, TextInput, type TextInputProps, View } from 'react-native';

import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme/ThemeProvider';
import { Radius, Spacing } from '@/theme/tokens';

/** Form pieces shared by the admin editors, styled like Edit profile. */

export function Field({ label, hint, multiline, ...input }: TextInputProps & { label: string; hint?: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.field}>
      <Text variant="footnote" color="textSecondary" style={styles.label}>
        {label.toUpperCase()}
      </Text>
      <TextInput
        {...input}
        multiline={multiline}
        textAlignVertical={multiline ? 'top' : undefined}
        placeholderTextColor={colors.textTertiary}
        style={[styles.input, multiline && styles.multiline, { color: colors.text, backgroundColor: colors.fill }]}
      />
      {hint ? (
        <Text variant="caption" color="textTertiary" style={styles.hint}>
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

export function Toggle({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.toggle, { backgroundColor: colors.fill }]}>
      <View style={styles.toggleText}>
        <Text variant="body">{label}</Text>
        {hint ? (
          <Text variant="caption" color="textTertiary">
            {hint}
          </Text>
        ) : null}
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: colors.brand }} thumbColor="#FFFFFF" accessibilityLabel={label} />
    </View>
  );
}

/** One choice from a short list, as tappable pills. */
export function Choices<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.field}>
      <Text variant="footnote" color="textSecondary" style={styles.label}>
        {label.toUpperCase()}
      </Text>
      <View style={styles.choices}>
        {options.map((o) => {
          const on = o.value === value;
          return (
            <Pressable
              key={o.value}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              onPress={() => onChange(o.value)}
              style={[styles.choice, { backgroundColor: on ? colors.brand : colors.fill }]}>
              <Text variant="subheadline" style={{ color: on ? colors.onBrand : colors.text, fontWeight: on ? '600' : '400' }}>
                {o.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Ask before a destructive step, in your own words; resolves true when the admin confirms. */
export function confirmDestructive(title: string, message: string, action = 'Delete'): Promise<boolean> {
  if (Platform.OS === 'web') return Promise.resolve(window.confirm(`${title}\n\n${message}`));
  return new Promise((resolve) =>
    Alert.alert(title, message, [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
      { text: action, style: 'destructive', onPress: () => resolve(true) },
    ]),
  );
}

/** Ask before deleting; resolves true when the admin confirms. */
export function confirmDelete(what: string): Promise<boolean> {
  const message = `Delete “${what}”? Everyone stops seeing it, and this can’t be undone.`;
  if (Platform.OS === 'web') return Promise.resolve(window.confirm(message));
  return new Promise((resolve) =>
    Alert.alert('Delete?', message, [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
      { text: 'Delete', style: 'destructive', onPress: () => resolve(true) },
    ]),
  );
}

const styles = StyleSheet.create({
  field: { gap: Spacing.sm },
  label: { paddingHorizontal: Spacing.xs, letterSpacing: 0.6 },
  input: { minHeight: 48, borderRadius: Radius.input, paddingHorizontal: Spacing.lg, fontSize: 17 },
  multiline: { minHeight: 140, paddingTop: Spacing.md, paddingBottom: Spacing.md, lineHeight: 22 },
  hint: { paddingHorizontal: Spacing.xs },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, borderRadius: Radius.input, padding: Spacing.md, paddingHorizontal: Spacing.lg },
  toggleText: { flex: 1, gap: 2 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  choice: { paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: Radius.pill },
});
