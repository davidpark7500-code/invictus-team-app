import { Image } from 'expo-image';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useRef, useState } from 'react';
import {
  FlatList,
  Modal,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, type IconName } from '@/components/ui/Icon';
import { Text } from '@/components/ui/Text';
import { confirmDelete } from '@/features/admin/form';
import { toDirectMediaUrl } from '@/features/media/dropbox';
import { Spacing } from '@/theme/tokens';

import { type CultureItem, deleteItem } from './culture';

type Props = {
  list: CultureItem[];
  startIndex: number;
  visible: boolean;
  onClose: () => void;
  /** Admins only. */
  onEdit?: (item: CultureItem) => void;
  onDeleted: () => void;
};

/** Full screen, on black: swipe through an album; videos play in place. Pinch to zoom photos on iPhone. */
export function CultureViewer({ visible, onClose, ...rest }: Props) {
  return (
    <Modal visible={visible} animationType="fade" presentationStyle="fullScreen" onRequestClose={onClose} statusBarTranslucent>
      {/* Mounted fresh each time it opens, so it starts on the tapped photo. */}
      {visible && rest.list.length ? <Body onClose={onClose} {...rest} /> : <View style={styles.screen} />}
    </Modal>
  );
}

function Body({ list, startIndex, onClose, onEdit, onDeleted }: Omit<Props, 'visible'>) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [index, setIndex] = useState(startIndex);
  const [chrome, setChrome] = useState(true);
  const ref = useRef<FlatList<CultureItem>>(null);

  const item = list[index];
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = Math.round(e.nativeEvent.contentOffset.x / width);
    if (next !== index && next >= 0 && next < list.length) setIndex(next);
  };
  const go = (to: number) => {
    const clamped = Math.max(0, Math.min(list.length - 1, to));
    ref.current?.scrollToOffset({ offset: clamped * width, animated: true });
    setIndex(clamped);
  };
  const remove = async () => {
    if (!item || !(await confirmDelete(item.caption || (item.kind === 'video' ? 'this video' : 'this photo')))) return;
    const error = await deleteItem(item);
    if (error) alert(error);
    else onDeleted();
  };

  return (
    <View style={styles.screen}>
      <FlatList
        ref={ref}
        data={list}
        keyExtractor={(i) => i.id}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        initialScrollIndex={startIndex}
        getItemLayout={(_, i) => ({
          length: width,
          offset: width * i,
          index: i,
        })}
        onScroll={onScroll}
        scrollEventThrottle={16}
        windowSize={3}
        renderItem={({ item: it, index: i }) => (
          <View style={{ width, height }}>
            {it.kind === 'photo' ? (
              <Photo item={it} width={width} height={height} onTap={() => setChrome((c) => !c)} />
            ) : i === index ? (
              <Video item={it} />
            ) : (
              <Still item={it} />
            )}
          </View>
        )}
      />

      {chrome ? (
        <>
          <View style={[styles.top, { paddingTop: insets.top + Spacing.sm }]}>
            <Round icon="close" label="Close" onPress={onClose} />
            <Text variant="subheadline" style={styles.counter}>
              {list.length > 1 ? `${index + 1} of ${list.length}` : ''}
            </Text>
            {/* Keeps the counter centred. */}
            <View style={styles.spacer} />
          </View>
          {item ? (
            <View style={[styles.bottom, { paddingBottom: insets.bottom + Spacing.lg }]} pointerEvents="box-none">
              {item.caption ? (
                <Text variant="body" style={styles.caption}>
                  {item.caption}
                </Text>
              ) : onEdit ? (
                <Text variant="body" style={styles.noCaption}>
                  No caption yet
                </Text>
              ) : null}
              <Text variant="footnote" style={styles.album}>
                {item.album}
                {item.taken_on ? ` · ${formatDay(item.taken_on)}` : ''}
                {item.published ? '' : ' · Hidden from the team'}
              </Text>
              {onEdit ? (
                <View style={styles.adminRow}>
                  <Pill icon="edit" label={item.caption ? 'Edit caption' : 'Add caption'} onPress={() => onEdit(item)} />
                  <Pill icon="trash" label="Delete" danger onPress={remove} />
                </View>
              ) : null}
            </View>
          ) : null}
          {Platform.OS === 'web' && list.length > 1 ? (
            <>
              {index > 0 ? <Arrow side="left" onPress={() => go(index - 1)} /> : null}
              {index < list.length - 1 ? <Arrow side="right" onPress={() => go(index + 1)} /> : null}
            </>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

function Photo({ item, width, height, onTap }: { item: CultureItem; width: number; height: number; onTap: () => void }) {
  const image = (
    <Image source={{ uri: item.url }} style={{ width, height }} contentFit="contain" transition={150} accessibilityLabel={item.caption || 'Photo'} />
  );
  // iPhone's scroll view zooms natively; elsewhere the photo just fits the screen.
  if (Platform.OS === 'ios') {
    return (
      <ScrollView
        maximumZoomScale={4}
        minimumZoomScale={1}
        centerContent
        showsHorizontalScrollIndicator={false}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ width, height }}>
        <Pressable onPress={onTap}>{image}</Pressable>
      </ScrollView>
    );
  }
  return <Pressable onPress={onTap}>{image}</Pressable>;
}

function Still({ item }: { item: CultureItem }) {
  return item.thumb_url ? <Image source={{ uri: item.thumb_url }} style={StyleSheet.absoluteFill} contentFit="contain" /> : null;
}

/** Only the video on screen has a player, so swiping away stops it. */
function Video({ item }: { item: CultureItem }) {
  const player = useVideoPlayer(
    {
      uri: toDirectMediaUrl(item.url),
      metadata: { title: item.caption || item.album, artist: 'Invictus Team' },
    },
    (p) => {
      p.loop = false;
      p.play();
    },
  );
  return (
    <View style={styles.video}>
      <VideoView player={player} style={StyleSheet.absoluteFill} nativeControls contentFit="contain" allowsPictureInPicture />
    </View>
  );
}

function Round({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={8} style={styles.round}>
      <Icon name={icon} size={18} color="#FFFFFF" />
    </Pressable>
  );
}

function Pill({ icon, label, onPress, danger }: { icon: IconName; label: string; onPress: () => void; danger?: boolean }) {
  const color = danger ? '#FF6B6B' : '#FFFFFF';
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={6} style={styles.pill}>
      <Icon name={icon} size={15} color={color} />
      <Text variant="subheadline" style={{ color, fontWeight: '600' }}>
        {label}
      </Text>
    </Pressable>
  );
}

function Arrow({ side, onPress }: { side: 'left' | 'right'; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={side === 'left' ? 'Previous' : 'Next'}
      style={[styles.round, styles.arrow, side === 'left' ? { left: Spacing.lg } : { right: Spacing.lg }]}>
      <Icon name={side === 'left' ? 'chevronLeft' : 'chevron'} size={18} color="#FFFFFF" />
    </Pressable>
  );
}

function formatDay(ymd: string) {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000' },
  top: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
  },
  counter: { color: 'rgba(255,255,255,0.85)', fontWeight: '600' },
  spacer: { width: 40 },
  adminRow: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.sm },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  noCaption: { color: 'rgba(255,255,255,0.55)', fontStyle: 'italic' },
  round: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    // Dark with a light edge, so it reads on bright photos and on the black around them.
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.35)',
  },
  arrow: { position: 'absolute', top: '50%', marginTop: -20 },
  bottom: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.xl,
    gap: 4,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  caption: { color: '#FFFFFF' },
  album: { color: 'rgba(255,255,255,0.7)' },
  video: { flex: 1, marginVertical: 100 },
});
