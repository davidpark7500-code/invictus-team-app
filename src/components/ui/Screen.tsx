import { HeaderHeightContext } from 'expo-router/react-navigation';
import { use } from 'react';
import { Platform, type ScrollViewProps, StyleSheet, View } from 'react-native';
import Animated, { type SharedValue, useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Grain } from '@/components/motion/Grain';
import { StatusBarFade } from '@/components/ui/StatusBarFade';
import { useTabRootScroll } from '@/components/ui/TabHeader';
import { useScreenGlowStyle } from '@/features/leaderboard/GlowBackground';
import { MaxContentWidth, Spacing } from '@/theme/tokens';

type Props = ScrollViewProps & {
  /** Extra bottom room for the docked mini player. */
  playerInset?: boolean;
  /**
   * First screen of a tab, with no stack header above it. Pads the top exactly
   * like Leaderboard, so the logo row lands in the same spot on every tab.
   */
  tabRoot?: boolean;
  /**
   * Set to how far the screen has scrolled from where it rests, on the UI thread, for
   * scroll-linked effects. Sending each scroll event through JavaScript instead made Home
   * scroll at about 40 frames a second on iPhone.
   */
  scrollY?: SharedValue<number>;
};

/**
 * Scrollable screen body. On iOS the native large-title header and the
 * tab bar manage insets, so content scrolls under glass automatically.
 */
export function Screen({ children, contentContainerStyle, playerInset = true, tabRoot = false, scrollY, onScroll, ...rest }: Props) {
  const insets = useSafeAreaInsets();
  const tabTop = useTabRootScroll();
  const glow = useScreenGlowStyle();
  const bottom = (Platform.OS === 'ios' ? 0 : insets.bottom + 80) + (playerInset ? 72 : 0);
  // Android has no automatic inset: start below the see-through header (its height includes the
  // status bar), or below the status bar when a screen has no header. A screen's own paddingTop
  // is added on top, so a profile photo no longer sits under the clock and the back arrow.
  const headerHeight = use(HeaderHeightContext) ?? 0;
  const ownTop = StyleSheet.flatten(contentContainerStyle)?.paddingTop;
  const androidTop = Math.max(headerHeight, insets.top) + (typeof ownTop === 'number' ? ownTop : Spacing.lg);
  // How far the list has moved from where it rests, for the status bar cover (and the caller).
  const moved = useSharedValue(0);
  const trackScroll = useAnimatedScrollHandler((e) => {
    const y = e.contentOffset.y + (e.contentInset?.top ?? 0);
    moved.set(y);
    if (scrollY) scrollY.set(y);
  });
  // Screens that page in more rows on scroll keep their JavaScript handler.
  const jsScroll: ScrollViewProps['onScroll'] = onScroll
    ? (e) => {
        moved.set(e.nativeEvent.contentOffset.y + (e.nativeEvent.contentInset?.top ?? 0));
        onScroll(e);
      }
    : undefined;

  return (
    // The ScrollView must be the screen's first view, or iOS won't shrink the tab bar on
    // scroll; the glow is its background (see useScreenGlowStyle).
    <View style={styles.screen}>
      <Animated.ScrollView
        contentInsetAdjustmentBehavior={tabRoot ? tabTop.contentInsetAdjustmentBehavior : 'automatic'}
        keyboardDismissMode="on-drag"
        style={[styles.scroll, glow]}
        contentContainerStyle={[
          styles.content,
          tabRoot
            ? { paddingTop: tabTop.paddingTop }
            : [
                Platform.OS === 'web' && { paddingTop: Spacing.xl },
              ],
          { paddingBottom: bottom + Spacing.xl },
          contentContainerStyle,
          !tabRoot && Platform.OS === 'android' && { paddingTop: androidTop },
        ]}
        {...rest}
        onScroll={jsScroll ?? trackScroll}
        scrollEventThrottle={16}>
        {Platform.OS === 'web' ? null : <Grain style={styles.grain} />}
        <View style={styles.column}>{children}</View>
      </Animated.ScrollView>
      {Platform.OS === 'web' ? null : <StatusBarFade scrollY={moved} />}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroll: { flex: 1 },
  content: { alignItems: 'center', paddingHorizontal: Spacing.lg },
  column: { width: '100%', maxWidth: MaxContentWidth, gap: Spacing.lg },
  // Past both ends, so pulling the list beyond its edges doesn't show a grain-free strip.
  grain: { top: -1000, bottom: -1000 },
});
