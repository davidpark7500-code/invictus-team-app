import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { parseFormDate, toFormDate } from '@/features/admin/adminContent';
import { confirmDelete, Field, Toggle } from '@/features/admin/form';
import { type CultureItem, deleteItem, updateItem } from '@/features/culture/culture';
import { useAuth } from '@/lib/AuthProvider';
import { supabase } from '@/lib/supabase';
import { Radius } from '@/theme/tokens';

/** Admins change a photo's or video's caption, album and date, hide it, or delete it. */
export default function EditCultureItemScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { role } = useAuth();
  const [item, setItem] = useState<CultureItem | null | undefined>(supabase && id ? undefined : null);

  useEffect(() => {
    if (!supabase || !id) return;
    supabase
      .from('culture_items')
      .select('*')
      .eq('id', id)
      .maybeSingle()
      .then(({ data }) => setItem((data as CultureItem | null) ?? null));
  }, [id]);

  if (role !== 'admin') {
    return (
      <Screen>
        <Text color="textSecondary">Only admins can edit Invictus Culture.</Text>
      </Screen>
    );
  }
  if (item === undefined) {
    return (
      <Screen>
        <ActivityIndicator />
      </Screen>
    );
  }
  if (item === null) {
    return (
      <Screen>
        <Text color="textSecondary">This photo or video was removed.</Text>
      </Screen>
    );
  }
  return <Editor item={item} />;
}

function Editor({ item }: { item: CultureItem }) {
  const router = useRouter();
  const [album, setAlbum] = useState(item.album);
  const [caption, setCaption] = useState(item.caption);
  const [date, setDate] = useState(item.taken_on ? toFormDate(item.taken_on) : '');
  const [published, setPublished] = useState(item.published);
  const still = item.kind === 'photo' ? item.url : item.thumb_url;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    if (!album.trim()) return setError('The album needs a name.');
    const taken_on = date.trim() ? parseFormDate(date) : null;
    if (date.trim() && !taken_on) return setError('Write the date like 12/4/2026, or leave it empty.');
    setBusy(true);
    const err = await updateItem(item.id, {
      album: album.trim(),
      caption: caption.trim(),
      taken_on,
      published,
    });
    setBusy(false);
    if (err) return setError(err);
    router.back();
  };

  const remove = async () => {
    if (!(await confirmDelete(item.caption || (item.kind === 'video' ? 'this video' : 'this photo')))) return;
    setBusy(true);
    const err = await deleteItem(item);
    setBusy(false);
    if (err) return setError(err);
    router.back();
  };

  return (
    <Screen playerInset={false} keyboardShouldPersistTaps="handled">
      {still ? <Image source={{ uri: still }} style={styles.preview} contentFit="contain" /> : null}
      <Field label="Caption" value={caption} onChangeText={setCaption} multiline placeholder="What's happening here?" />
      <Field label="Album" value={album} onChangeText={setAlbum} autoCapitalize="words" hint="Type another album’s exact name to move it there." />
      <Field label="Date" value={date} onChangeText={setDate} placeholder="12/4/2026" />
      <Toggle label="Show to the team" hint="Turn off to hide it without deleting." value={published} onChange={setPublished} />
      {error ? (
        <Text variant="subheadline" color="danger" style={styles.center}>
          {error}
        </Text>
      ) : null}
      <Button label="Save" loading={busy} onPress={save} />
      <Button label={item.kind === 'video' ? 'Delete video' : 'Delete photo'} icon="trash" variant="quiet" disabled={busy} onPress={remove} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { textAlign: 'center' },
  preview: { width: '100%', aspectRatio: 4 / 3, borderRadius: Radius.lg, backgroundColor: '#000' },
});
