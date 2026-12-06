/* eslint-disable no-restricted-globals -- in a service worker, self is the global */
// Kitchen timer notifications, loaded into the service worker (see
// vite.config.mts). The server pushes when a timer ends, so it's heard with
// the phone locked or the app closed.

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    // Not ours to read; still say something, as browsers require.
  }
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });
      // The page already beeps when it's on screen.
      const watching = windows.some((w) => w.visibilityState === 'visible');
      await self.registration.showNotification(data.title || 'openCook', {
        body: data.body || '',
        tag: data.tag,
        renotify: Boolean(data.tag),
        requireInteraction: true,
        silent: watching,
        vibrate: [300, 150, 300, 150, 300],
        icon: '/pwa-192x192.png',
        data: { path: data.path || '/' },
      });
    })(),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(
    (event.notification.data && event.notification.data.path) || '/',
    self.location.origin,
  );
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });
      const open = windows.find(
        (w) => new URL(w.url).pathname === url.pathname,
      );
      if (open) return open.focus();
      if (windows[0]) {
        await windows[0].focus();
        return windows[0].navigate(url.href);
      }
      return self.clients.openWindow(url.href);
    })(),
  );
});
