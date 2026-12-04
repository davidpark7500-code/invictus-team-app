import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, TextInput, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Pressable } from '@/components/ui/Pressable';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { confirmDestructive } from '@/features/admin/form';
import { type AppUser, loadUsers, removeUser, setUserRole, type UserRole } from '@/features/admin/submissions';
import { initialsOf } from '@/features/leaderboard/rank';
import { useAuth } from '@/lib/AuthProvider';
import { useTheme } from '@/theme/ThemeProvider';
import { Radius, Spacing } from '@/theme/tokens';

const ROLE_LABEL: Record<UserRole, string> = { admin: 'Admin', editor: 'Editor', member: 'Member' };
const ROLE_HELP: Record<UserRole, string> = {
  member: 'Uses the app. Can’t change content.',
  editor: 'Adds and changes events and resources. You approve each change.',
  admin: 'Full control: content, approvals, feedback and everyone’s roles.',
};
type Filter = 'all' | UserRole;
const DAY = 24 * 60 * 60 * 1000;
/** Rows drawn at first; more as you scroll. */
const PAGE = 40;

/** Admins: everyone with an account, how many there are, and each person's role (Account > App users). */
export default function UsersScreen() {
  const router = useRouter();
  const { role, session } = useAuth();
  const { colors } = useTheme();
  const [users, setUsers] = useState<AppUser[] | null | undefined>(undefined);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [open, setOpen] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);
  // When the list loaded: "active this week" is worked out from it, not from the clock while drawing.
  const [loadedAt, setLoadedAt] = useState(0);

  const load = useCallback(() => {
    loadUsers()
      .then((list) => {
        setUsers(list);
        setLoadedAt(Date.now());
      })
      .catch(() => setUsers(null));
  }, []);
  useEffect(load, [load]);

  const counts = useMemo(() => {
    const list = users ?? [];
    return {
      all: list.length,
      admin: list.filter((u) => u.role === 'admin').length,
      editor: list.filter((u) => u.role === 'editor').length,
      member: list.filter((u) => u.role === 'member').length,
      activeWeek: list.filter((u) => u.last_sign_in_at && loadedAt - new Date(u.last_sign_in_at).getTime() < 7 * DAY).length,
      joinedWeek: list.filter((u) => loadedAt - new Date(u.created_at).getTime() < 7 * DAY).length,
    };
  }, [users, loadedAt]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (users ?? []).filter(
      (u) => (filter === 'all' || u.role === filter) && (!q || u.full_name.toLowerCase().includes(q) || (u.email ?? '').toLowerCase().includes(q)),
    );
  }, [users, query, filter]);

  if (role !== 'admin') {
    return (
      <Screen>
        <Text color="textSecondary">Only admins can see app users.</Text>
      </Screen>
    );
  }

  const changed = (id: string, next: UserRole) => setUsers((list) => list?.map((u) => (u.id === id ? { ...u, role: next } : u)) ?? list);
  const removed = (id: string) => {
    setOpen(null);
    setUsers((list) => list?.filter((u) => u.id !== id) ?? list);
  };

  return (
    <Screen
      playerInset={false}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      scrollEventThrottle={200}
      onScroll={({ nativeEvent: { layoutMeasurement, contentOffset, contentSize } }) => {
        if (limit < shown.length && layoutMeasurement.height + contentOffset.y > contentSize.height - 800) setLimit((n) => n + PAGE);
      }}>
      <View style={styles.header}>
        <Text variant="title1">App users</Text>
        <Button label="Close" variant="quiet" onPress={() => router.back()} />
      </View>

      {users === undefined ? (
        <ActivityIndicator />
      ) : users === null ? (
        <Text color="danger">Couldn’t load the list. Check your connection and try again.</Text>
      ) : (
        <>
          <Card>
            <View style={styles.summary}>
              <Text style={[styles.total, { color: colors.text }]}>{counts.all}</Text>
              <Text variant="headline">{counts.all === 1 ? 'person in the app' : 'people in the app'}</Text>
              <Text variant="subheadline" color="textSecondary">
                {counts.admin} {counts.admin === 1 ? 'admin' : 'admins'} · {counts.editor} {counts.editor === 1 ? 'editor' : 'editors'} ·{' '}
                {counts.member} {counts.member === 1 ? 'member' : 'members'}
              </Text>
              <Text variant="footnote" color="textTertiary">
                {counts.activeWeek} signed in this week · {counts.joinedWeek} joined this week
              </Text>
            </View>
          </Card>

          <TextInput
            value={query}
            onChangeText={(t) => {
              setQuery(t);
              setLimit(PAGE);
            }}
            placeholder="Search by name or email"
            placeholderTextColor={colors.textTertiary}
            autoCorrect={false}
            autoCapitalize="none"
            clearButtonMode="while-editing"
            style={[styles.input, { color: colors.text, backgroundColor: colors.fill }]}
          />
          <View style={styles.chips}>
            {(['all', 'admin', 'editor', 'member'] as Filter[]).map((f) => {
              const on = filter === f;
              const label = f === 'all' ? `All · ${counts.all}` : `${ROLE_LABEL[f]}s · ${counts[f]}`;
              return (
                <Pressable
                  key={f}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  onPress={() => {
                    setFilter(f);
                    setLimit(PAGE);
                  }}
                  style={[styles.chip, { backgroundColor: on ? colors.brand : colors.fill }]}>
                  <Text variant="footnote" style={{ color: on ? colors.onBrand : colors.text, fontWeight: '600' }}>
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {shown.length === 0 ? <Text color="textSecondary">No one matches that.</Text> : null}
          <Card>
            {shown.slice(0, limit).map((u, i) => (
              <UserRow
                key={u.id}
                user={u}
                first={i === 0}
                me={u.id === session?.user.id}
                open={open === u.id}
                now={loadedAt}
                onToggle={() => setOpen((cur) => (cur === u.id ? null : u.id))}
                onChanged={(next) => changed(u.id, next)}
                onRemoved={() => removed(u.id)}
              />
            ))}
          </Card>
          {shown.length > limit ? (
            <Text variant="caption" color="textTertiary" style={styles.center}>
              Showing {limit} of {shown.length}. Scroll for more, or search.
            </Text>
          ) : null}
        </>
      )}
    </Screen>
  );
}

function ago(iso: string | null, now: number) {
  if (!iso) return 'never signed in';
  const days = Math.floor((now - new Date(iso).getTime()) / DAY);
  if (days <= 0) return 'active today';
  if (days === 1) return 'active yesterday';
  if (days < 30) return `active ${days} days ago`;
  return `last active ${new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;
}

function UserRow({
  user,
  first,
  me,
  open,
  now,
  onToggle,
  onChanged,
  onRemoved,
}: {
  user: AppUser;
  first: boolean;
  me: boolean;
  open: boolean;
  now: number;
  onToggle: () => void;
  onChanged: (role: UserRole) => void;
  onRemoved: () => void;
}) {
  const { colors } = useTheme();
  const [busy, setBusy] = useState<UserRole | 'delete' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const choose = async (next: UserRole) => {
    if (next === user.role) return;
    if (next === 'admin' && !(await confirmDestructive(`Make ${user.full_name} an admin?`, ROLE_HELP.admin, 'Make admin'))) return;
    if (
      user.role === 'admin' &&
      !(await confirmDestructive(`Remove ${user.full_name} as admin?`, `They become ${ROLE_LABEL[next].toLowerCase()}.`, 'Remove admin'))
    )
      return;
    setBusy(next);
    setError(null);
    const failed = await setUserRole(user.id, next);
    setBusy(null);
    if (failed) return setError(failed);
    onChanged(next);
  };

  const remove = async () => {
    const sales = user.total_sales === 1 ? '1 sale' : `${user.total_sales} sales`;
    const ok = await confirmDestructive(
      `Delete ${user.full_name}?`,
      `This deletes their account, profile photo and ${sales} from the Leaderboard. They can’t sign in again unless they sign up with the team code. This can’t be undone.`,
      'Delete user',
    );
    if (!ok) return;
    setBusy('delete');
    setError(null);
    const failed = await removeUser(user.id);
    setBusy(null);
    if (failed) return setError(failed);
    onRemoved();
  };

  const tone = user.role === 'admin' ? colors.brandText : user.role === 'editor' ? colors.blueText : colors.textTertiary;
  return (
    <View style={[styles.rowWrap, !first && { borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${user.full_name}, ${ROLE_LABEL[user.role]}`}
        accessibilityHint={me ? undefined : 'Change role or delete'}
        onPress={me ? undefined : onToggle}
        haptic={!me}
        style={styles.row}>
        {user.photo_url ? (
          <Image source={{ uri: user.photo_url }} style={styles.avatar} contentFit="cover" />
        ) : (
          <View style={[styles.avatar, styles.initials, { backgroundColor: colors.fillStrong }]}>
            <Text style={[styles.initialsText, { color: colors.textSecondary }]}>{initialsOf(user.full_name)}</Text>
          </View>
        )}
        <View style={styles.grow}>
          <Text variant="subheadline" style={styles.bold}>
            {user.full_name}
            {me ? ' (you)' : ''}
          </Text>
          <Text variant="caption" color="textSecondary" numberOfLines={1}>
            {user.email}
          </Text>
          <Text variant="caption" color="textTertiary">
            Joined {new Date(user.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} · {ago(user.last_sign_in_at, now)} ·{' '}
            {user.total_sales} {user.total_sales === 1 ? 'sale' : 'sales'}
          </Text>
        </View>
        <Text variant="caption" style={[styles.role, { color: tone }]}>
          {ROLE_LABEL[user.role].toUpperCase()}
        </Text>
      </Pressable>
      {open ? (
        <View style={styles.picker}>
          {(['member', 'editor', 'admin'] as UserRole[]).map((r) => {
            const on = user.role === r;
            return (
              <Pressable
                key={r}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                disabled={!!busy}
                onPress={() => choose(r)}
                style={[styles.option, { backgroundColor: on ? colors.brandSoft : colors.fill, borderColor: on ? colors.brand : 'transparent' }]}>
                <View style={styles.optionHead}>
                  <Text variant="subheadline" style={[styles.bold, on && { color: colors.brandText }]}>
                    {ROLE_LABEL[r]}
                    {on ? ' (current)' : ''}
                  </Text>
                  {busy === r ? <ActivityIndicator size="small" /> : null}
                </View>
                <Text variant="caption" color="textSecondary">
                  {ROLE_HELP[r]}
                </Text>
              </Pressable>
            );
          })}
          {user.role === 'admin' ? (
            <Text variant="caption" color="textTertiary">
              To delete an admin, make them a member first.
            </Text>
          ) : (
            <Pressable accessibilityRole="button" disabled={!!busy} onPress={remove} style={styles.delete}>
              {busy === 'delete' ? <ActivityIndicator size="small" color={colors.danger} /> : null}
              <Text variant="subheadline" style={[styles.bold, { color: colors.danger }]}>
                {busy === 'delete' ? 'Deleting…' : 'Delete user'}
              </Text>
            </Pressable>
          )}
          {error ? (
            <Text variant="footnote" color="danger">
              {error}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: Spacing.xl },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  summary: { alignItems: 'center', gap: 4, paddingVertical: Spacing.sm },
  total: { fontSize: 56, fontWeight: '700', lineHeight: 62, fontVariant: ['tabular-nums'] },
  input: { minHeight: 44, borderRadius: Radius.input, paddingHorizontal: Spacing.md, fontSize: 16 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: Radius.pill },
  rowWrap: { paddingVertical: Spacing.sm, gap: Spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  avatar: { width: 40, height: 40, borderRadius: 20 },
  initials: { alignItems: 'center', justifyContent: 'center' },
  initialsText: { fontSize: 14, fontWeight: '600' },
  grow: { flex: 1, gap: 1 },
  bold: { fontWeight: '600' },
  role: { fontWeight: '700', letterSpacing: 0.6 },
  picker: { gap: Spacing.sm, paddingLeft: 56 },
  option: { borderRadius: Radius.input, padding: Spacing.md, gap: 2, borderWidth: 1 },
  delete: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: Spacing.sm },
  optionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  center: { textAlign: 'center' },
});
