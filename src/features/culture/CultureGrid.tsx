import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Icon } from '@/components/ui/Icon';
import { Pressable } from '@/components/ui/Pressable';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme/ThemeProvider';
import { Radius } from '@/theme/tokens';

import type { CultureItem } from './culture';

const COLUMNS = 3;
const GAP = 4;

type Props = {
  items: CultureItem[];
  onOpen: (index: number) => void;
  /** Admins: ticking tiles to delete or caption several at once. */
  selecting?: boolean;
  selected?: Set<string>;
  onToggle?: (item: CultureItem) => void;
  /** Admins: press and hold a tile to start selecting with it. */
  onLongPress?: (item: CultureItem) => void;
};

/** Square tiles, three across. Videos carry a play badge; hidden ones (only admins see those) a Hidden label. */
export function CultureGrid({ items, onOpen, selecting = false, selected, onToggle, onLongPress }: Props) {
  const [width, setWidth] = useState(0);
  const size = width ? Math.floor((width - GAP * (COLUMNS - 1)) / COLUMNS) : 0;
  return (
    <View style={styles.grid} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {size
        ? items.map((item, i) => (
            <Tile
              key={item.id}
              item={item}
              size={size}
              selecting={selecting}
              ticked={selected?.has(item.id) ?? false}
              onPress={() => (selecting ? onToggle?.(item) : onOpen(i))}
              onLongPress={onLongPress ? () => onLongPress(item) : undefined}
            />
          ))
        : null}
    </View>
  );
}

function Tile({
  item,
  size,
  selecting,
  ticked,
  onPress,
  onLongPress,
}: {
  item: CultureItem;
  size: number;
  selecting: boolean;
  ticked: boolean;
  onPress: () => void;
  onLongPress?: () => void;
}) {
  const { colors } = useTheme();
  const still = item.kind === 'photo' ? item.url : item.thumb_url;
  const kind = item.kind === 'video' ? 'Video' : 'Photo';
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={350}
      scaleTo={0.96}
      accessibilityRole={selecting ? 'checkbox' : 'imagebutton'}
      accessibilityState={selecting ? { checked: ticked } : undefined}
      accessibilityLabel={`${kind}${item.caption ? `: ${item.caption}` : ''}${item.published ? '' : ' (hidden)'}`}
      style={[styles.tile, { width: size, height: size, backgroundColor: colors.fill }]}>
      {still ? (
        <Image source={{ uri: still }} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} recyclingKey={item.id} />
      ) : (
        <LinearGradient colors={['#2A2A33', '#15151A']} style={StyleSheet.absoluteFill} />
      )}
      {item.kind === 'video' ? (
        <View style={styles.badge}>
          <Icon name="play" size={12} color="#FFFFFF" />
        </View>
      ) : null}
      {!item.published ? (
        <View style={styles.hidden}>
          <Text variant="caption" style={styles.hiddenLabel}>
            Hidden
          </Text>
        </View>
      ) : null}
      {selecting ? (
        <>
          {ticked ? <View style={[StyleSheet.absoluteFill, styles.tickedWash, { borderColor: colors.brand }]} /> : null}
          <View style={[styles.check, ticked ? { backgroundColor: colors.brand, borderColor: colors.brand } : styles.checkOff]}>
            {ticked ? <Icon name="check" size={13} color={colors.onBrand} weight="bold" /> : null}
          </View>
        </>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP },
  tile: { borderRadius: Radius.xs, overflow: 'hidden' },
  badge: {
    position: 'absolute',
    right: 6,
    bottom: 6,
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingLeft: 2,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  hidden: {
    position: 'absolute',
    left: 6,
    bottom: 6,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: 'rgba(0,0,0,0.65)',
  },
  hiddenLabel: { color: '#FFFFFF', fontWeight: '600' },
  tickedWash: { backgroundColor: 'rgba(0,0,0,0.25)', borderWidth: 3, borderRadius: Radius.xs },
  check: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOff: { borderColor: '#FFFFFF', backgroundColor: 'rgba(0,0,0,0.3)' },
});
