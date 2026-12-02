import { Stack } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { stackScreenOptions } from '@/lib/stackOptions';
import { useTheme } from '@/theme/ThemeProvider';

export default function HomeStack() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Stack screenOptions={stackScreenOptions(colors, insets.top)}>
      <Stack.Screen
        name="index"
        // No "Home" title bar: the screen draws its own top row, lined up with the other tabs.
        options={{ title: 'Home', headerShown: false }}
      />
      <Stack.Screen name="culture/index" options={{ title: 'Invictus Culture' }} />
      <Stack.Screen name="culture/add" options={{ title: 'Add to Culture', headerLargeTitle: false }} />
      <Stack.Screen name="culture/submit" options={{ title: 'Share your photos', headerLargeTitle: false }} />
      <Stack.Screen name="culture/edit/[id]" options={{ title: 'Edit caption', headerLargeTitle: false }} />
    </Stack>
  );
}
