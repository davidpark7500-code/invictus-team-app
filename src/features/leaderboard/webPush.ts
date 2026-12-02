import { supabase } from '@/lib/supabase';

/**
 * Notifications on the website (Web Push): Android Chrome, computers, and iPhones that added
 * the site to their Home Screen (Safari only allows it there). public/sw.js shows them; the
 * server sends them alongside the phone app's (supabase/functions/_shared/push.ts).
 */

export type WebPushState = 'enabled' | 'available' | 'denied' | 'unsupported' | 'needs-home-screen';

function supported() {
  return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

/** iPhone/iPad Safari in a normal tab: notifications only work once it's on the Home Screen. */
function iosBrowserTab() {
  if (typeof navigator === 'undefined') return false;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone;
  return ios && !standalone;
}

export async function webPushState(): Promise<WebPushState> {
  if (!supported()) return iosBrowserTab() ? 'needs-home-screen' : 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  if (Notification.permission !== 'granted') return 'available';
  const reg = await navigator.serviceWorker.getRegistration('/');
  const sub = await reg?.pushManager.getSubscription();
  return sub ? 'enabled' : 'available';
}

/**
 * Ask the browser for permission and save this browser's subscription to the signed-in account.
 * Call it straight from a tap: Safari only shows its permission prompt in response to one.
 */
export async function enableWebPush(): Promise<'enabled' | 'denied' | 'unsupported' | 'needs-home-screen' | 'error'> {
  if (!supported()) return iosBrowserTab() ? 'needs-home-screen' : 'unsupported';
  if (!supabase) return 'error';
  try {
    // First, while the tap still counts as the reason for the prompt.
    const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
    if (permission !== 'granted') return 'denied';
    return (await saveSubscription()) ? 'enabled' : 'error';
  } catch {
    return 'error';
  }
}

/** Keep this browser's subscription saved (after an update, or signing in as someone else). Never prompts. */
export async function refreshWebPush() {
  if (!supported() || Notification.permission !== 'granted' || !supabase) return;
  await saveSubscription().catch(() => false);
}

async function saveSubscription(): Promise<boolean> {
  const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const { data } = await supabase!.functions.invoke<{ publicKey?: string }>('web-push-key');
    if (!data?.publicKey) return false;
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64UrlToBytes(data.publicKey) });
  }
  const json = sub.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) return false;
  const { error } = await supabase!.from('web_push_subscriptions').upsert(
    {
      endpoint: json.endpoint,
      p256dh: json.keys.p256dh,
      auth: json.keys.auth,
      user_agent: navigator.userAgent.slice(0, 200),
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'endpoint' },
  );
  return !error;
}

function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer> {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (value.length % 4)) % 4);
  const binary = atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
