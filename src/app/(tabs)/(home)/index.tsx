import { useRouter } from 'expo-router';
import { type NativeScrollEvent, type NativeSyntheticEvent, StyleSheet, View } from 'react-native';
import { useSharedValue } from 'react-native-reanimated';

import { Countdown } from '@/components/motion/Countdown';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { ListRow } from '@/components/ui/ListRow';
import { Pill } from '@/components/ui/Pill';
import { Screen } from '@/components/ui/Screen';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { TAB_HEADER_HEIGHT } from '@/components/ui/TabHeader';
import { Text } from '@/components/ui/Text';
import { AccountButton } from '@/features/account/AccountButton';
import { CultureLinkRow } from '@/features/culture/CultureLinkRow';
import { TeamHero } from '@/features/home/TeamHero';
import { eventDay, formatEventPlace, formatEventWhen, formatRelativeDay, greeting, isUpcoming } from '@/data/format';
import { useContent } from '@/data/content';
import { registrationUrlOf } from '@/data/mock';
import type { TeamEvent } from '@/data/types';
import { openDocument } from '@/features/media/openDocument';
import { rowKind } from '@/features/resources/kinds';
import { useResourceRow } from '@/features/resources/useResourceRow';
import { ReorderLink } from '@/features/resources/ReorderLink';
import { useTheme } from '@/theme/ThemeProvider';
import { Spacing } from '@/theme/tokens';

export default function HomeScreen() {
  const router = useRouter();
  const { events, resources, welcome } = useContent();
  const rowActions = useResourceRow();

  const upcoming = events.filter((e) => isUpcoming(e)).sort((a, b) => a.date.localeCompare(b.date));
  const nextEvent = upcoming[0];
  const nextGroupEval = upcoming.find((e) => e.type === 'group_evaluation');
  // Every resource an admin puts in the Quick Links section shows here too, in the same order.
  const quickLinks = resources.filter((r) => r.section === 'Quick Links');

  // How far Home has scrolled (from where it rests), for the team photo's parallax.
  const scrollY = useSharedValue(0);
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) =>
    scrollY.set(e.nativeEvent.contentOffset.y + (e.nativeEvent.contentInset?.top ?? 0));

  return (
    <Screen tabRoot onScroll={onScroll} scrollEventThrottle={16}>
      <View style={styles.top}>
        <View style={styles.brand}>
          <BrandLogo width={150} />
          <Text variant="title3" color="textSecondary">
            {greeting()}
          </Text>
        </View>
        {/* Same height and spot as the buttons in Leaderboard's header row. */}
        <View style={styles.topBar}>
          <AccountButton />
        </View>
      </View>

      <TeamHero onPress={() => router.push('/culture')} scrollY={scrollY} />

      <Card>
        {welcome.map((para) => (
          <Text key={para.slice(0, 16)} variant="callout" style={styles.welcome}>
            {para}
          </Text>
        ))}
      </Card>

      {nextEvent ? <EventCard event={nextEvent} label="Next up" /> : null}
      {/* The guest link always rides with the next Group Evaluation, even when something else is sooner. */}
      {nextGroupEval && nextGroupEval.id !== nextEvent?.id ? <EventCard event={nextGroupEval} label="Next Group Evaluation" /> : null}

      {/* Always shown: Invictus Culture leads the list, then the Quick Links resources. */}
      <SectionHeader title="Quick Links" action="All resources" onAction={() => router.push('/resources')} />
      <CultureLinkRow />
      {quickLinks.map((r) => (
        <ListRow
          key={r.id}
          icon={rowKind(r).icon}
          title={r.title}
          subtitle={r.speaker}
          meta={rowKind(r).label}
          {...rowActions(r, { withAnchor: true })}
        />
      ))}
      <ReorderLink label="Change Quick Links order" />
    </Screen>
  );
}

/** An upcoming event; Group Evaluations carry the guest registration button. */
function EventCard({ event, label }: { event: TeamEvent; label: string }) {
  const { colors } = useTheme();
  const router = useRouter();
  const guestUrl = event.type === 'group_evaluation' ? registrationUrlOf(event) : undefined;
  return (
    <Card onPress={() => router.push(`/events/${event.id}`, { withAnchor: true })} tintColor={colors.brandSoft}>
      <View style={styles.cardHead}>
        <Pill label={label} filled color={colors.brand} textColor={colors.onBrand} />
        <Text variant="caption" color="textSecondary">
          {formatRelativeDay(eventDay(event))}
        </Text>
      </View>
      <Text variant="title2" style={styles.cardTitle}>
        {event.title}
      </Text>
      <View style={styles.metaRow}>
        <Icon name="clock" size={14} color={colors.textSecondary} />
        <Text variant="subheadline" color="textSecondary" style={styles.metaText}>
          {formatEventWhen(event)}
        </Text>
      </View>
      <View style={styles.metaRow}>
        <Icon name={event.isVirtual ? 'video' : 'pin'} size={14} color={colors.textSecondary} />
        <Text variant="subheadline" color="textSecondary" style={styles.metaText}>
          {formatEventPlace(event)}
        </Text>
      </View>
      {showCountdown(event) ? (
        <View style={styles.countdown}>
          <Countdown until={event.startsAt!} />
        </View>
      ) : null}
      {guestUrl ? (
        <View style={styles.cardAction}>
          <Button label="Register a guest" icon="link" onPress={() => openDocument(guestUrl)} />
        </View>
      ) : null}
    </Card>
  );
}

/** A live countdown when the event has a start time in the next two weeks. */
function showCountdown(event: TeamEvent) {
  if (!event.startsAt) return false;
  const ms = new Date(event.startsAt).getTime() - Date.now();
  return ms > 0 && ms < 14 * 24 * 60 * 60 * 1000;
}

const styles = StyleSheet.create({
  countdown: { marginTop: Spacing.md },
  welcome: { lineHeight: 23, marginBottom: 12 },
  top: {},
  topBar: { position: 'absolute', top: 0, right: 0, height: TAB_HEADER_HEIGHT, justifyContent: 'center' },
  brand: { alignItems: 'center', gap: Spacing.sm, paddingHorizontal: 48 },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  inlineTitle: { flex: 1 },
  cardTitle: { marginTop: Spacing.sm, marginBottom: Spacing.xs },
  cardAction: { marginTop: Spacing.md },
  metaRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.xs, marginTop: Spacing.xxs },
  // Lets a long address wrap inside the card instead of running off its edge.
  metaText: { flexShrink: 1 },
});
