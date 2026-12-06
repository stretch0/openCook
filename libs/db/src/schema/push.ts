import { index, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { user } from './auth.js';
import { id, timestamp } from './columns.js';

/**
 * Where to send a cook's notifications: one row per browser or installed app
 * that said yes. The endpoint is the push service's (Google, Apple, Mozilla);
 * the keys encrypt what we send so only that browser can read it.
 */
export const pushSubscription = sqliteTable(
  'push_subscription',
  {
    id: id(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    endpoint: text('endpoint').notNull().unique(),
    p256dh: text('p256dh').notNull(),
    auth: text('auth').notNull(),
    createdAt: timestamp('created_at')
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [index('push_subscription_user_idx').on(t.userId)],
);

/**
 * A kitchen timer running in cooking mode, so the server can send a
 * notification when it ends even if the phone is locked. Gone once it has
 * rung or been dismissed.
 */
export const kitchenTimer = sqliteTable(
  'kitchen_timer',
  {
    id: id(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    label: text('label').notNull(),
    /** The page to open from the notification, e.g. /recipes/:id/cook. */
    path: text('path').notNull(),
    endsAt: timestamp('ends_at').notNull(),
    createdAt: timestamp('created_at')
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [index('kitchen_timer_ends_idx').on(t.endsAt)],
);

/** Keys this server makes for itself once and keeps, by name. */
export const serverKey = sqliteTable('server_key', {
  name: text('name').primaryKey(),
  value: text('value', { mode: 'json' }).$type<unknown>().notNull(),
});
