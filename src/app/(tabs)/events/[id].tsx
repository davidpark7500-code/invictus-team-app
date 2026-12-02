import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { Pill } from '@/components/ui/Pill';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { formatEventPlace, formatEventWhen, isUpcoming } from '@/data/format';
import { useContent } from '@/data/content';
import { registrationUrlOf } from '@/data/mock';
import { addToCalendar, type CalendarResult } from '@/features/events/addToCalendar';
import { openDocument } from '@/features/media/openDocument';
import { useAuth } from '@/lib/AuthProvider';
import { useTheme } from '@/theme/ThemeProvider';
import { Spacing } from '@/theme/tokens';

import { EVENT_LABEL } from './index';

export default function EventDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { events } = useContent();
  const event = events.find((e) => e.id === id);
  const { colors } = useTheme();
  const router = useRouter();
  const { role } = useAuth();
  const [calendarState, setCalendarState] = useState<CalendarResult | null>(null);

  if (!event) {
    return (
      <Screen>
        <Text color="textSecondary">Event not found.</Text>
      </Screen>
    );
  }

  const past = !isUpcoming(event);
  const registerUrl = registrationUrlOf(event);
  const registerLabel = event.type === 'group_evaluation' ? 'Register a guest' : event.isVirtual ? 'Join / Register' : 'Register';
  const endTime = event.endsAt
    ? new Date(event.endsAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
    : undefined;

  return (
    <Screen contentContainerStyle={styles.content}>
      <Pill label={EVENT_LABEL[event.type]} />
      <Text variant="title1">{event.title}</Text>

      <Card>
        <Row icon="clock" text={event.startsAt && endTime ? `${formatEventWhen(event)} – ${endTime}` : formatEventWhen(event)} />
        <Row icon={event.isVirtual ? 'video' : 'pin'} text={formatEventPlace(event)} />
      </Card>

      {event.description ? (
        <Text variant="body" color="textSecondary">
          {event.description}
        </Text>
      ) : null}

      <View style={styles.actions}>
        {past ? (
          <Button label="Watch recording" icon="play" disabled={!event.recordingUrl} />
        ) : (
          <>
            <Button label={registerLabel} icon="link" disabled={!registerUrl} onPress={() => registerUrl && openDocument(registerUrl)} />
            <Button
              label={calendarState === 'added' ? 'Added to calendar' : 'Add to calendar'}
              icon={calendarState === 'added' ? 'check' : 'events'}
              variant="glass"
              onPress={async () => setCalendarState(await addToCalendar(event))}
            />
          </>
        )}
      </View>
      {role === 'admin' || role === 'editor' ? (
        <Button label="Edit event" icon="edit" variant="glass" onPress={() => router.push(`/events/edit/${event.id}`)} />
      ) : null}
      {event.startsAt ? (
        <Text variant="caption" color="textTertiary">
          Times shown in your device time zone ({Intl.DateTimeFormat().resolvedOptions().timeZone}).
        </Text>
      ) : null}
      <View style={{ height: 0, borderColor: colors.border }} />
    </Screen>
  );
}

function Row({ icon, text }: { icon: 'clock' | 'video' | 'pin'; text: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.row}>
      <Icon name={icon} size={16} color={colors.accent} />
      <Text variant="subheadline" style={styles.rowText}>
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: Spacing.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: Spacing.xs },
  rowText: { flex: 1 },
  actions: { gap: Spacing.sm },
});
