import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { useContent } from '@/data/content';
import type { EventType } from '@/data/types';
import { deleteRow, type EventRow, loadEvent, parseFormDate, parseFormTime, saveEvent, toFormDate, toFormTime } from '@/features/admin/adminContent';
import { Choices, confirmDelete, Field, Toggle } from '@/features/admin/form';
import { submitEvent } from '@/features/admin/submissions';
import { useAuth } from '@/lib/AuthProvider';
import { Spacing } from '@/theme/tokens';

import { EVENT_LABEL } from '../index';

const TYPES = (Object.keys(EVENT_LABEL) as EventType[]).map((value) => ({ value, label: EVENT_LABEL[value] }));

/** Admins add, change or delete an event here. `id` is the event's slug or id, or "new". */
export default function EditEventScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { role } = useAuth();
  const isNew = id === 'new';
  const [row, setRow] = useState<EventRow | null | undefined>(isNew ? blankEvent() : undefined);

  useEffect(() => {
    if (!isNew && id) loadEvent(id).then(setRow);
  }, [id, isNew]);

  if (role !== 'admin' && role !== 'editor') {
    return (
      <Screen>
        <Text color="textSecondary">Only admins and editors can edit events.</Text>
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
        <Text color="textSecondary">Event not found.</Text>
      </Screen>
    );
  }
  return <Editor initial={row} isNew={isNew} />;
}

function blankEvent(): EventRow {
  return {
    title: '',
    type: 'group_evaluation',
    event_date: new Date().toISOString().slice(0, 10),
    starts_at: null,
    ends_at: null,
    venue: '',
    city: '',
    is_virtual: false,
    registration_url: null,
    recording_url: null,
    description: '',
    published: true,
  };
}

function Editor({ initial, isNew }: { initial: EventRow; isNew: boolean }) {
  const router = useRouter();
  const { refresh } = useContent();
  const [title, setTitle] = useState(initial.title);
  const [type, setType] = useState<EventType>(initial.type);
  const [date, setDate] = useState(isNew ? '' : toFormDate(initial.event_date));
  const [start, setStart] = useState(toFormTime(initial.starts_at));
  const [end, setEnd] = useState(toFormTime(initial.ends_at));
  const [venue, setVenue] = useState(initial.venue);
  const [city, setCity] = useState(initial.city);
  const [virtual, setVirtual] = useState(initial.is_virtual);
  const [registration, setRegistration] = useState(initial.registration_url ?? '');
  const [recording, setRecording] = useState(initial.recording_url ?? '');
  const [description, setDescription] = useState(initial.description);
  const [published, setPublished] = useState(initial.published);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  // Editors' changes wait for an admin (migration 0026); admins' go live straight away.
  const editor = useAuth().role === 'editor';
  const [sent, setSent] = useState(false);

  const save = async () => {
    setMessage(null);
    const ymd = parseFormDate(date);
    if (!title.trim()) return setMessage('Add a title.');
    if (!ymd) return setMessage('Enter the date like 12/4/2026.');
    const startsAt = parseFormTime(start, ymd);
    const endsAt = parseFormTime(end, ymd);
    if (startsAt === undefined || endsAt === undefined) return setMessage('Enter times like 7:00 PM, or leave them empty.');
    if (endsAt && !startsAt) return setMessage('Add a start time, or leave the end time empty.');

    setBusy(true);
    const error = await (editor ? submitEvent : saveEvent)({
      id: initial.id,
      title: title.trim(),
      type,
      event_date: ymd,
      starts_at: startsAt,
      ends_at: endsAt,
      venue: venue.trim(),
      city: city.trim(),
      is_virtual: virtual,
      registration_url: registration.trim() || null,
      recording_url: recording.trim() || null,
      description: description.trim(),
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
    await refresh();
    setBusy(false);
    if (isNew) router.replace('/events');
    else router.back();
  };

  const remove = async () => {
    if (!initial.id || !(await confirmDelete(initial.title))) return;
    setBusy(true);
    const error = await deleteRow('events', initial.id);
    if (error) {
      setBusy(false);
      return setMessage(error);
    }
    await refresh();
    setBusy(false);
    router.replace('/events');
  };

  return (
    <Screen contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: isNew ? 'Add event' : 'Edit event' }} />

      <Field label="Title" value={title} onChangeText={setTitle} placeholder="Group Evaluation" autoCapitalize="words" />
      <Choices label="Type" options={TYPES} value={type} onChange={setType} />
      <Field label="Date" value={date} onChangeText={setDate} placeholder="12/4/2026" keyboardType="numbers-and-punctuation" />
      <Field
        label="Start time"
        value={start}
        onChangeText={setStart}
        placeholder="7:00 PM"
        autoCapitalize="characters"
        hint="Leave empty to show “Time TBD”. Times are in this phone’s time zone."
      />
      <Field label="End time" value={end} onChangeText={setEnd} placeholder="9:00 PM" autoCapitalize="characters" />

      <Toggle label="Online event" hint="Shows a video icon instead of a place." value={virtual} onChange={setVirtual} />
      <Field
        label={virtual ? 'Platform' : 'Venue'}
        value={venue}
        onChangeText={setVenue}
        placeholder={virtual ? 'Zoom' : 'St. Louis Union Station Hotel'}
      />
      {virtual ? null : <Field label="City" value={city} onChangeText={setCity} placeholder="St. Louis, MO" />}

      <Field
        label={type === 'group_evaluation' ? 'Guest registration link' : 'Registration or join link'}
        value={registration}
        onChangeText={setRegistration}
        placeholder="https://"
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        hint={type === 'group_evaluation' ? 'Empty uses the team’s usual guest registration page.' : undefined}
      />
      <Field
        label="Recording link"
        value={recording}
        onChangeText={setRecording}
        placeholder="https://"
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        hint="Shows a Watch recording button once the event is over."
      />
      <Field label="Description" value={description} onChangeText={setDescription} placeholder="Optional" multiline />

      <Toggle
        label="Published"
        hint={isNew ? 'Everyone with event alerts on gets a notification when you save.' : 'Turn off to hide it from the team.'}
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
        <Button label={editor ? 'Send for approval' : isNew ? 'Add event' : 'Save'} icon="check" loading={busy} onPress={save} />
      )}
      {isNew || editor ? null : <Button label="Delete event" icon="trash" variant="quiet" disabled={busy} onPress={remove} />}
      <Text variant="caption" color="textTertiary" style={styles.center}>
        {editor ? 'An admin checks your changes before the team sees them.' : 'Everyone sees your changes the next time they open the app.'}
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: Spacing.lg },
  center: { textAlign: 'center' },
});
