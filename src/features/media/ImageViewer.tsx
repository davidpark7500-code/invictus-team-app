import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';

import { Text } from '@/components/ui/Text';
import { toDirectMediaUrl } from '@/features/media/dropbox';
import { useTheme } from '@/theme/ThemeProvider';
import { Spacing } from '@/theme/tokens';

type Props = { url: string; title: string };

/**
 * iPhone and Android: a picture resource (a schedule graphic, a flyer) fitted to the screen's
 * width so the whole thing shows first, with pinch to zoom. Opening the file directly started
 * at full size, zoomed into its top-left corner.
 */
export function ImageViewer({ url, title }: Props) {
  const { colors } = useTheme();
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <View style={styles.center}>
        <Text variant="body" color="textSecondary" style={styles.message}>
          {`Couldn't open "${title}". Check your connection and try again.`}
        </Text>
      </View>
    );
  }

  const src = toDirectMediaUrl(url).replace(/&/g, '&amp;').replace(/"/g, '&quot;');
  const alt = title.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  const html = `<!DOCTYPE html><html><head>
<meta name="viewport" content="width=device-width, initial-scale=1, minimum-scale=1, maximum-scale=8">
<style>html,body{margin:0;padding:0;background:${colors.background};}
img{display:block;width:100%;height:auto;margin:12px 0;}</style></head>
<body><img src="${src}" alt="${alt}"></body></html>`;

  return (
    <WebView
      source={{ html }}
      style={[styles.web, { backgroundColor: colors.background }]}
      // Keeps the picture clear of the title bar and the tab bar.
      contentInsetAdjustmentBehavior="automatic"
      originWhitelist={['*']}
      scalesPageToFit
      onError={() => setFailed(true)}
      accessibilityLabel={title}
    />
  );
}

const styles = StyleSheet.create({
  web: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.xl },
  message: { textAlign: 'center' },
});
