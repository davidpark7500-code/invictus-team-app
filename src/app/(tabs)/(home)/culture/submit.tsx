import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { Choices, Field } from '@/features/admin/form';
import { groupAlbums, submitPhotos, useCulture } from '@/features/culture/culture';
import { Spacing } from '@/theme/tokens';

const OTHER = '__other__';

/**
 * Anyone on the team sends photos to Invictus Culture. They show up for everyone once an
 * admin approves them (migration 0023).
 */
export default function SubmitCultureScreen() {
  const router = useRouter();
  const { album: preset } = useLocalSearchParams<{ album?: string }>();
  const { items } = useCulture();
  const albums = useMemo(() => groupAlbums((items ?? []).filter((i) => !i.pending)).map((a) => a.name), [items]);

  const [choice, setChoice] = useState(preset ?? '');
  const [other, setOther] = useState('');
  const [caption, setCaption] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; bad?: boolean } | null>(null);

  const options = [...albums.map((a) => ({ value: a, label: a })), { value: OTHER, label: 'Something else…' }];
  const album = (choice === OTHER ? other : choice).trim();

  const send = async () => {
    if (!album) return setMessage({ text: 'Pick the event first, or choose Something else and name it.', bad: true });
    setMessage(null);
    setBusy(true);
    const result = await submitPhotos({ album, caption: caption.trim() }, (done, total) =>
      setProgress(done < total ? `Sending ${done + 1} of ${total}…` : null),
    );
    setBusy(false);
    setProgress(null);
    if (result.cancelled) return;
    if (result.error) return setMessage({ text: result.error, bad: true });
    const parts = [];
    if (result.added) parts.push(`Sent ${result.added} photo${result.added === 1 ? '' : 's'}. They’ll show up once an admin approves them.`);
    if (result.failed) parts.push(`${result.failed} couldn’t be sent. Try ${result.failed === 1 ? 'it' : 'them'} again.`);
    setMessage({ text: parts.join(' '), bad: result.failed > 0 });
    if (result.added) setCaption('');
  };

  return (
    <Screen playerInset={false} keyboardShouldPersistTaps="handled">
      <Text variant="body" color="textSecondary">
        Got good photos from an event? Send them in and an admin will add them to Invictus Culture.
      </Text>
      <Choices label="Event" options={options} value={choice} onChange={setChoice} />
      {choice === OTHER ? (
        <Field label="Which event?" value={other} onChangeText={setOther} placeholder="Leadership weekend, Dec 2026" autoCapitalize="words" />
      ) : null}
      <Field label="Caption (optional)" value={caption} onChangeText={setCaption} placeholder="Who’s in it, what was happening" />

      <View style={styles.block}>
        <Button label={progress ?? 'Choose photos'} icon="photo" loading={busy && !!progress} disabled={busy} onPress={send} />
        <Text variant="caption" color="textTertiary" style={styles.hint}>
          Up to 10 at a time. Photos only for now.
        </Text>
      </View>

      {message ? (
        <Text variant="subheadline" color={message.bad ? 'danger' : 'textSecondary'} style={styles.center}>
          {message.text}
        </Text>
      ) : null}

      <Button label="Done" variant="quiet" disabled={busy} onPress={() => router.back()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  block: { gap: Spacing.sm },
  hint: { paddingHorizontal: Spacing.xs },
  center: { textAlign: 'center' },
});
