import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Icon } from '@/components/ui/Icon';
import { Pressable } from '@/components/ui/Pressable';
import { useTheme } from '@/theme/ThemeProvider';
import { Radius } from '@/theme/tokens';

import type { CultureItem } from './culture';

const COLUMNS = 3;
const GAP = 4;

/** Square tiles, three across. Videos carry a play badge. */
export function CultureGrid({ items, onOpen }: { items: CultureItem[]; onOpen: (index: number) => void }) {
  const [width, setWidth] = useState(0);
  const size = width ? Math.floor((width - GAP * (COLUMNS - 1)) / COLUMNS) : 0;
  return (
    <View style={styles.grid} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {size ? items.map((item, i) => <Tile key={item.id} item={item} size={size} onPress={() => onOpen(i)} />) : null}
    </View>
  );
}

function Tile({ item, size, onPress }: { item: CultureItem; size: number; onPress: () => void }) {
  const { colors } = useTheme();
  const still = item.kind === 'photo' ? item.url : item.thumb_url;
  return (
    <Pressable
      onPress={onPress}
      scaleTo={0.96}
      accessibilityRole="imagebutton"
      accessibilityLabel={`${item.kind === 'video' ? 'Video' : 'Photo'}${item.caption ? `: ${item.caption}` : ''}`}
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
});
