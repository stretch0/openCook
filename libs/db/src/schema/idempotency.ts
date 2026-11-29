import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
} from 'drizzle-orm/sqlite-core';
import { user } from './auth.js';

/**
 * Requests the app may send twice, remembered for a while by the key the
 * client gave them, with the response that went back. A phone that lost the
 * reply while offline sends the same key again and gets the same answer,
 * instead of "2 x milk" landing on the list twice.
 */
export const idempotencyKey = sqliteTable(
  'idempotency_key',
  {
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    key: text('key').notNull(),
    /** What the key was used for, e.g. "POST /lists/ongoing/items". */
    scope: text('scope').notNull(),
    response: text('response', { mode: 'json' }).$type<unknown>().notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.key] }),
    index('idempotency_key_created_idx').on(t.createdAt),
  ],
);
