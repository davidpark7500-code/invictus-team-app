import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import { useEffect } from 'react';

import { useAuth } from '@/lib/AuthProvider';

/**
 * Once per person per phone: after they sign in, if they have no Leaderboard photo yet,
 * open the "Add your photo" screen. Saying Not now is remembered, so it never nags.
 */
export function usePhotoPrompt(ready: boolean) {
  const router = useRouter();
  const { session, photoUrl, demoMode } = useAuth();
  const userId = session?.user.id;

  useEffect(() => {
    // photoUrl is undefined until this person's profile has loaded.
    if (!ready || demoMode || !userId || photoUrl !== null) return;
    const key = `invictus.photoPrompt.${userId}`;
    let cancelled = false;
    const timer = setTimeout(() => {
      AsyncStorage.getItem(key)
        .then((seen) => {
          if (seen || cancelled) return;
          AsyncStorage.setItem(key, new Date().toISOString()).catch(() => {});
          router.push('/add-photo');
        })
        .catch(() => {});
    }, 1200); // Let the tabs appear first, so the sheet slides up over them.
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [ready, demoMode, userId, photoUrl, router]);
}
