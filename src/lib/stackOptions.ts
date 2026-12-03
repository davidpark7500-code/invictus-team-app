import type { Stack } from 'expo-router';
import type { ComponentProps } from 'react';
import { Platform } from 'react-native';

import { hasNativeGlass } from '@/components/glass/Glass';
import type { Colors } from '@/theme/tokens';

type StackScreenOptions = NonNullable<ComponentProps<typeof Stack>['screenOptions']>;

/**
 * Shared native-stack header: large title, content scrolls underneath.
 * iOS 26 draws its own scroll-edge glass; older iOS gets a material blur.
 */
export function stackScreenOptions(
  colors: Colors,
  /** Safe-area top. The web header doesn't add it by itself, so its back button hid behind the clock. */
  topInset = 0,
): Exclude<StackScreenOptions, (...args: never[]) => unknown> {
  if (Platform.OS === 'web') {
    return {
      // Passed straight through to the web header.
      ...({ headerStatusBarHeight: topInset } as object),
      headerShown: true,
      headerShadowVisible: false,
      headerTintColor: colors.accent,
      headerTitleStyle: { color: colors.text },
      headerStyle: { backgroundColor: 'transparent' },
      contentStyle: { backgroundColor: 'transparent' },
    };
  }
  return {
    headerLargeTitle: true,
    headerTransparent: true,
    headerBlurEffect: hasNativeGlass ? undefined : 'systemChromeMaterial',
    headerShadowVisible: false,
    headerLargeTitleShadowVisible: false,
    headerTintColor: colors.accent,
    headerTitleStyle: { color: colors.text },
    headerLargeTitleStyle: { color: colors.text },
    headerStyle: { backgroundColor: 'transparent' },
    contentStyle: { backgroundColor: 'transparent' },
    // Android fades a new page in over the old one, so with see-through pages both showed at
    // once for half a second (text on text). There, each page gets the app's solid background
    // (the same colour that was behind it) and slides in from the right.
    ...(Platform.OS === 'android' && {
      animation: 'slide_from_right' as const,
      contentStyle: { backgroundColor: colors.background },
    }),
  };
}
