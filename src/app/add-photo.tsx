import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { useSquareCrop } from '@/components/media/SquareCropper';
import { MyAvatar } from '@/features/account/MyAvatar';
import { chooseProfilePhoto } from '@/features/account/profilePhoto';
import { useAccount } from '@/features/account/useAccount';
import { useAuth } from '@/lib/AuthProvider';
import { Spacing } from '@/theme/tokens';

/**
 * Shown once after someone signs in without a photo (usePhotoPrompt), again now and then right
 * after they log a sale (useEngagementPrompts, `after=sale`), and from "Add your photo" on their
 * own Ranking row. They can also add one from the Account screen.
 */
export default function AddPhotoScreen() {
  const router = useRouter();
  const { after } = useLocalSearchParams<{ after?: string }>();
  const { session, setPhotoUrl } = useAuth();
  const { name } = useAccount();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cropper, cropSquare] = useSquareCrop();

  const choose = async () => {
    if (!session) return;
    setError(null);
    setBusy(true);
    const result = await chooseProfilePhoto(session.user.id, cropSquare);
    setBusy(false);
    if (result.error) return setError(result.error);
    if (result.url) {
      setPhotoUrl(result.url);
      router.back();
    }
  };

  return (
    <Screen playerInset={false} contentContainerStyle={styles.content}>
      {cropper}
      <View style={styles.top}>
        <MyAvatar size={120} />
        <Text variant="title1" style={styles.center}>
          {after === 'sale' ? 'Put a face on that sale' : 'Add your photo'}
        </Text>
        <Text variant="body" color="textSecondary" style={styles.center}>
          {after === 'sale'
            ? `Your sale just went up in Live activity. With a photo, the team sees ${name} on the podium and in the feed, not just initials.`
            : `It shows beside ${name} on the Leaderboard, so the team can put a face to every sale.`}
        </Text>
      </View>
      {error ? (
        <Text variant="footnote" color="danger" style={styles.center}>
          {error}
        </Text>
      ) : null}
      <Button label="Choose a photo" icon="photo" loading={busy} onPress={choose} />
      <Button label="Not now" variant="quiet" disabled={busy} onPress={() => router.back()} />
      <Text variant="caption" color="textTertiary" style={styles.center}>
        You can add or change it any time: tap your initials at the top right.
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: Spacing.xxl, gap: Spacing.md },
  top: { alignItems: 'center', gap: Spacing.md, marginBottom: Spacing.lg },
  center: { textAlign: 'center' },
});
