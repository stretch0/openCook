import { and, asc, eq, gt, isNull, lte, or } from 'drizzle-orm';
import type {
  KvKey,
  KvStore,
  KvStoreListEntry,
  KvStoreSetOptions,
  MessageQueue,
  MessageQueueEnqueueOptions,
  MessageQueueListenOptions,
} from '@fedify/fedify';
import { type Db, schema } from '@opencook/db';

/**
 * Fedify's storage in our own SQLite database, so federation needs nothing
 * else to run and keeps its work across restarts (Fly stops the machine when
 * it's idle).
 */

const encode = (key: KvKey) => JSON.stringify(key);

const ms = (d: { total(unit: 'millisecond'): number } | undefined) =>
  d ? d.total('millisecond') : undefined;

export class DbKvStore implements KvStore {
  constructor(
    private db: Db,
    private now: () => number = Date.now,
  ) {}

  private live() {
    return or(
      isNull(schema.fedifyKv.expiresAt),
      gt(schema.fedifyKv.expiresAt, this.now()),
    );
  }

  async get<T = unknown>(key: KvKey): Promise<T | undefined> {
    const row = this.db
      .select({ value: schema.fedifyKv.value })
      .from(schema.fedifyKv)
      .where(and(eq(schema.fedifyKv.key, encode(key)), this.live()))
      .get();
    return row?.value as T | undefined;
  }

  async set(
    key: KvKey,
    value: unknown,
    options?: KvStoreSetOptions,
  ): Promise<void> {
    const ttl = ms(options?.ttl);
    const expiresAt = ttl === undefined ? null : this.now() + ttl;
    this.db
      .insert(schema.fedifyKv)
      .values({ key: encode(key), value, expiresAt })
      .onConflictDoUpdate({
        target: schema.fedifyKv.key,
        set: { value, expiresAt },
      })
      .run();
    // Now and then, clear out what has expired.
    if (Math.random() < 0.01) {
      this.db
        .delete(schema.fedifyKv)
        .where(lte(schema.fedifyKv.expiresAt, this.now()))
        .run();
    }
  }

  async delete(key: KvKey): Promise<void> {
    this.db
      .delete(schema.fedifyKv)
      .where(eq(schema.fedifyKv.key, encode(key)))
      .run();
  }

  cas = async (
    key: KvKey,
    expected: unknown,
    value: unknown,
    options?: KvStoreSetOptions,
  ): Promise<boolean> =>
    // better-sqlite3 is synchronous, so a transaction makes this atomic.
    this.db.transaction(() => {
      const current = this.db
        .select({ value: schema.fedifyKv.value })
        .from(schema.fedifyKv)
        .where(and(eq(schema.fedifyKv.key, encode(key)), this.live()))
        .get();
      if (JSON.stringify(current?.value) !== JSON.stringify(expected)) {
        return false;
      }
      const ttl = ms(options?.ttl);
      const expiresAt = ttl === undefined ? null : this.now() + ttl;
      this.db
        .insert(schema.fedifyKv)
        .values({ key: encode(key), value, expiresAt })
        .onConflictDoUpdate({
          target: schema.fedifyKv.key,
          set: { value, expiresAt },
        })
        .run();
      return true;
    });

  async *list(prefix?: KvKey): AsyncIterable<KvStoreListEntry> {
    // Small tables: filtering here keeps key encoding out of SQL.
    const rows = this.db
      .select()
      .from(schema.fedifyKv)
      .where(this.live())
      .all();
    for (const row of rows) {
      const key = JSON.parse(row.key) as KvKey;
      if (!prefix || prefix.every((part, i) => key[i] === part)) {
        yield { key, value: row.value };
      }
    }
  }
}

/**
 * A polling queue: rows are claimed by deleting them, so each message is
 * handled once. Fedify retries failed deliveries itself by enqueueing them
 * again with a delay.
 */
export class DbMessageQueue implements MessageQueue {
  readonly nativeRetrial = false;
  private wake: (() => void) | null = null;

  constructor(
    private db: Db,
    private options: { pollMs?: number; now?: () => number } = {},
  ) {}

  private now() {
    return (this.options.now ?? Date.now)();
  }

  async enqueue(
    message: unknown,
    options?: MessageQueueEnqueueOptions,
  ): Promise<void> {
    const delay = Math.max(0, ms(options?.delay) ?? 0);
    this.db
      .insert(schema.fedifyQueue)
      .values({
        message,
        runAt: this.now() + delay,
        createdAt: this.now(),
      })
      .run();
    this.wake?.();
  }

  async enqueueMany(
    messages: readonly unknown[],
    options?: MessageQueueEnqueueOptions,
  ): Promise<void> {
    for (const m of messages) await this.enqueue(m, options);
  }

  /** Takes the next message that's due, if any. */
  claim(): unknown | undefined {
    return this.db.transaction(() => {
      const row = this.db
        .select()
        .from(schema.fedifyQueue)
        .where(lte(schema.fedifyQueue.runAt, this.now()))
        .orderBy(asc(schema.fedifyQueue.runAt), asc(schema.fedifyQueue.id))
        .limit(1)
        .get();
      if (!row) return undefined;
      this.db
        .delete(schema.fedifyQueue)
        .where(eq(schema.fedifyQueue.id, row.id))
        .run();
      return row.message;
    });
  }

  async listen(
    handler: (message: unknown) => Promise<void> | void,
    options: MessageQueueListenOptions = {},
  ): Promise<void> {
    const { signal } = options;
    const pollMs = this.options.pollMs ?? 1000;
    while (!signal?.aborted) {
      const message = this.claim();
      if (message !== undefined) {
        try {
          await handler(message);
        } catch (e) {
          console.warn('Federation task failed:', e);
        }
        continue;
      }
      await new Promise<void>((resolve) => {
        const timer = setTimeout(done, pollMs);
        function done() {
          clearTimeout(timer);
          signal?.removeEventListener('abort', done);
          resolve();
        }
        this.wake = done;
        signal?.addEventListener('abort', done, { once: true });
      });
      this.wake = null;
    }
  }
}
