import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
} from 'drizzle-orm/sqlite-core';
import { user } from './auth.js';
import { timestamp, timestamps } from './columns.js';

/**
 * ActivityPub (federation) storage. See docs/ARCHITECTURE.md, "Federation".
 */

/** A person's signing keys, made the first time their actor is asked for. */
export const actorKey = sqliteTable(
  'actor_key',
  {
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    /** 'RSASSA-PKCS1-v1_5' (HTTP Signatures) or 'Ed25519' (Object Integrity Proofs). */
    type: text('type', { enum: ['RSASSA-PKCS1-v1_5', 'Ed25519'] }).notNull(),
    privateKey: text('private_key', { mode: 'json' })
      .$type<Record<string, unknown>>()
      .notNull(),
    publicKey: text('public_key', { mode: 'json' })
      .$type<Record<string, unknown>>()
      .notNull(),
    createdAt: timestamp('created_at')
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [primaryKey({ columns: [t.userId, t.type] })],
);

/** What we know about an actor on another server (a follower, for now). */
export const remoteActor = sqliteTable('remote_actor', {
  uri: text('uri').primaryKey(),
  inbox: text('inbox').notNull(),
  sharedInbox: text('shared_inbox'),
  /** "@alice@social.example" */
  handle: text('handle'),
  name: text('name'),
  /** Their profile page, for people. */
  url: text('url'),
  iconUrl: text('icon_url'),
  ...timestamps,
});

/** Fedify's key–value store (caches, idempotence, keys it looks up). */
export const fedifyKv = sqliteTable(
  'fedify_kv',
  {
    /** The key parts, JSON encoded. */
    key: text('key').primaryKey(),
    value: text('value', { mode: 'json' }).notNull(),
    expiresAt: integer('expires_at'),
  },
  (t) => [index('fedify_kv_expires_idx').on(t.expiresAt)],
);

/** Fedify's outgoing and incoming work, kept so it survives a restart. */
export const fedifyQueue = sqliteTable(
  'fedify_queue',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    message: text('message', { mode: 'json' }).notNull(),
    /** Epoch milliseconds; not before. */
    runAt: integer('run_at').notNull(),
    attempts: integer('attempts').notNull().default(0),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [index('fedify_queue_run_at_idx').on(t.runAt)],
);

/**
 * A public recipe from a cook on another server that someone here follows,
 * read from its shared page (schema.org JSON-LD), so it shows in full and
 * scales here.
 */
export const remoteRecipe = sqliteTable(
  'remote_recipe',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    /** The post's ActivityPub id. */
    uri: text('uri').notNull().unique(),
    actorUri: text('actor_uri')
      .notNull()
      .references(() => remoteActor.uri, { onDelete: 'cascade' }),
    /** The recipe's own page on their server. */
    url: text('url').notNull(),
    title: text('title').notNull(),
    description: text('description'),
    imageUrl: text('image_url'),
    servings: integer('servings'),
    prepMinutes: integer('prep_minutes'),
    cookMinutes: integer('cook_minutes'),
    cuisine: text('cuisine'),
    tags: text('tags', { mode: 'json' }).$type<string[]>().notNull(),
    /** Ingredient lines, as their page lists them. */
    ingredients: text('ingredients', { mode: 'json' })
      .$type<string[]>()
      .notNull(),
    steps: text('steps', { mode: 'json' }).$type<string[]>().notNull(),
    publishedAt: timestamp('published_at').notNull(),
    ...timestamps,
  },
  (t) => [
    index('remote_recipe_actor_idx').on(t.actorUri),
    index('remote_recipe_published_idx').on(t.publishedAt),
  ],
);
