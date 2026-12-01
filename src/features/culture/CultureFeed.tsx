import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';

import { Icon } from '@/components/ui/Icon';
import { Pressable } from '@/components/ui/Pressable';
import { Text } from '@/components/ui/Text';
import { toDirectMediaUrl } from '@/features/media/dropbox';
import { useTheme } from '@/theme/ThemeProvider';
import { Radius, Spacing } from '@/theme/tokens';

import type { CultureItem } from './culture';

type Props = {
  items: CultureItem[];
  /** The one video playing in the feed (only one at a time). */
  playingId: string | null;
  onPlay: (item: CultureItem | null) => void;
  /** Full screen, for zooming into a photo. */
  onOpen: (index: number) => void;
  /** Admins. */
  onEdit?: (item: CultureItem) => void;
  onDelete?: (item: CultureItem) => void;
  selecting?: boolean;
  selected?: Set<string>;
  onToggle?: (item: CultureItem) => void;
  onLongPress?: (item: CultureItem) => void;
};

/** One post at a time, stacked: scroll through like a social feed. */
export function CultureFeed({ items, playingId, onPlay, onOpen, onEdit, onDelete, selecting = false, selected, onToggle, onLongPress }: Props) {
  return (
    <View style={styles.feed}>
      {items.map((item, i) => (
        <Post
          key={item.id}
          item={item}
          playing={playingId === item.id}
          selecting={selecting}
          ticked={selected?.has(item.id) ?? false}
          onPress={() => {
            if (selecting) return onToggle?.(item);
            if (item.kind === 'video') return onPlay(item);
            onOpen(i);
          }}
          onLongPress={onLongPress ? () => onLongPress(item) : undefined}
          onEdit={onEdit && !selecting ? () => onEdit(item) : undefined}
          onDelete={onDelete && !selecting ? () => onDelete(item) : undefined}
        />
      ))}
    </View>
  );
}

/** Natural shape, so nobody is cropped; very tall or very wide ones are held to sensible limits. */
function aspectOf(item: CultureItem) {
  const fallback = item.kind === 'video' ? 16 / 9 : 4 / 3;
  const ratio = item.width && item.height ? item.width / item.height : fallback;
  return Math.min(2, Math.max(9 / 16, ratio));
}

function Post({
  item,
  playing,
  selecting,
  ticked,
  onPress,
  onLongPress,
  onEdit,
  onDelete,
}: {
  item: CultureItem;
  playing: boolean;
  selecting: boolean;
  ticked: boolean;
  onPress: () => void;
  onLongPress?: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
}) {
  const { colors } = useTheme();
  const aspectRatio = aspectOf(item);
  const still = item.kind === 'photo' ? item.url : item.thumb_url;

  return (
    <View style={styles.post}>
      <View style={styles.head}>
        <Text variant="subheadline" style={styles.album} numberOfLines={1}>
          {item.album}
        </Text>
        {item.taken_on ? (
          <Text variant="footnote" color="textTertiary">
            {formatDay(item.taken_on)}
          </Text>
        ) : null}
        {!item.published ? (
          <View style={[styles.hiddenPill, { backgroundColor: colors.fillStrong }]}>
            <Text variant="caption" color="textSecondary">
              Hidden
            </Text>
          </View>
        ) : null}
      </View>

      {playing && !selecting ? (
        <View style={[styles.media, { aspectRatio }]}>
          <FeedVideo item={item} />
        </View>
      ) : (
        <Pressable
          onPress={onPress}
          onLongPress={onLongPress}
          delayLongPress={350}
          scaleTo={0.985}
          haptic={selecting}
          accessibilityRole={selecting ? 'checkbox' : 'imagebutton'}
          accessibilityState={selecting ? { checked: ticked } : undefined}
          accessibilityLabel={`${item.kind === 'video' ? 'Play video' : 'Photo'}${item.caption ? `: ${item.caption}` : ''}`}
          style={[styles.media, { aspectRatio }, ticked && { borderColor: colors.brand, borderWidth: 3 }]}>
          {still ? (
            <Image source={{ uri: still }} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} recyclingKey={item.id} />
          ) : (
            <LinearGradient colors={['#2A2A33', '#15151A']} style={StyleSheet.absoluteFill} />
          )}
          {item.kind === 'video' ? (
            <View style={styles.playWrap} pointerEvents="none">
              <View style={[styles.play, { backgroundColor: colors.brand }]}>
                <Icon name="play" size={26} color={colors.onBrand} />
              </View>
            </View>
          ) : null}
          {selecting ? (
            <View style={[styles.check, ticked ? { backgroundColor: colors.brand, borderColor: colors.brand } : styles.checkOff]}>
              {ticked ? <Icon name="check" size={15} color={colors.onBrand} weight="bold" /> : null}
            </View>
          ) : null}
        </Pressable>
      )}

      {item.caption ? (
        <Text variant="body" style={styles.caption}>
          {item.caption}
        </Text>
      ) : null}

      {onEdit || onDelete ? (
        <View style={styles.adminRow}>
          {onEdit ? <SmallButton icon="edit" label={item.caption ? 'Edit caption' : 'Add caption'} onPress={onEdit} /> : null}
          {onDelete ? <SmallButton icon="trash" label="Delete" danger onPress={onDelete} /> : null}
        </View>
      ) : null}
    </View>
  );
}

/** Starts playing as soon as it appears; the screen unmounts it when you leave or tap another video. */
function FeedVideo({ item }: { item: CultureItem }) {
  const player = useVideoPlayer(
    { uri: toDirectMediaUrl(item.url), metadata: { title: item.caption || item.album, artist: 'Invictus Team' } },
    (p) => {
      p.loop = false;
    },
  );
  // Start once the view is on screen: on the web the player only has a video element after
  // VideoView mounts (its effects run before this one), so playing any earlier does nothing.
  useEffect(() => {
    player.play();
  }, [player]);
  return (
    <VideoView
      player={player}
      style={StyleSheet.absoluteFill}
      nativeControls
      contentFit="contain"
      allowsPictureInPicture
      accessibilityLabel={`Video: ${item.caption || item.album}`}
    />
  );
}

function SmallButton({ icon, label, onPress, danger }: { icon: 'edit' | 'trash'; label: string; onPress: () => void; danger?: boolean }) {
  const { colors } = useTheme();
  const color = danger ? colors.danger : colors.textSecondary;
  return (
    <Pressable onPress={onPress} haptic={false} hitSlop={6} accessibilityRole="button" accessibilityLabel={label} style={styles.small}>
      <Icon name={icon} size={14} color={color} />
      <Text variant="footnote" style={{ color, fontWeight: '600' }}>
        {label}
      </Text>
    </Pressable>
  );
}

function formatDay(ymd: string) {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
}

const styles = StyleSheet.create({
  feed: { gap: Spacing.xxl },
  post: { gap: Spacing.sm },
  head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingHorizontal: Spacing.xs },
  album: { fontWeight: '700', flexShrink: 1 },
  hiddenPill: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: Radius.pill },
  media: { width: '100%', borderRadius: Radius.lg, overflow: 'hidden', backgroundColor: '#000' },
  playWrap: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  play: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    paddingLeft: 4,
    boxShadow: '0 6px 18px rgba(0,0,0,0.45)',
  },
  check: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOff: { borderColor: '#FFFFFF', backgroundColor: 'rgba(0,0,0,0.3)' },
  caption: { paddingHorizontal: Spacing.xs, lineHeight: 22 },
  adminRow: { flexDirection: 'row', gap: Spacing.lg, paddingHorizontal: Spacing.xs },
  small: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 4 },
});
