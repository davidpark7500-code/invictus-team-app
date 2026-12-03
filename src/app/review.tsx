import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Image } from 'expo-image';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import {
  approveSubmission,
  describeSubmission,
  loadSubmissions,
  rejectSubmission,
  type Submission,
  withdrawSubmission,
} from '@/features/admin/submissions';
import { useContent } from '@/data/content';
import { useAuth } from '@/lib/AuthProvider';
import { useTheme } from '@/theme/ThemeProvider';
import { Radius, Spacing } from '@/theme/tokens';

const STATUS: Record<Submission['status'], string> = { pending: 'Waiting for approval', approved: 'Approved', rejected: 'Not approved' };

/**
 * Admins approve or turn down what editors submit (migration 0026). Editors see their own
 * submissions here, and can take one back while it's still waiting.
 */
export default function ReviewScreen() {
  const router = useRouter();
  const { role } = useAuth();
  const isAdmin = role === 'admin';
  const { refresh } = useContent();
  const [items, setItems] = useState<Submission[] | null>(null);

  const load = useCallback(() => {
    loadSubmissions()
      .then(setItems)
      .catch(() => setItems([]));
  }, []);
  useEffect(load, [load]);

  const pending = (items ?? []).filter((s) => s.status === 'pending');
  const decided = (items ?? []).filter((s) => s.status !== 'pending').slice(0, 20);

  return (
    <Screen playerInset={false} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={styles.header}>
        <Text variant="title1">{isAdmin ? 'Review changes' : 'Your submissions'}</Text>
        <Button label="Close" variant="quiet" onPress={() => router.back()} />
      </View>
      <Text variant="body" color="textSecondary">
        {isAdmin
          ? 'Events and resources your editors added or changed. Nothing goes live until you approve it.'
          : 'Events and resources you’ve added or changed. Each one goes live once an admin approves it.'}
      </Text>

      {items === null ? (
        <Text color="textSecondary">Loading…</Text>
      ) : (
        <>
          <Text variant="footnote" color="textSecondary" style={styles.label}>
            WAITING · {pending.length}
          </Text>
          {pending.length === 0 ? <Text color="textSecondary">{isAdmin ? 'Nothing waiting. You’re all caught up.' : 'Nothing waiting.'}</Text> : null}
          {pending.map((s) => (
            <SubmissionCard
              key={s.id}
              item={s}
              isAdmin={isAdmin}
              onDone={() => {
                load();
                refresh();
              }}
            />
          ))}
          {decided.length ? (
            <>
              <Text variant="footnote" color="textSecondary" style={styles.label}>
                RECENT
              </Text>
              {decided.map((s) => (
                <SubmissionCard key={s.id} item={s} isAdmin={isAdmin} onDone={load} />
              ))}
            </>
          ) : null}
        </>
      )}
    </Screen>
  );
}

function SubmissionCard({ item, isAdmin, onDone }: { item: Submission; isAdmin: boolean; onDone: () => void }) {
  const { colors } = useTheme();
  const [busy, setBusy] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const lines = describeSubmission(item);
  const what = `${item.target_id ? 'Change to' : 'New'} ${item.kind}`;

  const run = async (key: string, work: () => Promise<string | null>) => {
    setBusy(key);
    setError(null);
    const failed = await work();
    setBusy(null);
    if (failed) setError(failed);
    else onDone();
  };

  return (
    <Card>
      <View style={styles.card}>
        <Text
          variant="caption"
          style={{ color: item.status === 'rejected' ? colors.danger : item.status === 'approved' ? colors.success : colors.brandText }}>
          {what.toUpperCase()} · {STATUS[item.status].toUpperCase()}
        </Text>
        <Text variant="headline">{item.title || 'Untitled'}</Text>
        <Text variant="footnote" color="textSecondary">
          {isAdmin ? `${item.name ?? 'An editor'} · ` : ''}
          {new Date(item.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
        </Text>

        {item.status === 'pending' ? (
          <View style={styles.lines}>
            {item.target_id && !item.current ? <Text color="danger">The original was deleted, so this can’t be applied.</Text> : null}
            {item.target_id && item.current && lines.length === 0 ? <Text color="textSecondary">No changes from what’s live now.</Text> : null}
            {lines.map((l) => (
              <View key={l.label} style={styles.line}>
                <Text variant="footnote" color="textTertiary">
                  {l.label}
                </Text>
                {l.from !== undefined ? (
                  <Text variant="subheadline" color="textTertiary" style={styles.strike}>
                    {l.from}
                  </Text>
                ) : null}
                <Text variant="subheadline">{l.to}</Text>
                {l.photos?.length ? (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.thumbs}>
                    {l.photos.map((uri, i) => (
                      <Image
                        key={uri}
                        source={{ uri }}
                        contentFit="cover"
                        style={[styles.thumb, i === 0 && { borderColor: colors.brand, borderWidth: 2 }]}
                        accessibilityLabel={i === 0 ? 'Main photo' : `Photo ${i + 1}`}
                      />
                    ))}
                  </ScrollView>
                ) : null}
              </View>
            ))}
          </View>
        ) : null}
        {item.note ? (
          <Text variant="subheadline" color="textSecondary">
            Note: {item.note}
          </Text>
        ) : null}
        {error ? (
          <Text variant="footnote" color="danger">
            {error}
          </Text>
        ) : null}

        {item.status === 'pending' && isAdmin && !rejecting ? (
          <View style={styles.actions}>
            <View style={styles.grow}>
              <Button
                label="Approve"
                icon="check"
                loading={busy === 'approve'}
                disabled={!!busy}
                onPress={() => run('approve', () => approveSubmission(item.id))}
              />
            </View>
            <View style={styles.grow}>
              <Button label="Turn down" variant="glass" disabled={!!busy} onPress={() => setRejecting(true)} />
            </View>
          </View>
        ) : null}
        {rejecting ? (
          <View style={styles.reject}>
            <TextInput
              value={note}
              onChangeText={setNote}
              placeholder="Why? (optional, the editor sees this)"
              placeholderTextColor={colors.textTertiary}
              style={[styles.input, { color: colors.text, backgroundColor: colors.fill }]}
            />
            <View style={styles.actions}>
              <View style={styles.grow}>
                <Button
                  label="Turn down"
                  loading={busy === 'reject'}
                  disabled={!!busy}
                  onPress={() => run('reject', () => rejectSubmission(item.id, note))}
                />
              </View>
              <View style={styles.grow}>
                <Button label="Cancel" variant="quiet" disabled={!!busy} onPress={() => setRejecting(false)} />
              </View>
            </View>
          </View>
        ) : null}
        {item.status === 'pending' && !isAdmin ? (
          <Button
            label="Take it back"
            variant="quiet"
            loading={busy === 'withdraw'}
            onPress={() => run('withdraw', () => withdrawSubmission(item.id))}
          />
        ) : null}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  thumbs: { gap: Spacing.sm, paddingTop: Spacing.xs },
  thumb: { width: 64, height: 64, borderRadius: Radius.sm },
  content: { paddingTop: Spacing.xl },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  label: { paddingHorizontal: Spacing.xs, letterSpacing: 0.6, marginTop: Spacing.sm },
  card: { gap: Spacing.sm },
  lines: { gap: Spacing.sm, marginTop: Spacing.xs },
  line: { gap: 2 },
  strike: { textDecorationLine: 'line-through' },
  actions: { flexDirection: 'row', gap: Spacing.sm },
  grow: { flex: 1 },
  reject: { gap: Spacing.sm },
  input: { minHeight: 44, borderRadius: Radius.input, paddingHorizontal: Spacing.md, fontSize: 16 },
});
