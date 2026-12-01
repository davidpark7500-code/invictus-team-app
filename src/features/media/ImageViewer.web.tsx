import { Image } from 'expo-image';
import { Pressable, StyleSheet } from 'react-native';

import { openDocument } from '@/features/media/openDocument';
import { toDirectMediaUrl } from '@/features/media/dropbox';

type Props = { url: string; title: string };

/** Web: the whole picture fitted to the screen; click it to open full size in a new tab and zoom there. */
export function ImageViewer({ url, title }: Props) {
  const src = toDirectMediaUrl(url);
  return (
    <Pressable style={styles.fill} onPress={() => openDocument(src)} accessibilityRole="imagebutton" accessibilityLabel={`${title}: open full size`}>
      <Image source={{ uri: src }} style={styles.fill} contentFit="contain" contentPosition="top" transition={150} />
    </Pressable>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
