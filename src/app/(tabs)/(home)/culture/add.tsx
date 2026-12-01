import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { parseFormDate } from '@/features/admin/adminContent';
import { Choices, Field } from '@/features/admin/form';
import { addVideoLink, groupAlbums, pickAndUpload, useCulture } from '@/features/culture/culture';
import { useAuth } from '@/lib/AuthProvider';
import { Spacing } from '@/theme/tokens';

const NEW_ALBUM = '__new__';

/** Admins add photos and videos to an album (one album per event). */
export default function AddCultureScreen() {
  const router = useRouter();
  const { album: preset } = useLocalSearchParams<{ album?: string }>();
  const { role } = useAuth();
  const { items } = useCulture();
  const albums = useMemo(() => groupAlbums(items ?? []).map((a) => a.name), [items]);

  const [choice, setChoice] = useState(preset ?? NEW_ALBUM);
  const [newAlbum, setNewAlbum] = useState('');
  const [caption, setCaption] = useState('');
  const [date, setDate] = useState('');
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [message, setMessage] = useState<{
    text: string;
    bad?: boolean;
  } | null>(null);

  if (role !== 'admin') {
    return (
      <Screen>
        <Text color="textSecondary">Only admins can add to Invictus Culture.</Text>
      </Screen>
    );
  }

  const album = (choice === NEW_ALBUM ? newAlbum : choice).trim();
  const options = [...albums.map((a) => ({ value: a, label: a })), { value: NEW_ALBUM, label: 'New album…' }];

  /** Checks the shared fields; returns them, or null after showing what's wrong. */
  const meta = () => {
    if (!album) {
      setMessage({
        text: 'Name the album first, e.g. “Spring Leadership 2026”.',
        bad: true,
      });
      return null;
    }
    let taken_on: string | null = null;
    if (date.trim()) {
      taken_on = parseFormDate(date);
      if (!taken_on) {
        setMessage({
          text: 'Write the date like 12/4/2026, or leave it empty.',
          bad: true,
        });
        return null;
      }
    }
    return { album, caption: caption.trim(), taken_on };
  };

  const upload = async () => {
    const m = meta();
    if (!m) return;
    setMessage(null);
    setBusy(true);
    const result = await pickAndUpload(m, (done, total) => setProgress(done < total ? `Uploading ${done + 1} of ${total}…` : null));
    setBusy(false);
    setProgress(null);
    if (result.cancelled) return;
    if (result.error) return setMessage({ text: result.error, bad: true });
    const parts = [`Added ${result.added} to “${m.album}”.`];
    if (result.tooBig)
      parts.push(
        `${result.tooBig} video${result.tooBig === 1 ? ' was' : 's were'} over 500 MB: add ${result.tooBig === 1 ? 'it' : 'them'} as a Dropbox link below.`,
      );
    if (result.failed) parts.push(`${result.failed} couldn’t be uploaded. Try ${result.failed === 1 ? 'it' : 'them'} again.`);
    setMessage({
      text: parts.join(' '),
      bad: result.failed > 0 || !!result.tooBig,
    });
    if (choice === NEW_ALBUM && result.added) setChoice(m.album);
  };

  const addLink = async () => {
    const m = meta();
    if (!m) return;
    const url = link.trim();
    if (!/^https:\/\//i.test(url))
      return setMessage({
        text: 'Paste the video’s full link, starting with https://',
        bad: true,
      });
    setBusy(true);
    const error = await addVideoLink(url, m);
    setBusy(false);
    if (error) return setMessage({ text: error, bad: true });
    setLink('');
    setMessage({ text: `Video added to “${m.album}”.` });
  };

  return (
    <Screen playerInset={false} keyboardShouldPersistTaps="handled">
      <Choices label="Album" options={options} value={choice} onChange={setChoice} />
      {choice === NEW_ALBUM ? (
        <Field label="New album name" value={newAlbum} onChangeText={setNewAlbum} placeholder="Spring Leadership 2026" autoCapitalize="words" />
      ) : null}
      <Field label="Date (optional)" value={date} onChangeText={setDate} placeholder="12/4/2026" hint="When it happened. Newer albums show first." />
      <Field label="Caption (optional)" value={caption} onChangeText={setCaption} placeholder="Shown under each photo you add now" />

      <View style={styles.block}>
        <Button label={progress ?? 'Choose photos and videos'} icon="photo" loading={busy && !!progress} disabled={busy} onPress={upload} />
        <Text variant="caption" color="textTertiary" style={styles.hint}>
          Pick up to 30 at once. Photos are resized for fast loading; videos up to 500 MB upload as they are. Keep the app open until it finishes.
        </Text>
      </View>

      <View style={styles.block}>
        <Field
          label="Or a video link"
          value={link}
          onChangeText={setLink}
          placeholder="https://www.dropbox.com/…"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          hint="For long or large videos: a Dropbox share link plays right in the app."
        />
        <Button label="Add video link" icon="link" variant="glass" disabled={busy || !link.trim()} onPress={addLink} />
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
