import { useRouter } from 'expo-router';

import { ListRow } from '@/components/ui/ListRow';

/**
 * Invictus Culture in Quick Links (Home and Resources). It's a screen in the app, not a
 * resource row, so it lives in code: a row in the database would show in older app
 * versions that don't have the Culture screen.
 */
export function CultureLinkRow() {
  const router = useRouter();
  return (
    <ListRow
      icon="photo"
      title="Invictus Culture"
      subtitle="Photos and videos from our events"
      meta="Gallery"
      onPress={() => router.push('/culture', { withAnchor: true })}
    />
  );
}
