import { createHmac, timingSafeEqual } from 'node:crypto';
import { and, asc, eq, lte } from 'drizzle-orm';
import webpush from 'web-push';
import { type Db, schema } from '@opencook/db';
import type {
  PushSubscriptionInput,
  ServerTimer,
  StartTimer,
} from '@opencook/schemas';
import type { Config } from '../config.js';
import { notFound } from './errors.js';

type VapidKeys = { publicKey: string; privateKey: string };

/**
 * The keys that sign our pushes (VAPID). Made once and kept, so browsers
 * that subscribed keep receiving after a restart.
 */
export function vapidKeys(db: Db): VapidKeys {
  const read = () =>
    db
      .select({ value: schema.serverKey.value })
      .from(schema.serverKey)
      .where(eq(schema.serverKey.name, 'vapid'))
      .get()?.value as VapidKeys | undefined;
  const existing = read();
  if (existing) return existing;
  db.insert(schema.serverKey)
    .values({ name: 'vapid', value: webpush.generateVAPIDKeys() })
    .onConflictDoNothing()
    .run();
  return read() as VapidKeys;
}

/** Remember where to send this cook's notifications. */
export function subscribe(
  db: Db,
  userId: string,
  input: PushSubscriptionInput,
) {
  const values = {
    userId,
    endpoint: input.endpoint,
    p256dh: input.keys.p256dh,
    auth: input.keys.auth,
  };
  db.insert(schema.pushSubscription)
    .values(values)
    .onConflictDoUpdate({
      target: schema.pushSubscription.endpoint,
      set: values,
    })
    .run();
}

export function unsubscribe(db: Db, userId: string, endpoint: string) {
  db.delete(schema.pushSubscription)
    .where(
      and(
        eq(schema.pushSubscription.userId, userId),
        eq(schema.pushSubscription.endpoint, endpoint),
      ),
    )
    .run();
}

export type PushTarget = {
  endpoint: string;
  keys: { p256dh: string; auth: string };
};
/** Sends one push; rejects with `statusCode` 404 or 410 once it's gone. */
export type SendPush = (target: PushTarget, payload: string) => Promise<void>;

/**
 * Rings kitchen timers by push notification, so they're heard with the phone
 * locked. Checks every second while any timer is waiting, and not otherwise.
 */
export class TimerBell {
  private ticker: ReturnType<typeof setInterval> | undefined;
  private awake: AbortController | undefined;
  private readonly send: SendPush;

  constructor(
    private readonly db: Db,
    private readonly config: Config,
    options: { send?: SendPush; tickMs?: number } = {},
  ) {
    this.tickMs = options.tickMs ?? 1000;
    this.send =
      options.send ??
      (async (target, payload) => {
        const keys = vapidKeys(db);
        await webpush.sendNotification(target, payload, {
          vapidDetails: {
            subject: config.origin,
            publicKey: keys.publicKey,
            privateKey: keys.privateKey,
          },
          TTL: 600,
          urgency: 'high',
        });
      });
  }
  private readonly tickMs: number;

  start(userId: string, input: StartTimer, now = Date.now()): ServerTimer {
    const endsAt = new Date(now + input.seconds * 1000);
    const [timer] = this.db
      .insert(schema.kitchenTimer)
      .values({ userId, label: input.label, path: input.path, endsAt })
      .returning()
      .all();
    this.wake();
    return { id: timer.id, endsAt: endsAt.toISOString() };
  }

  cancel(userId: string, id: string) {
    const gone = this.db
      .delete(schema.kitchenTimer)
      .where(
        and(
          eq(schema.kitchenTimer.id, id),
          eq(schema.kitchenTimer.userId, userId),
        ),
      )
      .returning()
      .all();
    if (!gone.length) throw notFound('No such timer');
  }

  /** Start checking if timers are waiting, e.g. ones from before a restart. */
  wake() {
    if (!this.pending()) return;
    if (!this.ticker) {
      this.ticker = setInterval(() => void this.tick(), this.tickMs);
      this.ticker.unref();
    }
    this.holdAwake();
  }

  stop() {
    clearInterval(this.ticker);
    this.ticker = undefined;
    this.awake?.abort();
    this.awake = undefined;
  }

  pending() {
    return Boolean(
      this.db
        .select({ id: schema.kitchenTimer.id })
        .from(schema.kitchenTimer)
        .limit(1)
        .get(),
    );
  }

  /** Ring every timer that's due. Each rings once, even if sending fails. */
  async tick(now = Date.now()) {
    const due = this.db
      .delete(schema.kitchenTimer)
      .where(lte(schema.kitchenTimer.endsAt, new Date(now)))
      .returning()
      .all();
    if (!this.pending()) this.stop();
    for (const timer of due) await this.ring(timer);
    return due.length;
  }

  private async ring(timer: typeof schema.kitchenTimer.$inferSelect) {
    const targets = this.db
      .select()
      .from(schema.pushSubscription)
      .where(eq(schema.pushSubscription.userId, timer.userId))
      .orderBy(asc(schema.pushSubscription.createdAt))
      .all();
    const payload = JSON.stringify({
      title: 'Timer done',
      body: timer.label,
      tag: `timer-${timer.id}`,
      path: timer.path,
    });
    await Promise.all(
      targets.map(async (t) => {
        try {
          await this.send(
            { endpoint: t.endpoint, keys: { p256dh: t.p256dh, auth: t.auth } },
            payload,
          );
        } catch (e) {
          const status = (e as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) {
            // The browser unsubscribed or the app was removed.
            this.db
              .delete(schema.pushSubscription)
              .where(eq(schema.pushSubscription.id, t.id))
              .run();
          } else {
            console.error(`Timer notification failed (${status ?? e})`);
          }
        }
      }),
    );
  }

  /**
   * On Fly, a machine with no open requests is stopped when idle, timers and
   * all. Keep one request open to ourselves through Fly's proxy until the
   * last timer has rung.
   */
  private holdAwake() {
    const origin = this.config.keepAwakeOrigin;
    if (!origin || this.awake) return;
    const awake = new AbortController();
    this.awake = awake;
    const hold = async () => {
      while (!awake.signal.aborted && this.pending()) {
        try {
          const res = await fetch(
            `${origin}/api/timers/awake?key=${awakeKey(this.config)}`,
            { signal: awake.signal },
          );
          // Read until the server ends it (no timers left, or a time limit).
          await res.body?.pipeTo(new WritableStream());
        } catch {
          if (awake.signal.aborted) return;
          await new Promise((r) => setTimeout(r, 5000));
        }
      }
    };
    void hold();
  }
}

/** Proves a keep-awake request came from this server. */
export function awakeKey(config: Config) {
  return createHmac('sha256', config.authSecret)
    .update('timers-awake')
    .digest('base64url');
}

export function isAwakeKey(config: Config, key: string | undefined) {
  const want = Buffer.from(awakeKey(config));
  const got = Buffer.from(key ?? '');
  return got.length === want.length && timingSafeEqual(got, want);
}
