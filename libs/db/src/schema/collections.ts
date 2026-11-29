import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
} from 'drizzle-orm/sqlite-core';
import { user } from './auth.js';
import { id, timestamp, timestamps } from './columns.js';
import { recipe } from './recipes.js';

/**
 * A person's named group of recipes ("Weeknight", "Christmas"). It belongs to
 * them, like their tags, so it goes with them if they change household.
 */
export const collection = sqliteTable(
  'collection',
  {
    id: id(),
    ownerId: text('owner_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    ...timestamps,
  },
  (t) => [index('collection_owner_idx').on(t.ownerId)],
);

/** A recipe in a collection. Deleting the recipe takes it out. */
export const collectionRecipe = sqliteTable(
  'collection_recipe',
  {
    collectionId: text('collection_id')
      .notNull()
      .references(() => collection.id, { onDelete: 'cascade' }),
    recipeId: text('recipe_id')
      .notNull()
      .references(() => recipe.id, { onDelete: 'cascade' }),
    /** The owner's order, from 0. */
    position: integer('position').notNull(),
    addedAt: timestamp('added_at')
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [
    primaryKey({ columns: [t.collectionId, t.recipeId] }),
    index('collection_recipe_recipe_idx').on(t.recipeId),
  ],
);
