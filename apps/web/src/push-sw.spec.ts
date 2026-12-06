import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { vi } from 'vitest';

// public/push-sw.js runs inside the service worker; run it against a fake one.
const source = readFileSync(resolve(__dirname, '../public/push-sw.js'), 'utf8');

type Win = {
  url: string;
  visibilityState: string;
  focus: () => Promise<void>;
  navigate: (url: string) => Promise<void>;
};

function worker(windows: Win[] = []) {
  const handlers: Record<string, (e: unknown) => void> = {};
  const self = {
    location: { origin: 'https://cook.example' },
    addEventListener: (type: string, fn: (e: unknown) => void) => {
      handlers[type] = fn;
    },
    clients: {
      matchAll: async () => windows,
      openWindow: vi.fn(async () => undefined),
    },
    registration: { showNotification: vi.fn(async () => undefined) },
  };
  runInNewContext(source, { self, URL });
  const fire = async (type: string, event: object) => {
    let done: Promise<unknown> = Promise.resolve();
    handlers[type]({
      ...event,
      waitUntil: (p: Promise<unknown>) => (done = p),
    });
    await done;
  };
  return { self, fire };
}

const push = (data: object) => ({ data: { json: () => data } });
const message = {
  title: 'Timer done',
  body: 'Weeknight dal, step 2',
  tag: 'timer-1',
  path: '/recipes/r1',
};

describe('the timer service worker', () => {
  it('shows the timer that ended, loud when the app is out of sight', async () => {
    const { self, fire } = worker([
      {
        url: 'https://cook.example/recipes/r1',
        visibilityState: 'hidden',
        focus: vi.fn(),
        navigate: vi.fn(),
      },
    ]);
    await fire('push', push(message));
    expect(self.registration.showNotification).toHaveBeenCalledWith(
      'Timer done',
      expect.objectContaining({
        body: 'Weeknight dal, step 2',
        tag: 'timer-1',
        silent: false,
        requireInteraction: true,
        data: { path: '/recipes/r1' },
      }),
    );
  });

  it('stays quiet when the page is on screen, which beeps itself', async () => {
    const { self, fire } = worker([
      {
        url: 'https://cook.example/recipes/r1',
        visibilityState: 'visible',
        focus: vi.fn(),
        navigate: vi.fn(),
      },
    ]);
    await fire('push', push(message));
    expect(self.registration.showNotification).toHaveBeenCalledWith(
      'Timer done',
      expect.objectContaining({ silent: true }),
    );
  });

  it('opens the recipe when tapped', async () => {
    const { self, fire } = worker();
    const close = vi.fn();
    await fire('notificationclick', {
      notification: { close, data: { path: '/recipes/r1' } },
    });
    expect(close).toHaveBeenCalled();
    expect(self.clients.openWindow).toHaveBeenCalledWith(
      'https://cook.example/recipes/r1',
    );
  });

  it('goes back to the recipe if it is already open', async () => {
    const open = {
      url: 'https://cook.example/recipes/r1',
      visibilityState: 'hidden',
      focus: vi.fn(async () => undefined),
      navigate: vi.fn(),
    };
    const { self, fire } = worker([open]);
    await fire('notificationclick', {
      notification: { close: vi.fn(), data: { path: '/recipes/r1' } },
    });
    expect(open.focus).toHaveBeenCalled();
    expect(self.clients.openWindow).not.toHaveBeenCalled();
  });
});
