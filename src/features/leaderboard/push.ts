import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { supabase } from '@/lib/supabase';

import { enableWebPush, refreshWebPush, type WebPushState, webPushState } from './webPush';

// Show alerts even while the app is open (phone app; the website shows them from public/sw.js).
if (Platform.OS !== 'web')
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });

export type PushResult = 'enabled' | 'denied' | 'unsupported' | 'needs-home-screen' | 'not-configured' | 'error';

/** Whether notifications are on here, could be turned on, or can't be. Never prompts. */
export async function pushState(): Promise<WebPushState> {
  if (Platform.OS === 'web') return webPushState();
  if (!Device.isDevice) return 'unsupported';
  const { status, canAskAgain } = await Notifications.getPermissionsAsync();
  if (status === 'granted') return 'enabled';
  return status === 'denied' && !canAskAgain ? 'denied' : 'available';
}

/** Re-save this device's token or subscription if notifications are already allowed. Never prompts. */
export async function refreshPush() {
  if (Platform.OS === 'web') return refreshWebPush();
  if ((await pushState()) === 'enabled') await enablePushAlerts();
}

/**
 * Ask for permission, get this device's Expo push token (or, on the website, a Web Push
 * subscription) and save it to the signed-in person's account. Safe to call again; it just
 * refreshes the token.
 */
export async function enablePushAlerts(): Promise<PushResult> {
  if (Platform.OS === 'web') return enableWebPush();
  if (!Device.isDevice) return 'unsupported';
  if (!supabase) return 'not-configured';
  const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
  if (!projectId) return 'not-configured';

  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'Team updates',
        // eslint-disable-next-line import/namespace -- re-exported via export *, which this rule misses
        importance: Notifications.AndroidImportance.DEFAULT,
      });
    }
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
    if (status !== 'granted') return 'denied';

    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    const { error } = await supabase
      .from('expo_push_tokens')
      .upsert({ token, platform: Platform.OS, updated_at: new Date().toISOString() }, { onConflict: 'token' });
    return error ? 'error' : 'enabled';
  } catch {
    return 'error';
  }
}

export type AlertPrefs = {
  notify_events: boolean;
  notify_resources: boolean;
  notify_membership: boolean;
  notify_order: boolean;
  notify_kudos: boolean;
  notify_recap: boolean;
};

export const DEFAULT_ALERT_PREFS: AlertPrefs = {
  notify_events: true,
  notify_resources: true,
  notify_membership: true,
  notify_order: true,
  notify_kudos: true,
  notify_recap: true,
};

/** What this person wants alerts for, as saved on their profile. */
export async function loadAlertPrefs(): Promise<AlertPrefs | null> {
  if (!supabase) return null;
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return null;
  const { data } = await supabase
    .from('profiles')
    .select('notify_events, notify_resources, notify_membership, notify_order, notify_kudos, notify_recap')
    .eq('id', auth.user.id)
    .single();
  return (data as AlertPrefs | null) ?? null;
}

/** Save one or more alert choices to this person's profile. */
export async function saveAlertPrefs(prefs: Partial<AlertPrefs>) {
  if (!supabase) return;
  const { data } = await supabase.auth.getUser();
  if (!data.user) return;
  await supabase.from('profiles').update(prefs).eq('id', data.user.id);
}
