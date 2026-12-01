import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useVideoPlayer, VideoView } from 'expo-video';
import * as Haptics from 'expo-haptics';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { Burst } from '@/components/motion/Burst';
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
  /** Full screen, for zooming into a photo; `from` is where the photo sits on screen, to zoom out of. */
  onOpen: (index: number, from?: Rect) => void;
  /** The signed-in person, to show their own hearts. */
  meId: string;
  /** Gives or takes back a heart; returns an error message or null. */
  onHeart: (item: CultureItem, on: boolean) => Promise<string | null>;
  /** Admins. */
  onEdit?: (item: CultureItem) => void;
  onDelete?: (item: CultureItem) => void;
  selecting?: boolean;
  selected?: Set<string>;
  onToggle?: (item: CultureItem) => void;
  onLongPress?: (item: CultureItem) => void;
};

/** One post at a time, stacked: scroll through like a social feed. */
export type Rect = { x: number; y: number; width: number; height: number };

export function CultureFeed({
  items,
  playingId,
  onPlay,
  onOpen,
  meId,
  onHeart,
  onEdit,
  onDelete,
  selecting = false,
  selected,
  onToggle,
  onLongPress,
}: Props) {
  return (
    <View style={styles.feed}>
      {items.map((item, i) => (
        <Post
          key={item.id}
          item={item}
          playing={playingId === item.id}
          selecting={selecting}
          ticked={selected?.has(item.id) ?? false}
          meId={meId}
          onHeart={(on) => onHeart(item, on)}
          onPress={(from) => {
            if (selecting) return onToggle?.(item);
            if (item.kind === 'video') return onPlay(item);
            onOpen(i, from);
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

/** Two taps closer together than this are a double-tap. */
const DOUBLE_TAP_MS = 280;

function Post({
  item,
  playing,
  selecting,
  ticked,
  meId,
  onHeart,
  onPress,
  onLongPress,
  onEdit,
  onDelete,
}: {
  item: CultureItem;
  playing: boolean;
  selecting: boolean;
  ticked: boolean;
  meId: string;
  onHeart: (on: boolean) => Promise<string | null>;
  onPress: (from?: Rect) => void;
  onLongPress?: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
}) {
  const { colors } = useTheme();
  const aspectRatio = aspectOf(item);
  const still = item.kind === 'photo' ? item.url : item.thumb_url;
  const media = useRef<ComponentRef<typeof View>>(null);

  // Hearts: your tap shows at once; fresh numbers from the server replace it.
  const hearts = item.hearts ?? [];
  const serverOn = hearts.includes(meId);
  const [local, setLocal] = useState<{ base: CultureItem; on: boolean } | null>(null);
  const on = local?.base === item ? local.on : serverOn;
  const count = hearts.length + (on === serverOn ? 0 : on ? 1 : -1);
  const [pop, setPop] = useState(0);

  const heart = async (next: boolean) => {
    if (next) {
      setPop((p) => p + 1);
      if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    if (next === on) return; // A double-tap on a post you already love just plays the heart.
    setLocal({ base: item, on: next });
    const failed = await onHeart(next);
    if (failed) setLocal({ base: item, on: !next });
  };

  // One tap opens (or plays); two quick taps give a heart, like Instagram.
  const lastTap = useRef(0);
  const waiting = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => clearTimeout(waiting.current ?? undefined), []);
  const tap = () => {
    if (selecting) return onPress();
    const now = Date.now();
    if (now - lastTap.current < DOUBLE_TAP_MS) {
      clearTimeout(waiting.current ?? undefined);
      waiting.current = null;
      lastTap.current = 0;
      heart(true);
      return;
    }
    lastTap.current = now;
    waiting.current = setTimeout(() => {
      waiting.current = null;
      if (item.kind === 'photo' && media.current) {
        media.current.measureInWindow((x, y, width, height) => onPress({ x, y, width, height }));
      } else onPress();
    }, DOUBLE_TAP_MS);
  };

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
        <View ref={media} collapsable={false}>
          <Pressable
            onPress={tap}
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
            <HeartPop trigger={pop} />
          </Pressable>
        </View>
      )}

      {selecting ? null : (
        <View style={styles.reactRow}>
          <Pressable
            onPress={() => heart(!on)}
            haptic={false}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={on ? 'Remove your heart' : 'Give this a heart'}
            style={styles.heartButton}>
            <Icon
              key={on ? `on-${pop}` : 'off'}
              name={on ? 'heartFill' : 'heart'}
              size={22}
              color={on ? HEART : colors.text}
              animationSpec={on && pop ? { effect: { type: 'bounce' } } : undefined}
            />
            {count > 0 ? (
              <Text variant="subheadline" style={styles.heartCount}>
                {count}
              </Text>
            ) : null}
          </Pressable>
        </View>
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

const HEART = '#FF3B5C';

/** A big heart that springs up in the middle of the photo, with a few small ones floating off. */
function HeartPop({ trigger }: { trigger: number }) {
  const reduce = useReducedMotion();
  const [size, setSize] = useState({ w: 0, h: 0 });
  const t = useSharedValue(0);
  useEffect(() => {
    if (!trigger) return;
    t.set(
      withSequence(withTiming(0, { duration: 0 }), withSpring(1, { damping: 9, stiffness: 260 }), withDelay(450, withTiming(2, { duration: 260 }))),
    );
  }, [trigger, t]);
  const style = useAnimatedStyle(() => ({
    opacity: t.value <= 1 ? Math.min(1, t.value * 2) : 2 - t.value,
    transform: [{ scale: t.value <= 1 ? 0.4 + t.value * 0.8 : 1.2 + (t.value - 1) * 0.3 }],
  }));
  return (
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
      onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {trigger ? (
        <Animated.View style={[styles.bigHeart, style]}>
          <Icon name="heartFill" size={92} color="#FFFFFF" style={styles.heartShadow} />
        </Animated.View>
      ) : null}
      {reduce ? null : <Burst trigger={trigger} x={size.w / 2} y={size.h / 2} kind="hearts" />}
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
  reactRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.xs, marginTop: -2 },
  heartButton: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 2 },
  heartCount: { fontWeight: '700', fontVariant: ['tabular-nums'] },
  bigHeart: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  heartShadow: { filter: 'drop-shadow(0 4px 14px rgba(0,0,0,0.45))' } as object,
  adminRow: { flexDirection: 'row', gap: Spacing.lg, paddingHorizontal: Spacing.xs },
  small: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 4 },
});
