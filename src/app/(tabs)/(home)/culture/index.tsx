import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Platform, RefreshControl, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Glass } from '@/components/glass/Glass';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { Pressable } from '@/components/ui/Pressable';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { confirmDelete, confirmDestructive } from '@/features/admin/form';
import { type CultureItem, deleteItem, deleteItems, groupAlbums, renameAlbum, setCaptions, setHeart, useCulture } from '@/features/culture/culture';
import { CultureFeed, type Rect } from '@/features/culture/CultureFeed';
import { ReviewCard } from '@/features/culture/ReviewCard';
import { Shimmer } from '@/components/motion/Shimmer';
import { CultureViewer } from '@/features/culture/CultureViewer';
import { useAuth } from '@/lib/AuthProvider';
import { useTheme } from '@/theme/ThemeProvider';
import { Radius, Spacing } from '@/theme/tokens';

const ALL = '__all__';
/** Posts drawn at first; more are added as you scroll near the end. */
const PAGE = 12;

/** Invictus Culture: photos and videos from our events, one album per event. */
export default function CultureScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { role } = useAuth();
  const isAdmin = role === 'admin';
  const { items: all, error, refreshing, refresh, reload } = useCulture();
  // Members' photos waiting for an admin stay out of the feed (admins review them below).
  const items = useMemo(() => all?.filter((i) => !i.pending) ?? null, [all]);
  const waiting = useMemo(() => (isAdmin ? (all ?? []).filter((i) => i.pending) : []), [all, isAdmin]);
  const [filter, setFilter] = useState(ALL);
  const [open, setOpen] = useState<{ list: CultureItem[]; index: number; from?: Rect } | null>(null);
  const { session } = useAuth();
  const meId = session?.user.id ?? 'me';
  // Admins: several tiles ticked at once, to delete or caption together.
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  // One video plays in the feed at a time; leaving the screen stops it.
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);

  // Back from adding or editing: show the change.
  useFocusEffect(
    useCallback(() => {
      reload();
      return () => setPlayingId(null);
    }, [reload]),
  );

  const albums = useMemo(() => groupAlbums(items ?? []), [items]);
  // Newest first, every album together, or one album.
  const feed = useMemo(() => (items ?? []).filter((i) => filter === ALL || i.album === filter), [items, filter]);
  const showFilter = (name: string) => {
    setFilter(name);
    setLimit(PAGE);
    setPlayingId(null);
  };
  const removeOne = async (item: CultureItem) => {
    if (!(await confirmDelete(item.caption || (item.kind === 'video' ? 'this video' : 'this photo')))) return;
    const err = await deleteItem(item);
    if (err) alert(err);
    else reload();
  };
  const photos = (items ?? []).filter((i) => i.kind === 'photo').length;
  const videos = (items ?? []).length - photos;

  const toggle = (item: CultureItem) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(item.id)) next.delete(item.id);
      else next.add(item.id);
      return next;
    });
  const startSelecting = (item?: CultureItem) => {
    setPlayingId(null);
    setSelecting(true);
    setSelected(new Set(item ? [item.id] : []));
  };
  const stopSelecting = () => {
    setSelecting(false);
    setSelected(new Set());
  };

  return (
    <View style={styles.root}>
      <Screen
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
        scrollEventThrottle={200}
        onScroll={({ nativeEvent: { layoutMeasurement, contentOffset, contentSize } }) => {
          // Near the end: draw the next few posts.
          if (limit < feed.length && layoutMeasurement.height + contentOffset.y > contentSize.height - 1500) setLimit((n) => n + PAGE);
        }}>
        <Text variant="body" color="textSecondary">
          Moments from our events, trips and celebrations. This is who we are.
        </Text>

        {isAdmin && !selecting ? (
          <View style={styles.adminRow}>
            <View style={styles.grow}>
              <Button
                label="Add photos and videos"
                icon="add"
                variant="glass"
                onPress={() => router.push(filter === ALL ? '/culture/add' : `/culture/add?album=${encodeURIComponent(filter)}`)}
              />
            </View>
            {items?.length ? <Button label="Select" variant="glass" onPress={() => startSelecting()} /> : null}
          </View>
        ) : null}
        {!isAdmin ? (
          <Button
            label="Share your photos"
            icon="photo"
            variant="glass"
            onPress={() => router.push(filter === ALL ? '/culture/submit' : `/culture/submit?album=${encodeURIComponent(filter)}`)}
          />
        ) : null}
        {waiting.length && !selecting ? <ReviewCard items={waiting} onChanged={reload} /> : null}
        {isAdmin && !selecting && items?.length ? (
          <Text variant="caption" color="textTertiary" style={styles.tip}>
            Each post has Edit caption and Delete. Tap Select to caption or delete several at once.
          </Text>
        ) : null}
        {isAdmin && !selecting && filter !== ALL ? (
          <RenameAlbum
            name={filter}
            onRenamed={(to) => {
              showFilter(to);
              reload();
            }}
          />
        ) : null}
        {selecting ? (
          <Text variant="subheadline" color="textSecondary" style={styles.tip}>
            Tap photos and videos to select them.
          </Text>
        ) : null}

        {items === null ? (
          <FeedSkeleton />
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
                <Chip label="All" on={filter === ALL} onPress={() => showFilter(ALL)} />
                {albums.map((a) => (
                  <Chip key={a.name} label={a.name} on={filter === a.name} onPress={() => showFilter(a.name)} />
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

            <CultureFeed
              // While selecting, every post is drawn so nothing is out of reach.
              items={selecting ? feed : feed.slice(0, limit)}
              playingId={playingId}
              onPlay={(item) => setPlayingId(item?.id ?? null)}
              onOpen={(index, from) => {
                setPlayingId(null);
                setOpen({ list: feed, index, from });
              }}
              meId={meId}
              onHeart={(item, on) => setHeart(item.id, on)}
              onEdit={isAdmin ? (item) => router.push(`/culture/edit/${item.id}`) : undefined}
              onDelete={isAdmin ? removeOne : undefined}
              selecting={selecting}
              selected={selected}
              onToggle={toggle}
              onLongPress={isAdmin && !selecting ? startSelecting : undefined}
            />
          </>
        )}
      </Screen>

      {selecting ? (
        <SelectionBar
          chosen={(items ?? []).filter((i) => selected.has(i.id))}
          onCancel={stopSelecting}
          onDone={() => {
            stopSelecting();
            reload();
          }}
        />
      ) : null}

      <CultureViewer
        list={open?.list ?? []}
        startIndex={open?.index ?? 0}
        from={open?.from}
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
    </View>
  );
}

/** Floats above the tab bar while selecting: caption or delete everything ticked. */
function SelectionBar({ chosen, onCancel, onDone }: { chosen: CultureItem[]; onCancel: () => void; onDone: () => void }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [captioning, setCaptioning] = useState(false);
  const [caption, setCaption] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const n = chosen.length;
  const bottom = Platform.select({ ios: 49 + insets.bottom, android: 80 + insets.bottom, default: 72 }) + Spacing.sm;

  const remove = async () => {
    const what = describe(chosen);
    if (!(await confirmDestructive(`Delete ${what}?`, 'Everyone stops seeing them, and this can’t be undone.'))) return;
    setBusy(true);
    const err = await deleteItems(chosen);
    setBusy(false);
    if (err) return setError(err);
    onDone();
  };
  const saveCaption = async () => {
    setBusy(true);
    const err = await setCaptions(
      chosen.map((i) => i.id),
      caption,
    );
    setBusy(false);
    if (err) return setError(err);
    onDone();
  };

  return (
    <View pointerEvents="box-none" style={[styles.barWrap, { bottom }]}>
      <Glass radius={Radius.lg} blur style={[styles.bar, { borderColor: colors.border }]}>
        {captioning ? (
          <>
            <Text variant="footnote" color="textSecondary">
              Caption for {describe(chosen)} (leave empty to clear)
            </Text>
            <TextInput
              value={caption}
              onChangeText={setCaption}
              autoFocus
              placeholder="e.g. Spring Leadership, day one"
              placeholderTextColor={colors.textTertiary}
              style={[styles.input, { color: colors.text, backgroundColor: colors.fill }]}
            />
            <View style={styles.barRow}>
              <BarButton label="Back" onPress={() => setCaptioning(false)} disabled={busy} />
              <BarButton label="Save caption" strong onPress={saveCaption} disabled={busy} />
            </View>
          </>
        ) : (
          <View style={styles.barRow}>
            <BarButton label="Cancel" onPress={onCancel} disabled={busy} />
            <Text variant="subheadline" style={styles.count}>
              {n ? `${n} selected` : 'None selected'}
            </Text>
            <BarButton label="Caption" icon="edit" onPress={() => setCaptioning(true)} disabled={busy || !n} />
            <BarButton label="Delete" icon="trash" danger onPress={remove} disabled={busy || !n} />
          </View>
        )}
        {error ? (
          <Text variant="footnote" color="danger">
            {error}
          </Text>
        ) : null}
      </Glass>
    </View>
  );
}

/** Admins: rename the album being viewed (moves every photo and video in it). */
function RenameAlbum({ name, onRenamed }: { name: string; onRenamed: (to: string) => void }) {
  const { colors } = useTheme();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!editing) {
    return (
      <Button
        label={`Rename “${name}”`}
        icon="edit"
        variant="quiet"
        onPress={() => {
          setValue(name);
          setError(null);
          setEditing(true);
        }}
      />
    );
  }
  const save = async () => {
    const to = value.trim();
    if (!to) return setError('The album needs a name.');
    if (to === name) return setEditing(false);
    setBusy(true);
    const err = await renameAlbum(name, to);
    setBusy(false);
    if (err) return setError(err);
    setEditing(false);
    onRenamed(to);
  };
  return (
    <Card>
      <View style={styles.renameBox}>
        <Text variant="footnote" color="textSecondary">
          New name for this album
        </Text>
        <TextInput
          value={value}
          onChangeText={setValue}
          autoFocus
          autoCapitalize="words"
          returnKeyType="done"
          onSubmitEditing={save}
          style={[styles.input, { color: colors.text, backgroundColor: colors.fill }]}
        />
        {error ? (
          <Text variant="footnote" color="danger">
            {error}
          </Text>
        ) : null}
        <View style={styles.barRow}>
          <BarButton label="Cancel" onPress={() => setEditing(false)} disabled={busy} />
          <BarButton label="Save name" strong onPress={save} disabled={busy} />
        </View>
      </View>
    </Card>
  );
}

function BarButton({
  label,
  icon,
  onPress,
  disabled,
  danger,
  strong,
}: {
  label: string;
  icon?: 'edit' | 'trash';
  onPress: () => void;
  disabled?: boolean;
  danger?: boolean;
  strong?: boolean;
}) {
  const { colors } = useTheme();
  const tint = danger ? colors.danger : strong ? colors.onBrand : colors.text;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      style={[styles.barButton, strong && { backgroundColor: colors.brand }, disabled && styles.disabled]}>
      {icon ? <Icon name={icon} size={15} color={tint} /> : null}
      <Text variant="subheadline" style={{ color: tint, fontWeight: '600' }}>
        {label}
      </Text>
    </Pressable>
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
      <Text variant="subheadline" numberOfLines={1} style={{ color: on ? colors.onBrand : colors.text, fontWeight: on ? '600' : '400' }}>
        {label}
      </Text>
    </Pressable>
  );
}

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** "3 photos", "1 video", "2 photos and 1 video". */
/** Two posts' worth of placeholders while the feed loads. */
function FeedSkeleton() {
  return (
    <View style={styles.skeleton}>
      {[0, 1].map((i) => (
        <View key={i} style={styles.skeletonPost}>
          <Shimmer width={140} height={14} />
          <Shimmer height={240} radius={Radius.lg} />
          <Shimmer width="70%" height={14} />
        </View>
      ))}
    </View>
  );
}

function describe(list: CultureItem[]) {
  const p = list.filter((i) => i.kind === 'photo').length;
  const v = list.length - p;
  if (p && v) return `${count(p, 'photo')} and ${count(v, 'video')}`;
  return v ? count(v, 'video') : count(p, 'photo');
}

const styles = StyleSheet.create({
  skeleton: { gap: Spacing.xxl },
  skeletonPost: { gap: Spacing.sm },
  root: { flex: 1 },
  adminRow: { flexDirection: 'row', gap: Spacing.sm },
  grow: { flex: 1 },
  tip: { paddingHorizontal: Spacing.xs, marginTop: -Spacing.sm },
  empty: { alignItems: 'center', gap: Spacing.sm, paddingVertical: Spacing.lg },
  emptyIcon: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.xs },
  center: { textAlign: 'center' },
  // Lets the chips run edge to edge past the screen's side padding.
  chipRow: { marginHorizontal: -Spacing.lg },
  chips: { gap: Spacing.sm, paddingHorizontal: Spacing.lg },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: Radius.pill },
  barWrap: { position: 'absolute', left: Spacing.lg, right: Spacing.lg },
  bar: { borderRadius: Radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: Spacing.md, gap: Spacing.sm, overflow: 'hidden' },
  barRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  count: { flex: 1, textAlign: 'center', fontWeight: '600' },
  barButton: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 8, paddingHorizontal: 10, borderRadius: Radius.pill },
  disabled: { opacity: 0.4 },
  renameBox: { gap: Spacing.sm },
  input: { minHeight: 44, borderRadius: Radius.input, paddingHorizontal: Spacing.md, fontSize: 16 },
});
