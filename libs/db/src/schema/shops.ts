import { index, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { user } from './auth.js';
import { id, timestamps } from './columns.js';
import { household } from './households.js';

/**
 * A household's own section of the shop, e.g. "Deli counter". Its id is the
 * section key that list lines and item preferences use as their category.
 */
export const householdSection = sqliteTable(
  'household_section',
  {
    id: id(),
    householdId: text('household_id')
      .notNull()
      .references(() => household.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    ...timestamps,
  },
  (t) => [index('household_section_household_idx').on(t.householdId)],
);

/**
 * A shop the household uses, with its own order of sections. Without any,
 * the household's usual order (`household.aisle_order`) is used.
 */
export const shop = sqliteTable(
  'shop',
  {
    id: id(),
    householdId: text('household_id')
      .notNull()
      .references(() => household.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    aisleOrder: text('aisle_order', { mode: 'json' }).$type<string[]>(),
    ...timestamps,
  },
  (t) => [index('shop_household_idx').on(t.householdId)],
);

/** The shop each person is shopping at; none means the usual order. */
export const shopChoice = sqliteTable('shop_choice', {
  userId: text('user_id')
    .primaryKey()
    .references(() => user.id, { onDelete: 'cascade' }),
  shopId: text('shop_id')
    .notNull()
    .references(() => shop.id, { onDelete: 'cascade' }),
  ...timestamps,
});
