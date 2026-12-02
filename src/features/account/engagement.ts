/**
 * A tiny signal for "this person just did something on the board" (logged a sale, gave kudos),
 * so the app can pick that moment to suggest notifications or a photo (useEngagementPrompts).
 */
type Kind = 'sale' | 'kudos';
const listeners = new Set<(kind: Kind) => void>();

export function onEngaged(listener: (kind: Kind) => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function noteEngaged(kind: Kind) {
  listeners.forEach((listener) => listener(kind));
}
