import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { Choices, Field } from '@/features/admin/form';
import { type FeedbackItem, type FeedbackKind, KIND_LABEL, loadFeedback, sendFeedback, setFeedbackStatus } from '@/features/account/feedback';
import { useAuth } from '@/lib/AuthProvider';
import { useTheme } from '@/theme/ThemeProvider';
import { Spacing } from '@/theme/tokens';

const KINDS = (Object.keys(KIND_LABEL) as FeedbackKind[]).map((value) => ({ value, label: KIND_LABEL[value] }));

/** Feedback & ideas: anyone sends one; admins also read everyone's below the form. */
export default function FeedbackScreen() {
  const router = useRouter();
  const { role } = useAuth();
  const isAdmin = role === 'admin';
  const [kind, setKind] = useState<FeedbackKind>('idea');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ text: string; bad?: boolean } | null>(null);

  const send = async () => {
    setBusy(true);
    setStatus(null);
    const error = await sendFeedback(kind, message);
    setBusy(false);
    if (error) return setStatus({ text: error, bad: true });
    setMessage('');
    setStatus({ text: 'Thanks. It went straight to the admins, and we read every one.' });
  };

  return (
    <Screen playerInset={false} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={styles.header}>
        <Text variant="title1">Feedback & ideas</Text>
        <Button label="Close" variant="quiet" onPress={() => router.back()} />
      </View>
      <Text variant="body" color="textSecondary">
        What would make the app better for you or your team? Found something that isn’t working? Tell us here.
      </Text>

      <Choices label="What is it?" options={KINDS} value={kind} onChange={setKind} />
      <Field
        label={kind === 'problem' ? 'What happened?' : 'Your message'}
        value={message}
        onChangeText={setMessage}
        multiline
        maxLength={4000}
        placeholder={kind === 'problem' ? 'What you tapped, what you expected, and what happened instead' : 'Your idea, request or anything else'}
      />
      <Button label="Send" icon="feedback" loading={busy} disabled={!message.trim()} onPress={send} />
      {status ? (
        <Text variant="subheadline" color={status.bad ? 'danger' : 'success'} style={styles.center}>
          {status.text}
        </Text>
      ) : null}

      {isAdmin ? <Inbox refreshKey={status?.bad === false ? status.text : ''} /> : null}
    </Screen>
  );
}

/** Admins: everything the team has sent. New ones first; mark each done once it's handled. */
function Inbox({ refreshKey }: { refreshKey: string }) {
  const { colors } = useTheme();
  const [items, setItems] = useState<FeedbackItem[] | null>(null);
  const [showDone, setShowDone] = useState(false);

  const load = useCallback(() => {
    loadFeedback()
      .then(setItems)
      .catch(() => setItems([]));
  }, []);
  useEffect(load, [load, refreshKey]);

  const toggle = async (item: FeedbackItem) => {
    const next = item.status === 'new' ? 'done' : 'new';
    setItems((list) => list?.map((i) => (i.id === item.id ? { ...i, status: next } : i)) ?? null);
    const error = await setFeedbackStatus(item.id, next);
    if (error) load();
  };

  const fresh = (items ?? []).filter((i) => i.status === 'new');
  const done = (items ?? []).filter((i) => i.status === 'done');
  const shown = showDone ? done : fresh;

  return (
    <View style={styles.inbox}>
      <Text variant="footnote" color="textSecondary" style={styles.label}>
        FROM THE TEAM (ADMINS ONLY)
      </Text>
      <Choices
        label=""
        options={[
          { value: 'new', label: `New · ${fresh.length}` },
          { value: 'done', label: `Done · ${done.length}` },
        ]}
        value={showDone ? 'done' : 'new'}
        onChange={(v) => setShowDone(v === 'done')}
      />
      {items === null ? (
        <Text color="textSecondary">Loading…</Text>
      ) : shown.length === 0 ? (
        <Text color="textSecondary">{showDone ? 'Nothing marked done yet.' : 'Nothing new. You’re all caught up.'}</Text>
      ) : (
        shown.map((item) => (
          <Card key={item.id}>
            <View style={styles.item}>
              <View style={styles.itemHead}>
                <Text variant="subheadline" style={styles.bold}>
                  {item.name ?? 'A teammate'}
                </Text>
                <Text variant="caption" color="textTertiary">
                  {new Date(item.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
                </Text>
              </View>
              <Text variant="caption" style={{ color: item.kind === 'problem' ? colors.danger : colors.brandText }}>
                {KIND_LABEL[item.kind].toUpperCase()}
              </Text>
              <Text variant="body" selectable>
                {item.message}
              </Text>
              {item.platform ? (
                <Text variant="caption" color="textTertiary" numberOfLines={1}>
                  {item.platform}
                  {item.app_version ? ` · app ${item.app_version}` : ''}
                </Text>
              ) : null}
              <Button
                label={item.status === 'new' ? 'Mark done' : 'Move back to New'}
                icon={item.status === 'new' ? 'check' : 'undo'}
                variant="glass"
                onPress={() => toggle(item)}
              />
            </View>
          </Card>
        ))
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: Spacing.xl },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  center: { textAlign: 'center' },
  inbox: { gap: Spacing.md, marginTop: Spacing.xl },
  label: { paddingHorizontal: Spacing.xs, letterSpacing: 0.6 },
  item: { gap: Spacing.sm },
  itemHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: Spacing.sm },
  bold: { fontWeight: '600', flexShrink: 1 },
});
