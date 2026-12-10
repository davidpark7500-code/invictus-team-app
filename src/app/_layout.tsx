import '@/global.css';

import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { StatusBarFade } from '@/components/ui/StatusBarFade';
import { GlowBackground } from '@/features/leaderboard/GlowBackground';
import { FloatingMiniPlayer } from '@/features/audio/MiniPlayer';
import { PlayerProvider } from '@/features/audio/PlayerProvider';
import { ContentProvider } from '@/data/content';
import { useNotificationTaps } from '@/features/account/useNotificationTaps';
import { useEngagementPrompts } from '@/features/account/useEngagementPrompts';
import { usePhotoPrompt } from '@/features/account/usePhotoPrompt';
import { AuthProvider, useAuth } from '@/lib/AuthProvider';
import { useAppUpdates } from '@/lib/useAppUpdates';
import { ThemeProvider, useTheme } from '@/theme/ThemeProvider';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <ContentProvider>
          <PlayerProvider>
            <RootNavigator />
          </PlayerProvider>
        </ContentProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}

function RootNavigator() {
  const { session, loading, demoMode } = useAuth();
  const { scheme, colors } = useTheme();
  const signedIn = demoMode || !!session;
  useNotificationTaps(signedIn && !loading);
  usePhotoPrompt(signedIn && !loading);
  useEngagementPrompts(signedIn && !loading);
  useAppUpdates();

  useEffect(() => {
    if (!loading) SplashScreen.hideAsync();
  }, [loading]);

  if (loading) return null;

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      {/* Colour glow behind every screen, so the glass has something to refract. */}
      <GlowBackground />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: 'transparent' } }}>
        <Stack.Protected guard={signedIn}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen
            name="account"
            // The standard iPhone sheet (swipe down to close). The half-height custom
            // sheet could fail to appear from inside the native tab bar.
            options={{
              presentation: 'modal',
              contentStyle: { backgroundColor: colors.backgroundElevated },
            }}
          />
          <Stack.Screen name="feedback" options={{ presentation: 'modal', contentStyle: { backgroundColor: colors.backgroundElevated } }} />
          <Stack.Screen name="review" options={{ presentation: 'modal', contentStyle: { backgroundColor: colors.backgroundElevated } }} />
          <Stack.Screen name="users" options={{ presentation: 'modal', contentStyle: { backgroundColor: colors.backgroundElevated } }} />
          <Stack.Screen name="sales-totals" options={{ presentation: 'modal', contentStyle: { backgroundColor: colors.backgroundElevated } }} />
          <Stack.Screen name="add-photo" options={{ presentation: 'modal', contentStyle: { backgroundColor: colors.backgroundElevated } }} />
          <Stack.Screen name="enable-alerts" options={{ presentation: 'modal', contentStyle: { backgroundColor: colors.backgroundElevated } }} />
        </Stack.Protected>
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="sign-in" />
        </Stack.Protected>
        {/* Profiles shared with prospects: open to anyone with a live link, signed in or not. */}
        <Stack.Screen name="p/[token]" />
      </Stack>
      <FloatingMiniPlayer />
      {/* Phones draw this per screen, tied to its scroll (see Screen). */}
      {Platform.OS === 'web' ? <StatusBarFade /> : null}
    </View>
  );
}

const styles = StyleSheet.create({ root: { flex: 1 } });
