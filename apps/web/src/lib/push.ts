import { z } from 'zod';
import { pushKeySchema } from '@opencook/schemas';
import { api } from './api';

/** Whether this browser can get notifications from us at all. */
export function pushSupported() {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

/** 'on', 'off' (not asked yet), 'denied', or 'unsupported'. */
export type AlertState = 'on' | 'off' | 'denied' | 'unsupported';

export function alertState(): AlertState {
  if (!pushSupported()) return 'unsupported';
  if (Notification.permission === 'granted') return 'on';
  if (Notification.permission === 'denied') return 'denied';
  return 'off';
}

function keyBytes(base64url: string) {
  const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

let registered: Promise<boolean> | undefined;

/**
 * Subscribe this browser and tell the server where to reach it. Asks for
 * permission first if it hasn't been given; call it from a tap. Once per
 * page load is enough.
 */
export function enableAlerts(): Promise<boolean> {
  registered ??= (async () => {
    try {
      if (!pushSupported()) return false;
      if ((await Notification.requestPermission()) !== 'granted') return false;
      const reg = await navigator.serviceWorker.getRegistration();
      if (!reg) return false;
      const { publicKey } = await api('/push/key', pushKeySchema);
      const options = {
        userVisibleOnly: true,
        applicationServerKey: keyBytes(publicKey),
      };
      let sub: PushSubscription;
      try {
        sub =
          (await reg.pushManager.getSubscription()) ??
          (await reg.pushManager.subscribe(options));
      } catch {
        // Subscribed with another server key before: start again.
        await (await reg.pushManager.getSubscription())?.unsubscribe();
        sub = await reg.pushManager.subscribe(options);
      }
      await api('/push/subscriptions', z.undefined(), {
        method: 'POST',
        body: JSON.stringify(sub.toJSON()),
      });
      return true;
    } catch {
      return false;
    }
  })();
  const result = registered;
  // Try again next time if it didn't work.
  void result.then((ok) => {
    if (!ok) registered = undefined;
  });
  return result;
}
