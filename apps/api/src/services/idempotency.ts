import { and, eq, lt } from 'drizzle-orm';
import { type Db, schema } from '@opencook/db';
import { HttpError } from './errors.js';

/** How long a key is remembered: far longer than any phone stays offline. */
export const IDEMPOTENCY_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Runs `run` once per (user, key). A repeat with the same key returns the
 * first response instead of doing it again, so a client can safely resend a
 * request whose reply it never saw. The work and the key are saved in one
 * transaction: either both happened or neither did.
 *
 * `run` must be synchronous (better-sqlite3 is), so nothing else can run
 * between looking the key up and saving it.
 */
export function once<T>(
  db: Db,
  userId: string,
  key: string,
  scope: string,
  run: () => T,
): { response: T; replayed: boolean } {
  return db.transaction((tx) => {
    const seen = tx
      .select()
      .from(schema.idempotencyKey)
      .where(
        and(
          eq(schema.idempotencyKey.userId, userId),
          eq(schema.idempotencyKey.key, key),
        ),
      )
      .get();
    if (seen) {
      if (seen.scope !== scope) {
        throw new HttpError(
          422,
          'This Idempotency-Key was already used for a different request.',
        );
      }
      return { response: seen.response as T, replayed: true };
    }
    const response = run();
    const now = Date.now();
    tx.insert(schema.idempotencyKey)
      .values({ userId, key, scope, response, createdAt: new Date(now) })
      .run();
    // Forget old keys as new ones arrive; the index keeps this cheap.
    tx.delete(schema.idempotencyKey)
      .where(
        lt(schema.idempotencyKey.createdAt, new Date(now - IDEMPOTENCY_TTL_MS)),
      )
      .run();
    return { response, replayed: false };
  });
}
