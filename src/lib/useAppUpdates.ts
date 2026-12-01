import * as Updates from 'expo-updates';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';

/** Coming back after at least this long counts as a fresh visit, a fine moment to restart. */
const AWAY_MS = 60 * 1000;

/**
 * Puts phones on the newest app update without anyone closing the app.
 *
 * By default an update downloads in the background and only switches over the next time the app
 * is fully closed and opened, which most people never do, so they sat on old versions for days.
 * Now: when the app opens, and when it comes back after a minute or more away, it checks for an
 * update, downloads it and restarts into it straight away. That restart looks like the app opening.
 */
export function useAppUpdates() {
  useEffect(() => {
    if (Platform.OS === 'web' || __DEV__ || !Updates.isEnabled) return;

    let busy = false;
    const update = async () => {
      if (busy) return;
      busy = true;
      try {
        const check = await Updates.checkForUpdateAsync();
        if (!check.isAvailable) return;
        const fetched = await Updates.fetchUpdateAsync();
        if (fetched.isNew) await Updates.reloadAsync();
      } catch {
        // No connection or the server is busy: try again next time.
      } finally {
        busy = false;
      }
    };

    update();
    let leftAt = 0;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') leftAt = Date.now();
      else if (state === 'active' && leftAt && Date.now() - leftAt >= AWAY_MS) update();
    });
    return () => sub.remove();
  }, []);
}
