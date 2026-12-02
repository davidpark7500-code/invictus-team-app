import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';

import { pushState, refreshPush } from '@/features/leaderboard/push';
import { useAuth } from '@/lib/AuthProvider';

import { onEngaged } from './engagement';

const DAY = 24 * 60 * 60 * 1000;
/** After "Not now", wait this long before suggesting notifications again (only after a sale). */
const ALERTS_AGAIN_AFTER = 7 * DAY;
/** And this long before suggesting a photo again after a sale. */
const PHOTO_AGAIN_AFTER = 3 * DAY;

async function askedWithin(key: string, ms: number) {
  const last = await AsyncStorage.getItem(key);
  return !!last && Date.now() - new Date(last).getTime() < ms;
}

/**
 * Suggests notifications and a photo at moments that make sense, never more than one at a time:
 * - On opening the app: notifications, once, for people never asked (most of the team was never
 *   asked: until now the only way was a button in Account). Skipped while the photo prompt
 *   (usePhotoPrompt) is due, so the two don't stack.
 * - Right after logging a sale or giving kudos: notifications if they're still off (at most
 *   weekly), otherwise a photo if they have none (at most every 3 days).
 * Also keeps this device's notification token saved whenever notifications are allowed.
 */
export function useEngagementPrompts(ready: boolean) {
  const router = useRouter();
  const { session, photoUrl, demoMode } = useAuth();
  const userId = session?.user.id;
  const photo = useRef(photoUrl);
  useEffect(() => {
    photo.current = photoUrl;
  }, [photoUrl]);

  // On open.
  useEffect(() => {
    if (!ready || demoMode || !userId || photoUrl === undefined) return;
    let cancelled = false;
    const alertsKey = `invictus.alertsPrompt.${userId}`;
    const timer = setTimeout(async () => {
      try {
        await refreshPush();
        if (cancelled || (await pushState()) !== 'available') return;
        if (await AsyncStorage.getItem(alertsKey)) return;
        // No photo and the photo prompt not yet seen: that one opens now; ask about alerts next time.
        if (photoUrl === null && !(await AsyncStorage.getItem(`invictus.photoPrompt.${userId}`))) return;
        if (cancelled) return;
        await AsyncStorage.setItem(alertsKey, new Date().toISOString());
        router.push('/enable-alerts');
      } catch {}
    }, 1500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [ready, demoMode, userId, photoUrl, router]);

  // After a sale or kudos.
  useEffect(() => {
    if (!ready || demoMode || !userId) return;
    let busy = false;
    return onEngaged(async (kind) => {
      if (busy) return;
      busy = true;
      try {
        // Let the celebration play first.
        await new Promise((resolve) => setTimeout(resolve, 1800));
        const alertsKey = `invictus.alertsPrompt.${userId}`;
        if ((await pushState()) === 'available' && !(await askedWithin(alertsKey, ALERTS_AGAIN_AFTER))) {
          await AsyncStorage.setItem(alertsKey, new Date().toISOString());
          router.push({ pathname: '/enable-alerts', params: { after: kind } });
          return;
        }
        const photoKey = `invictus.photoNudge.${userId}`;
        if (kind === 'sale' && photo.current === null && !(await askedWithin(photoKey, PHOTO_AGAIN_AFTER))) {
          await AsyncStorage.setItem(photoKey, new Date().toISOString());
          router.push({ pathname: '/add-photo', params: { after: 'sale' } });
        }
      } catch {
      } finally {
        busy = false;
      }
    });
  }, [ready, demoMode, userId, router]);
}
