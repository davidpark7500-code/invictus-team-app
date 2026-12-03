import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Image } from 'expo-image';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { useContent } from '@/data/content';
import type { ResourceKind } from '@/data/types';
import {
  deleteRow,
  loadResource,
  pickAndUploadResourceImage,
  pickAndUploadResourcePdf,
  removeResourceFile,
  type ResourceRow,
  saveResource,
} from '@/features/admin/adminContent';
import { Choices, confirmDelete, Field, Toggle } from '@/features/admin/form';
import { submitResource } from '@/features/admin/submissions';
import { isImageUrl } from '@/features/media/imageUrl';
import { KIND_LABEL } from '@/features/resources/kinds';
import { useAuth } from '@/lib/AuthProvider';
import { useTheme } from '@/theme/ThemeProvider';
import { Radius, Spacing } from '@/theme/tokens';

/**
 * "Image" isn't a kind in the database: it's saved as a link (or a stored file), and the app
 * shows any picture link as an image. It's a choice here so admins can upload one.
 */
type EditorKind = ResourceKind | 'image';
const KINDS: { value: EditorKind; label: string }[] = [
  { value: 'pdf', label: KIND_LABEL.pdf },
  { value: 'image', label: 'Image' },
  ...(['video', 'audio', 'link'] as ResourceKind[]).map((value) => ({ value, label: KIND_LABEL[value] })),
];
const IMAGE_FILE = /\.(png|jpe?g|webp|gif|heic)$/i;
const NEW_SECTION = '__new__';

/** Admins add, change or delete a resource here. `id` is the resource's slug or id, or "new". */
export default function EditResourceScreen() {
  const { id, section } = useLocalSearchParams<{ id: string; section?: string }>();
  const { role } = useAuth();
  const isNew = id === 'new';
  const [row, setRow] = useState<ResourceRow | null | undefined>(
    isNew ? { title: '', section: section ?? 'Quick Links', kind: 'pdf', url: null, storage_path: null, speaker: null, published: true } : undefined,
  );

  useEffect(() => {
    if (!isNew && id) loadResource(id).then(setRow);
  }, [id, isNew]);

  if (role !== 'admin' && role !== 'editor') {
    return (
      <Screen>
        <Text color="textSecondary">Only admins and editors can edit resources.</Text>
      </Screen>
    );
  }
  if (row === undefined) {
    return (
      <Screen>
        <ActivityIndicator />
      </Screen>
    );
  }
  if (row === null) {
    return (
      <Screen>
        <Text color="textSecondary">Resource not found.</Text>
      </Screen>
    );
  }
  return <Editor initial={row} isNew={isNew} />;
}

function Editor({ initial, isNew }: { initial: ResourceRow; isNew: boolean }) {
  const router = useRouter();
  const { resources, refresh } = useContent();
  const sections = useMemo(() => {
    const names = [...new Set(resources.map((r) => r.section))];
    if (!names.includes(initial.section)) names.push(initial.section);
    return names;
  }, [resources, initial.section]);

  const [title, setTitle] = useState(initial.title);
  const [section, setSection] = useState(initial.section);
  const [newSection, setNewSection] = useState('');
  const { colors } = useTheme();
  const startsAsImage = isImageUrl(initial.url) || IMAGE_FILE.test(initial.storage_path ?? '');
  const [kind, setKind] = useState<EditorKind>(startsAsImage ? 'image' : initial.kind);
  // A picture or PDF uploaded on this screen (saved to the resource when you tap Save).
  const [upload, setUpload] = useState<{ path: string; previewUri?: string; name?: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  // What the resource shows now: the stored file's signed link, or its link.
  const currentUrl = resources.find((r) => r.id === initial.id)?.url;
  const preview = upload?.previewUri ?? (startsAsImage ? currentUrl : undefined);
  const [url, setUrl] = useState(initial.url ?? '');
  const [speaker, setSpeaker] = useState(initial.speaker ?? '');
  const [published, setPublished] = useState(initial.published);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  // Editors' changes wait for an admin (migration 0026); admins' go live straight away.
  const editor = useAuth().role === 'editor';
  const [sent, setSent] = useState(false);
  const hasFile = !!initial.storage_path;

  const save = async () => {
    setMessage(null);
    const sectionName = section === NEW_SECTION ? newSection.trim() : section;
    if (!title.trim()) return setMessage('Add a title.');
    if (!sectionName) return setMessage('Name the new section.');
    const link = url.trim();
    if (link && !/^https?:\/\//i.test(link)) return setMessage('Links start with https://');
    if (!link && !hasFile && !upload) {
      if (kind === 'image') return setMessage('Choose an image, or paste a link to one.');
      if (kind === 'pdf') return setMessage('Choose a PDF, or paste a link to one.');
      return setMessage('Add the link people open.');
    }

    setBusy(true);
    const error = await (editor ? submitResource : saveResource)({
      id: initial.id,
      title: title.trim(),
      section: sectionName,
      kind: kind === 'image' ? 'link' : kind,
      // A new upload wins; otherwise a pasted link replaces a file stored in the app.
      url: upload ? null : link || null,
      storage_path: upload ? upload.path : link ? null : initial.storage_path,
      speaker: speaker.trim() || null,
      published,
    });
    if (error) {
      setBusy(false);
      return setMessage(error);
    }
    if (editor) {
      setBusy(false);
      return setSent(true);
    }
    // The old stored file is no longer used once it's been replaced.
    if (initial.storage_path && (upload || link)) removeResourceFile(initial.storage_path);
    await refresh();
    setBusy(false);
    if (isNew) router.replace('/resources');
    else router.back();
  };

  const remove = async () => {
    if (!initial.id || !(await confirmDelete(initial.title))) return;
    setBusy(true);
    const error = await deleteRow('resources', initial.id);
    if (error) {
      setBusy(false);
      return setMessage(error);
    }
    await refresh();
    setBusy(false);
    router.replace('/resources');
  };

  return (
    <Screen contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: isNew ? 'Add resource' : 'Edit resource' }} />

      <Field label="Title" value={title} onChangeText={setTitle} placeholder="Level Up!" />
      <Choices
        label="Section"
        options={[...sections.map((s) => ({ value: s, label: s })), { value: NEW_SECTION, label: 'New section…' }]}
        value={section}
        onChange={setSection}
      />
      {section === NEW_SECTION ? <Field label="New section name" value={newSection} onChangeText={setNewSection} autoCapitalize="words" /> : null}
      {section === 'Quick Links' ? (
        <Text variant="caption" color="textTertiary" style={styles.note}>
          Quick Links also show on the Home screen.
        </Text>
      ) : null}
      <Choices
        label="Type"
        options={KINDS}
        value={kind}
        onChange={(next) => {
          // An image picked for the Image type isn't a PDF, and the other way round.
          if (upload && next !== kind) {
            removeResourceFile(upload.path);
            setUpload(null);
          }
          setKind(next);
        }}
      />
      {kind === 'image' ? (
        <View style={styles.imageBlock}>
          {preview ? (
            <Image source={{ uri: preview }} style={[styles.preview, { backgroundColor: colors.fill }]} contentFit="contain" transition={150} />
          ) : null}
          <Button
            label={uploading ? 'Uploading…' : preview ? 'Replace image' : 'Choose image'}
            icon="photo"
            variant="glass"
            loading={uploading}
            disabled={busy || uploading}
            onPress={async () => {
              setMessage(null);
              setUploading(true);
              const result = await pickAndUploadResourceImage();
              setUploading(false);
              if (result.error) return setMessage(result.error);
              if (result.path && result.previewUri) {
                setUpload({ path: result.path, previewUri: result.previewUri });
                setUrl('');
              }
            }}
          />
          <Text variant="caption" color="textTertiary" style={styles.note}>
            {upload ? 'Uploaded. Tap Save to use it.' : 'Opens fitted to the screen; people pinch to zoom. Only signed-in team members can see it.'}
          </Text>
        </View>
      ) : null}
      {kind === 'pdf' ? (
        <View style={styles.imageBlock}>
          <Button
            label={uploading ? 'Uploading…' : upload || hasFile ? 'Replace PDF' : 'Choose PDF'}
            icon="pdf"
            variant="glass"
            loading={uploading}
            disabled={busy || uploading}
            onPress={async () => {
              setMessage(null);
              setUploading(true);
              const result = await pickAndUploadResourcePdf();
              setUploading(false);
              if (result.error) return setMessage(result.error);
              if (result.path) {
                if (upload) removeResourceFile(upload.path);
                setUpload({ path: result.path, name: result.name });
                setUrl('');
              }
            }}
          />
          <Text variant="caption" color="textTertiary" style={styles.note}>
            {upload
              ? `${upload.name ?? 'PDF'} uploaded. Tap ${editor ? 'Send for approval' : isNew ? 'Add resource' : 'Save'} to use it.`
              : 'Pick it from your phone or computer, up to 50 MB. Only signed-in team members can open it.'}
          </Text>
        </View>
      ) : null}
      <Field
        label={kind === 'image' ? 'Or an image link' : kind === 'pdf' ? 'Or a link' : 'Link'}
        value={url}
        onChangeText={setUrl}
        placeholder={upload ? 'Uses the file you just uploaded' : hasFile ? 'Uses the file stored in the app' : 'https://'}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        hint={
          hasFile
            ? 'This one opens a file stored in the app. Paste a link here only to replace it.'
            : 'Paste the full web address. Dropbox links work.'
        }
      />
      <Field label="Speaker" value={speaker} onChangeText={setSpeaker} placeholder="Optional" autoCapitalize="words" />

      <Toggle
        label="Published"
        hint={isNew ? 'Everyone with resource alerts on gets a notification when you save.' : 'Turn off to hide it from the team.'}
        value={published}
        onChange={setPublished}
      />

      {message ? (
        <Text variant="footnote" color="danger">
          {message}
        </Text>
      ) : null}
      {sent ? (
        <>
          <Text variant="subheadline" color="success" style={styles.center}>
            Sent for approval. It goes live once an admin approves it; you’ll get a notification.
          </Text>
          <Button label="Done" icon="check" onPress={() => router.back()} />
        </>
      ) : (
        <Button label={editor ? 'Send for approval' : isNew ? 'Add resource' : 'Save'} icon="check" loading={busy} onPress={save} />
      )}
      {isNew || editor ? null : <Button label="Delete resource" icon="trash" variant="quiet" disabled={busy} onPress={remove} />}
      <Text variant="caption" color="textTertiary" style={styles.center}>
        {editor ? 'An admin checks your changes before the team sees them.' : 'Everyone sees your changes the next time they open the app.'}
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: Spacing.lg },
  center: { textAlign: 'center' },
  note: { paddingHorizontal: Spacing.xs, marginTop: -Spacing.sm },
  imageBlock: { gap: Spacing.md },
  preview: { width: '100%', height: 220, borderRadius: Radius.lg },
});
