import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { useContent } from '@/data/content';
import type { ResourceKind } from '@/data/types';
import { deleteRow, loadResource, type ResourceRow, saveResource } from '@/features/admin/adminContent';
import { Choices, confirmDelete, Field, Toggle } from '@/features/admin/form';
import { KIND_LABEL } from '@/features/resources/kinds';
import { useAuth } from '@/lib/AuthProvider';
import { Spacing } from '@/theme/tokens';

const KINDS = (['pdf', 'video', 'audio', 'link'] as ResourceKind[]).map((value) => ({ value, label: KIND_LABEL[value] }));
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

  if (role !== 'admin') {
    return (
      <Screen>
        <Text color="textSecondary">Only admins can edit resources.</Text>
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
  const [kind, setKind] = useState<ResourceKind>(initial.kind);
  const [url, setUrl] = useState(initial.url ?? '');
  const [speaker, setSpeaker] = useState(initial.speaker ?? '');
  const [published, setPublished] = useState(initial.published);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const hasFile = !!initial.storage_path;

  const save = async () => {
    setMessage(null);
    const sectionName = section === NEW_SECTION ? newSection.trim() : section;
    if (!title.trim()) return setMessage('Add a title.');
    if (!sectionName) return setMessage('Name the new section.');
    const link = url.trim();
    if (link && !/^https?:\/\//i.test(link)) return setMessage('Links start with https://');
    if (!link && !hasFile) return setMessage('Add the link people open.');

    setBusy(true);
    const error = await saveResource({
      id: initial.id,
      title: title.trim(),
      section: sectionName,
      kind,
      url: link || null,
      // A pasted link replaces a file stored in the app.
      storage_path: link ? null : initial.storage_path,
      speaker: speaker.trim() || null,
      published,
    });
    if (error) {
      setBusy(false);
      return setMessage(error);
    }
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
      <Choices label="Type" options={KINDS} value={kind} onChange={setKind} />
      <Field
        label="Link"
        value={url}
        onChangeText={setUrl}
        placeholder={hasFile ? 'Uses the file stored in the app' : 'https://'}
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
      <Button label={isNew ? 'Add resource' : 'Save'} icon="check" loading={busy} onPress={save} />
      {isNew ? null : <Button label="Delete resource" icon="trash" variant="quiet" disabled={busy} onPress={remove} />}
      <Text variant="caption" color="textTertiary" style={styles.center}>
        Everyone sees your changes the next time they open the app.
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: Spacing.lg },
  center: { textAlign: 'center' },
  note: { paddingHorizontal: Spacing.xs, marginTop: -Spacing.sm },
});
