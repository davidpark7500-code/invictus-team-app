import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { loadMembers, type Member, setMemberRole } from '@/features/admin/submissions';
import { useAuth } from '@/lib/AuthProvider';
import { useTheme } from '@/theme/ThemeProvider';
import { Radius, Spacing } from '@/theme/tokens';

/**
 * Admins choose who's an editor: editors add and change events and resources, and an admin
 * approves each change before the team sees it. Making someone a full admin stays a
 * dashboard change, on purpose.
 */
export default function TeamAccessScreen() {
  const router = useRouter();
  const { role, session } = useAuth();
  const { colors } = useTheme();
  const [members, setMembers] = useState<Member[] | null>(null);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    loadMembers()
      .then(setMembers)
      .catch(() => setMembers([]));
  }, []);
  useEffect(load, [load]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = members ?? [];
    // Editors and admins first, then everyone else.
    const rank = (m: Member) => (m.role === 'admin' ? 0 : m.role === 'editor' ? 1 : 2);
    return list
      .filter((m) => !q || m.full_name.toLowerCase().includes(q) || (m.email ?? '').toLowerCase().includes(q))
      .sort((a, b) => rank(a) - rank(b) || a.full_name.localeCompare(b.full_name))
      .slice(0, q ? 50 : 30);
  }, [members, query]);

  if (role !== 'admin') {
    return (
      <Screen>
        <Text color="textSecondary">Only admins can change team access.</Text>
      </Screen>
    );
  }

  const change = async (m: Member, next: 'member' | 'editor') => {
    setBusy(m.id);
    setError(null);
    const failed = await setMemberRole(m.id, next);
    setBusy(null);
    if (failed) return setError(failed);
    setMembers((list) => list?.map((x) => (x.id === m.id ? { ...x, role: next } : x)) ?? null);
  };

  return (
    <Screen playerInset={false} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={styles.header}>
        <Text variant="title1">Team access</Text>
        <Button label="Close" variant="quiet" onPress={() => router.back()} />
      </View>
      <Text variant="body" color="textSecondary">
        Editors can add and change events and resources. You approve each change before the team sees it (Account, then Review changes).
      </Text>
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="Find someone"
        placeholderTextColor={colors.textTertiary}
        autoCorrect={false}
        style={[styles.input, { color: colors.text, backgroundColor: colors.fill }]}
      />
      {error ? (
        <Text variant="footnote" color="danger">
          {error}
        </Text>
      ) : null}
      {members === null ? <Text color="textSecondary">Loading…</Text> : null}
      {shown.map((m) => (
        <Card key={m.id}>
          <View style={styles.row}>
            <View style={styles.grow}>
              <Text variant="subheadline" style={styles.bold}>
                {m.full_name}
              </Text>
              <Text variant="caption" color={m.role === 'member' ? 'textTertiary' : 'brandText'}>
                {m.role === 'admin' ? 'Admin' : m.role === 'editor' ? 'Editor' : 'Team member'}
              </Text>
            </View>
            {m.role === 'admin' || m.id === session?.user.id ? null : (
              <Button
                label={m.role === 'editor' ? 'Remove editor' : 'Make editor'}
                variant={m.role === 'editor' ? 'quiet' : 'glass'}
                loading={busy === m.id}
                disabled={!!busy}
                onPress={() => change(m, m.role === 'editor' ? 'member' : 'editor')}
              />
            )}
          </View>
        </Card>
      ))}
      {!query && (members?.length ?? 0) > shown.length ? (
        <Text variant="caption" color="textTertiary" style={styles.center}>
          Search to find anyone else.
        </Text>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: Spacing.xl },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  input: { minHeight: 44, borderRadius: Radius.input, paddingHorizontal: Spacing.md, fontSize: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  grow: { flex: 1 },
  bold: { fontWeight: '600' },
  center: { textAlign: 'center' },
});
