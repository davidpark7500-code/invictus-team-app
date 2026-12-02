import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Text } from '@/components/ui/Text';
import { confirmDelete } from '@/features/admin/form';
import { supabase } from '@/lib/supabase';
import { useTheme } from '@/theme/ThemeProvider';
import { Radius, Spacing } from '@/theme/tokens';

import { approveItems, type CultureItem, deleteItems } from './culture';

/**
 * Admins: photos members sent, waiting to be approved (migration 0023). Approve publishes
 * them to the album they chose; Delete removes them for good. Nobody else sees them meanwhile.
 */
export function ReviewCard({ items, onChanged }: { items: CultureItem[]; onChanged: () => void }) {
  const { colors } = useTheme();
  const [names, setNames] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  // Who sent each one (created_by links to the sign-in, so names are looked up separately).
  const senders = [...new Set(items.map((i) => i.created_by).filter(Boolean))] as string[];
  const sendersKey = senders.join(',');
  useEffect(() => {
    if (!supabase || !sendersKey) return;
    let cancelled = false;
    supabase
      .from('profiles')
      .select('id, full_name')
      .in('id', sendersKey.split(','))
      .then(({ data }) => {
        if (!cancelled) setNames(Object.fromEntries((data ?? []).map((p) => [p.id as string, p.full_name as string])));
      });
    return () => {
      cancelled = true;
    };
  }, [sendersKey]);

  const run = async (key: string, work: () => Promise<string | null>) => {
    setBusy(key);
    const error = await work();
    setBusy(null);
    if (error) alert(error);
    else onChanged();
  };

  return (
    <Card>
      <View style={styles.body}>
        <View style={styles.head}>
          <Text variant="headline" style={styles.grow}>
            Waiting for review · {items.length}
          </Text>
          {items.length > 1 ? (
            <Button
              label="Approve all"
              variant="glass"
              loading={busy === 'all'}
              onPress={() => run('all', () => approveItems(items.map((i) => i.id)))}
            />
          ) : null}
        </View>
        <Text variant="footnote" color="textSecondary">
          Sent by the team. Only admins see these until you approve them.
        </Text>
        {items.map((item) => (
          <View key={item.id} style={[styles.row, { borderTopColor: colors.border }]}>
            <Image source={{ uri: item.thumb_url ?? item.url }} style={[styles.thumb, { backgroundColor: colors.fill }]} contentFit="cover" />
            <View style={styles.grow}>
              <Text variant="subheadline" style={styles.bold}>
                {(item.created_by && names[item.created_by]) || 'A teammate'}
              </Text>
              <Text variant="footnote" color="textSecondary">
                {item.album}
                {item.caption ? ` · ${item.caption}` : ''}
              </Text>
              <View style={styles.actions}>
                <View style={styles.grow}>
                  <Button label="Approve" loading={busy === item.id} disabled={!!busy} onPress={() => run(item.id, () => approveItems([item.id]))} />
                </View>
                <View style={styles.grow}>
                  <Button
                    label="Delete"
                    variant="glass"
                    disabled={!!busy}
                    onPress={async () => {
                      if (await confirmDelete('this photo')) run(`x${item.id}`, () => deleteItems([item]));
                    }}
                  />
                </View>
              </View>
            </View>
          </View>
        ))}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  body: { gap: Spacing.sm },
  head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  grow: { flex: 1 },
  row: { flexDirection: 'row', gap: Spacing.md, paddingTop: Spacing.md, borderTopWidth: StyleSheet.hairlineWidth },
  thumb: { width: 96, height: 96, borderRadius: Radius.input },
  bold: { fontWeight: '600' },
  actions: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.sm },
});
