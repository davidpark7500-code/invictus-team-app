import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { Pressable } from '@/components/ui/Pressable';
import { Screen } from '@/components/ui/Screen';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { Text } from '@/components/ui/Text';
import { type CultureItem, groupAlbums, useCulture } from '@/features/culture/culture';
import { CultureGrid } from '@/features/culture/CultureGrid';
import { CultureViewer } from '@/features/culture/CultureViewer';
import { useAuth } from '@/lib/AuthProvider';
import { useTheme } from '@/theme/ThemeProvider';
import { Radius, Spacing } from '@/theme/tokens';

/** How many tiles an album shows under "All" before "See all". */
const PREVIEW = 6;
const ALL = '__all__';

/** Invictus Culture: photos and videos from our events, one album per event. */
export default function CultureScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { role } = useAuth();
  const isAdmin = role === 'admin';
  const { items, error, refreshing, refresh, reload } = useCulture();
  const [filter, setFilter] = useState(ALL);
  const [open, setOpen] = useState<{
    list: CultureItem[];
    index: number;
  } | null>(null);

  // Back from adding or editing: show the change.
  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );

  const albums = useMemo(() => groupAlbums(items ?? []), [items]);
  const shown = filter === ALL ? albums : albums.filter((a) => a.name === filter);
  const photos = (items ?? []).filter((i) => i.kind === 'photo').length;
  const videos = (items ?? []).length - photos;

  return (
    <>
      <Screen refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>
        <Text variant="body" color="textSecondary">
          Moments from our events, trips and celebrations. This is who we are.
        </Text>

        {isAdmin ? (
          <Button
            label="Add photos and videos"
            icon="add"
            variant="glass"
            onPress={() => router.push(filter === ALL ? '/culture/add' : `/culture/add?album=${encodeURIComponent(filter)}`)}
          />
        ) : null}

        {items === null ? (
          <ActivityIndicator style={styles.loading} />
        ) : items.length === 0 ? (
          <Card>
            <View style={styles.empty}>
              <View style={[styles.emptyIcon, { backgroundColor: colors.brandSoft }]}>
                <Icon name="photo" size={26} color={colors.brandText} />
              </View>
              <Text variant="headline" style={styles.center}>
                Photos and videos are on their way
              </Text>
              <Text variant="subheadline" color="textSecondary" style={styles.center}>
                {error ?? 'Moments from our events will show up here.'}
              </Text>
            </View>
          </Card>
        ) : (
          <>
            {albums.length > 1 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} style={styles.chipRow}>
                <Chip label="All" on={filter === ALL} onPress={() => setFilter(ALL)} />
                {albums.map((a) => (
                  <Chip key={a.name} label={a.name} on={filter === a.name} onPress={() => setFilter(a.name)} />
                ))}
              </ScrollView>
            ) : null}

            {filter === ALL ? (
              <Text variant="footnote" color="textTertiary">
                {count(photos, 'photo')}
                {videos ? ` · ${count(videos, 'video')}` : ''}
                {albums.length > 1 ? ` · ${count(albums.length, 'album')}` : ''}
              </Text>
            ) : null}

            {shown.map((album) => {
              const preview = filter === ALL && album.items.length > PREVIEW;
              const tiles = preview ? album.items.slice(0, PREVIEW) : album.items;
              return (
                <View key={album.name} style={styles.album}>
                  <SectionHeader
                    title={album.name}
                    action={preview ? `See all ${album.items.length}` : undefined}
                    onAction={() => setFilter(album.name)}
                  />
                  <CultureGrid items={tiles} onOpen={(index) => setOpen({ list: album.items, index })} />
                </View>
              );
            })}
          </>
        )}
      </Screen>

      <CultureViewer
        list={open?.list ?? []}
        startIndex={open?.index ?? 0}
        visible={open !== null}
        onClose={() => setOpen(null)}
        onEdit={
          isAdmin
            ? (item) => {
                setOpen(null);
                router.push(`/culture/edit/${item.id}`);
              }
            : undefined
        }
        onDeleted={() => {
          setOpen(null);
          reload();
        }}
      />
    </>
  );
}

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: on }}
      style={[styles.chip, { backgroundColor: on ? colors.brand : colors.fill }]}>
      <Text
        variant="subheadline"
        numberOfLines={1}
        style={{
          color: on ? colors.onBrand : colors.text,
          fontWeight: on ? '600' : '400',
        }}>
        {label}
      </Text>
    </Pressable>
  );
}

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

const styles = StyleSheet.create({
  loading: { marginTop: Spacing.xl },
  empty: { alignItems: 'center', gap: Spacing.sm, paddingVertical: Spacing.lg },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.xs,
  },
  center: { textAlign: 'center' },
  // Lets the chips run edge to edge past the screen's side padding.
  chipRow: { marginHorizontal: -Spacing.lg },
  chips: { gap: Spacing.sm, paddingHorizontal: Spacing.lg },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Radius.pill,
  },
  album: { gap: Spacing.sm },
});
