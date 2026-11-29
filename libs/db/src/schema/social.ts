import { sql } from 'drizzle-orm';
import {
  check,
  index,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';
import { user } from './auth.js';
import { id, timestamps } from './columns.js';

/**
 * One cook following another, so their public recipes show in the
 * follower's feed.
 *
 * Each side is either a person on this instance (`*_id`) or, once
 * federation arrives, an ActivityPub actor elsewhere (`*_actor_uri`).
 * Exactly one of each pair is set. Follows between people here are
 * accepted straight away; a follow of a remote actor waits as `pending`
 * until its server sends Accept, and `activity_uri` keeps the Follow
 * activity's id so a later Accept, Reject or Undo can find the row.
 */
export const follow = sqliteTable(
  'follow',
  {
    id: id(),
    followerId: text('follower_id').references(() => user.id, {
      onDelete: 'cascade',
    }),
    followerActorUri: text('follower_actor_uri'),
    followeeId: text('followee_id').references(() => user.id, {
      onDelete: 'cascade',
    }),
    followeeActorUri: text('followee_actor_uri'),
    status: text('status', { enum: ['pending', 'accepted'] })
      .notNull()
      .default('accepted'),
    activityUri: text('activity_uri'),
    ...timestamps,
  },
  (t) => [
    // NULLs are distinct in SQLite unique indexes, so each pairing gets one.
    uniqueIndex('follow_local_idx').on(t.followerId, t.followeeId),
    uniqueIndex('follow_outbound_idx').on(t.followerId, t.followeeActorUri),
    uniqueIndex('follow_inbound_idx').on(t.followerActorUri, t.followeeId),
    index('follow_followee_idx').on(t.followeeId),
    check(
      'follow_one_follower',
      sql`(${t.followerId} is null) <> (${t.followerActorUri} is null)`,
    ),
    check(
      'follow_one_followee',
      sql`(${t.followeeId} is null) <> (${t.followeeActorUri} is null)`,
    ),
    check('follow_not_self', sql`${t.followerId} is not ${t.followeeId}`),
  ],
);
