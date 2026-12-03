import { useEffect } from 'react';

/** Whether this browser can keep the screen on. */
export const canKeepScreenOn = () =>
  typeof navigator !== 'undefined' && 'wakeLock' in navigator;

/**
 * Keeps the screen on while `enabled` (the shopping list or a recipe, when you ask),
 * where the browser allows it.
 */
export function useWakeLock(enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    let lock: WakeLockSentinel | null = null;
    const request = async () => {
      try {
        lock = (await navigator.wakeLock?.request('screen')) ?? null;
      } catch {
        // Not allowed (e.g. low battery); cooking still works.
      }
    };
    void request();
    const onVisible = () => {
      if (document.visibilityState === 'visible') void request();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      void lock?.release().catch(() => undefined);
    };
  }, [enabled]);
}
