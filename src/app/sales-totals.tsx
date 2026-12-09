import { useRouter } from 'expo-router';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { ORDER_PRICE, useSalesTotals } from '@/features/admin/salesTotals';
import { formatWeekRange } from '@/features/leaderboard/period';
import { useAuth } from '@/lib/AuthProvider';
import { useTheme } from '@/theme/ThemeProvider';
import { Spacing } from '@/theme/tokens';

const number = (n: number) => n.toLocaleString('en-US');
const dollars = (n: number) => `$${n.toLocaleString('en-US')}`;

/**
 * Admins: the team's memberships and $150 orders this week (Wednesday to Tuesday), to date and
 * week by week. Live: it updates as sales are logged or undone (Account > Sales totals).
 */
export default function SalesTotalsScreen() {
  const router = useRouter();
  const { role } = useAuth();
  const { colors } = useTheme();
  const totals = useSalesTotals();

  if (role !== 'admin') {
    return (
      <Screen>
        <Text color="textSecondary">Only admins can see sales totals.</Text>
      </Screen>
    );
  }

  return (
    <Screen playerInset={false} contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <Text variant="title1">Sales totals</Text>
        <Button label="Close" variant="quiet" onPress={() => router.back()} />
      </View>

      {totals === undefined ? (
        <ActivityIndicator />
      ) : totals === null ? (
        <Text color="danger">Couldn’t load the totals. Check your connection and try again.</Text>
      ) : (
        <>
          <Text variant="footnote" color="textSecondary" style={styles.label}>
            THIS WEEK · {formatWeekRange(totals.thisWeek.week).toUpperCase()}
          </Text>
          <Card>
            <Pair memberships={totals.thisWeek.memberships} orders={totals.thisWeek.orders} />
          </Card>

          <Text variant="footnote" color="textSecondary" style={styles.label}>
            TO DATE
          </Text>
          <Card>
            <Pair memberships={totals.toDate.memberships} orders={totals.toDate.orders} />
            <Text variant="footnote" color="textTertiary" style={styles.center}>
              {dollars(totals.toDate.orders * ORDER_PRICE)} in orders since {formatWeekRange(totals.weeks.at(-1)!.week).split(' – ')[0]}
            </Text>
          </Card>

          <Text variant="footnote" color="textSecondary" style={styles.label}>
            BY WEEK
          </Text>
          <Card>
            <View style={styles.tableHead}>
              <Text variant="caption" color="textTertiary" style={styles.weekCol}>
                Wed to Tue
              </Text>
              <Text variant="caption" color="textTertiary" style={styles.numCol}>
                Memberships
              </Text>
              <Text variant="caption" color="textTertiary" style={styles.numCol}>
                Orders
              </Text>
            </View>
            {totals.weeks.map((w, i) => (
              <View key={w.week} style={[styles.row, { borderTopColor: colors.border }]}>
                <View style={styles.weekCol}>
                  <Text variant="subheadline">{formatWeekRange(w.week)}</Text>
                  {i === 0 ? (
                    <Text variant="caption" color="textTertiary">
                      This week, so far
                    </Text>
                  ) : null}
                </View>
                <Text variant="headline" style={[styles.numCol, { color: colors.brandText }]}>
                  {number(w.memberships)}
                </Text>
                <Text variant="headline" style={[styles.numCol, { color: colors.blueText }]}>
                  {number(w.orders)}
                </Text>
              </View>
            ))}
          </Card>

          <Text variant="caption" color="textTertiary" style={styles.center}>
            Updates as the team logs sales. The store reviewers’ test account isn’t counted.
          </Text>
        </>
      )}
    </Screen>
  );
}

function Pair({ memberships, orders }: { memberships: number; orders: number }) {
  const { colors } = useTheme();
  return (
    <View style={styles.pair}>
      <View style={styles.stat}>
        <Text style={[styles.big, { color: colors.brandText }]}>{number(memberships)}</Text>
        <Text variant="subheadline" color="textSecondary">
          {memberships === 1 ? 'Membership' : 'Memberships'}
        </Text>
      </View>
      <View style={[styles.divider, { backgroundColor: colors.border }]} />
      <View style={styles.stat}>
        <Text style={[styles.big, { color: colors.blueText }]}>{number(orders)}</Text>
        <Text variant="subheadline" color="textSecondary">
          {orders === 1 ? '$150 order' : '$150 orders'}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: Spacing.xl },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  label: { marginTop: Spacing.sm, marginLeft: Spacing.xs },
  pair: { flexDirection: 'row', alignItems: 'center', paddingVertical: Spacing.sm },
  stat: { flex: 1, alignItems: 'center', gap: 2 },
  big: { fontSize: 48, fontWeight: '700', lineHeight: 54, fontVariant: ['tabular-nums'] },
  divider: { width: StyleSheet.hairlineWidth, alignSelf: 'stretch' },
  center: { textAlign: 'center' },
  tableHead: { flexDirection: 'row', alignItems: 'flex-end', paddingBottom: Spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: Spacing.sm, borderTopWidth: StyleSheet.hairlineWidth },
  weekCol: { flex: 1, gap: 1 },
  numCol: { width: 96, textAlign: 'right', fontVariant: ['tabular-nums'] },
});
