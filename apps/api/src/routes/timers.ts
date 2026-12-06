import { zValidator } from '@hono/zod-validator';
import { Hono } from 'hono';
import { z } from 'zod';
import { pushSubscriptionSchema, startTimerSchema } from '@opencook/schemas';
import { type AppEnv, type AuthedEnv, requireUser } from '../context.js';
import {
  type TimerBell,
  isAwakeKey,
  subscribe,
  unsubscribe,
  vapidKeys,
} from '../services/timers.js';

/** Where browsers subscribe to notifications. */
export const pushRoutes = new Hono<AuthedEnv>()
  .use(requireUser)
  .get('/key', (c) => c.json({ publicKey: vapidKeys(c.get('db')).publicKey }))
  .post('/subscriptions', zValidator('json', pushSubscriptionSchema), (c) => {
    subscribe(c.get('db'), c.get('user').id, c.req.valid('json'));
    return c.body(null, 204);
  })
  .delete(
    '/subscriptions',
    zValidator('json', z.object({ endpoint: z.string() })),
    (c) => {
      unsubscribe(c.get('db'), c.get('user').id, c.req.valid('json').endpoint);
      return c.body(null, 204);
    },
  );

export function timerRoutes(bell: TimerBell) {
  return new Hono<AuthedEnv>()
    .use(requireUser)
    .post('/', zValidator('json', startTimerSchema), (c) =>
      c.json(bell.start(c.get('user').id, c.req.valid('json')), 201),
    )
    .delete('/:id', (c) => {
      bell.cancel(c.get('user').id, c.req.param('id'));
      return c.body(null, 204);
    });
}

const HOLD_MS = 10 * 60_000;

/**
 * The request the server holds open to itself while timers wait (see
 * TimerBell). Trickles a byte now and then, and ends when no timer is left
 * or after ten minutes, when the server asks again.
 */
export function awakeRoute(bell: TimerBell) {
  return new Hono<AppEnv>().get('/', (c) => {
    if (!isAwakeKey(c.get('config'), c.req.query('key'))) {
      return c.json({ error: 'Not found' }, 404);
    }
    const started = Date.now();
    let timer: ReturnType<typeof setInterval> | undefined;
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const beat = () => {
          if (!bell.pending() || Date.now() - started > HOLD_MS) {
            clearInterval(timer);
            controller.close();
            return;
          }
          controller.enqueue(new TextEncoder().encode('\n'));
        };
        beat();
        timer = setInterval(beat, 15_000);
      },
      cancel() {
        clearInterval(timer);
      },
    });
    return new Response(body, {
      headers: { 'content-type': 'text/plain', 'cache-control': 'no-store' },
    });
  });
}
