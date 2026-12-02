import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { enablePushAlerts, type PushResult } from '@/features/leaderboard/push';
import { useTheme } from '@/theme/ThemeProvider';
import { Spacing } from '@/theme/tokens';

const PROBLEM: Partial<Record<PushResult, string>> = {
  denied: 'Notifications are blocked for this app. Turn them on in your phone’s Settings, then come back.',
  'needs-home-screen': 'On iPhone, add this site to your Home Screen (Share, then Add to Home Screen) and open it from there first.',
  unsupported: 'This browser can’t show notifications.',
  error: 'That didn’t work. Try again in a moment.',
};

/**
 * Suggests turning notifications on (opened by useEngagementPrompts). The phone's own
 * permission question only comes after they tap Turn on, so a "Not now" here can be asked
 * again later, while a "Don't Allow" in the system prompt can't.
 */
export default function EnableAlertsScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { after } = useLocalSearchParams<{ after?: string }>();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const turnOn = async () => {
    setProblem(null);
    setBusy(true);
    const result = await enablePushAlerts();
    setBusy(false);
    if (result === 'enabled') router.back();
    else setProblem(PROBLEM[result] ?? PROBLEM.error!);
  };

  return (
    <Screen playerInset={false} contentContainerStyle={styles.content}>
      <View style={styles.top}>
        <View style={[styles.badge, { backgroundColor: colors.brand }]}>
          <Icon name="bell" size={40} color={colors.onBrand} />
        </View>
        <Text variant="title1" style={styles.center}>
          {after === 'sale' ? 'Nice one. Want to know when they cheer?' : 'Know when the team wins'}
        </Text>
        <Text variant="body" color="textSecondary" style={styles.center}>
          Get a notification when a teammate logs a sale, when someone gives you kudos, and when new events go up.
        </Text>
      </View>
      {problem ? (
        <Text variant="footnote" color="danger" style={styles.center}>
          {problem}
        </Text>
      ) : null}
      <Button label="Turn on notifications" icon="bell" loading={busy} onPress={turnOn} />
      <Button label="Not now" variant="quiet" disabled={busy} onPress={() => router.back()} />
      <Text variant="caption" color="textTertiary" style={styles.center}>
        Choose which ones you get any time: tap your initials at the top right, then Notifications.
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: Spacing.xxl, gap: Spacing.md },
  top: { alignItems: 'center', gap: Spacing.md, marginBottom: Spacing.lg },
  badge: { width: 88, height: 88, borderRadius: 44, alignItems: 'center', justifyContent: 'center' },
  center: { textAlign: 'center' },
});
