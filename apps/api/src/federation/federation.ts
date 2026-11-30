import { randomUUID, type webcrypto } from 'node:crypto';
import { and, count, desc, eq, isNotNull } from 'drizzle-orm';
import {
  type Federation,
  type KvStore,
  type MessageQueue,
  createFederation,
  exportJwk,
  generateCryptoKeyPair,
  importJwk,
} from '@fedify/fedify';
import {
  Accept,
  type Actor,
  Create,
  Delete,
  Endpoints,
  Follow,
  Note,
  Person,
  Reject,
  Undo,
  Update,
  getActorHandle,
  isActor,
} from '@fedify/fedify/vocab';
import { Temporal } from 'temporal-polyfill';
import { type Db, schema } from '@opencook/db';
import type { Config } from '../config.js';
import { version } from '../version.js';
import { sharedRecipe } from '../services/public-page.js';
import { recipeCreate, recipeNote } from './notes.js';
import {
  followAccepted,
  followRejected,
  forgetRemoteRecipe,
  ingestNote,
} from './remote.js';

export type OpenCookFederation = Federation<void>;

export type FederationOptions = {
  kv: KvStore;
  /** Where deliveries wait. Without one, they're sent during the request. */
  queue?: MessageQueue;
  /** For tests: accept unsigned inbox posts. */
  skipSignatureVerification?: boolean;
  /** For tests: allow addresses that aren't on the public internet. */
  allowPrivateAddress?: boolean;
};

/** A person who has turned federation on, by id or by username. */
export function federatedUser(
  db: Db,
  by: { id: string } | { username: string },
) {
  const row = db
    .select({
      id: schema.user.id,
      name: schema.user.name,
      bio: schema.user.bio,
      username: schema.user.username,
      createdAt: schema.user.createdAt,
    })
    .from(schema.user)
    .where(
      and(
        'id' in by
          ? eq(schema.user.id, by.id)
          : eq(schema.user.username, by.username.toLowerCase()),
        eq(schema.user.federated, true),
        isNotNull(schema.user.username),
      ),
    )
    .get();
  return row ? { ...row, username: row.username as string } : undefined;
}

const KEY_TYPES = ['RSASSA-PKCS1-v1_5', 'Ed25519'] as const;

/** The person's key pairs, made and saved the first time they're needed. */
async function keyPairs(db: Db, userId: string) {
  const pairs: {
    privateKey: webcrypto.CryptoKey;
    publicKey: webcrypto.CryptoKey;
  }[] = [];
  for (const type of KEY_TYPES) {
    let row = db
      .select()
      .from(schema.actorKey)
      .where(
        and(eq(schema.actorKey.userId, userId), eq(schema.actorKey.type, type)),
      )
      .get();
    if (!row) {
      const pair = await generateCryptoKeyPair(type);
      [row] = db
        .insert(schema.actorKey)
        .values({
          userId,
          type,
          privateKey: (await exportJwk(pair.privateKey)) as Record<
            string,
            unknown
          >,
          publicKey: (await exportJwk(pair.publicKey)) as Record<
            string,
            unknown
          >,
        })
        .onConflictDoNothing()
        .returning()
        .all();
      // Someone else made it at the same moment: use theirs.
      row ??= db
        .select()
        .from(schema.actorKey)
        .where(
          and(
            eq(schema.actorKey.userId, userId),
            eq(schema.actorKey.type, type),
          ),
        )
        .get();
      if (!row) throw new Error('Could not store the signing key.');
    }
    pairs.push({
      privateKey: await importJwk(
        row.privateKey as webcrypto.JsonWebKey,
        'private',
      ),
      publicKey: await importJwk(
        row.publicKey as webcrypto.JsonWebKey,
        'public',
      ),
    });
  }
  return pairs;
}

/** Keeps what we need to deliver to a remote actor and to show them. */
export async function rememberActor(db: Db, actor: Actor) {
  if (!actor.id || !actor.inboxId) return;
  let handle: string | null = null;
  try {
    handle = await getActorHandle(actor);
  } catch {
    // Not every server answers WebFinger; the URI still works.
  }
  const values = {
    inbox: actor.inboxId.href,
    sharedInbox: actor.endpoints?.sharedInbox?.href ?? null,
    handle,
    name: actor.name?.toString() ?? actor.preferredUsername?.toString() ?? null,
    url:
      actor.url instanceof URL
        ? actor.url.href
        : (actor.url?.href?.href ?? null),
    iconUrl: null,
    updatedAt: new Date(),
  };
  db.insert(schema.remoteActor)
    .values({ uri: actor.id.href, ...values })
    .onConflictDoUpdate({ target: schema.remoteActor.uri, set: values })
    .run();
}

function remoteFollowers(db: Db, userId: string) {
  return db
    .select({
      uri: schema.remoteActor.uri,
      inbox: schema.remoteActor.inbox,
      sharedInbox: schema.remoteActor.sharedInbox,
    })
    .from(schema.follow)
    .innerJoin(
      schema.remoteActor,
      eq(schema.remoteActor.uri, schema.follow.followerActorUri),
    )
    .where(
      and(
        eq(schema.follow.followeeId, userId),
        eq(schema.follow.status, 'accepted'),
      ),
    )
    .all();
}

function publicRecipeIds(db: Db, ownerId: string, limit = 50) {
  return db
    .select({ id: schema.recipe.id })
    .from(schema.recipe)
    .where(
      and(
        eq(schema.recipe.ownerId, ownerId),
        eq(schema.recipe.visibility, 'public'),
      ),
    )
    .orderBy(desc(schema.recipe.createdAt))
    .limit(limit)
    .all()
    .map((r) => r.id);
}

/**
 * openCook as an ActivityPub server (https://fedify.dev). People who turn
 * federation on get an actor (/ap/users/:id, found as @username@host by
 * WebFinger) that accepts follows from Mastodon and other servers, and their
 * public recipes go to those followers as posts (see publish.ts).
 */
export function createOpenCookFederation(
  db: Db,
  config: Config,
  options: FederationOptions,
): OpenCookFederation {
  const fed = createFederation<void>({
    kv: options.kv,
    queue: options.queue,
    origin: config.origin,
    skipSignatureVerification: options.skipSignatureVerification,
    allowPrivateAddress: options.allowPrivateAddress,
    userAgent: { software: `openCook/${version}`, url: new URL(config.origin) },
  });

  fed
    .setActorDispatcher('/ap/users/{identifier}', async (ctx, identifier) => {
      const user = federatedUser(db, { id: identifier });
      if (!user) return null;
      const keys = await ctx.getActorKeyPairs(identifier);
      return new Person({
        id: ctx.getActorUri(identifier),
        preferredUsername: user.username,
        name: user.name,
        summary: user.bio ? `<p>${escapeHtml(user.bio)}</p>` : null,
        url: new URL(`/@${user.username}`, config.origin),
        inbox: ctx.getInboxUri(identifier),
        outbox: ctx.getOutboxUri(identifier),
        followers: ctx.getFollowersUri(identifier),
        endpoints: new Endpoints({ sharedInbox: ctx.getInboxUri() }),
        publicKey: keys[0]?.cryptographicKey,
        assertionMethods: keys.map((k) => k.multikey),
        manuallyApprovesFollowers: false,
        discoverable: true,
        published: Temporal.Instant.fromEpochMilliseconds(
          user.createdAt.getTime(),
        ),
      });
    })
    .mapHandle((_ctx, username) => federatedUser(db, { username })?.id ?? null)
    .mapAlias((_ctx, resource) => {
      // https://host/@username, as Mastodon links to profiles.
      if (resource.origin !== new URL(config.origin).origin) return null;
      const m = resource.pathname.match(/^\/@([a-z0-9_]{1,30})$/);
      const id = m ? federatedUser(db, { username: m[1] })?.id : undefined;
      return id ? { identifier: id } : null;
    })
    .setKeyPairsDispatcher(async (_ctx, identifier) =>
      federatedUser(db, { id: identifier }) ? keyPairs(db, identifier) : [],
    );

  fed
    .setFollowersDispatcher(
      '/ap/users/{identifier}/followers',
      (_ctx, identifier) => {
        if (!federatedUser(db, { id: identifier })) return null;
        return {
          items: remoteFollowers(db, identifier).map((f) => ({
            id: new URL(f.uri),
            inboxId: new URL(f.inbox),
            endpoints: f.sharedInbox
              ? { sharedInbox: new URL(f.sharedInbox) }
              : null,
          })),
        };
      },
    )
    .setCounter((_ctx, identifier) => {
      const [{ n }] = db
        .select({ n: count() })
        .from(schema.follow)
        .where(
          and(
            eq(schema.follow.followeeId, identifier),
            eq(schema.follow.status, 'accepted'),
          ),
        )
        .all();
      return n;
    })
    // Who follows whom is private; the list is only used to deliver.
    .authorize(() => false);

  fed
    .setOutboxDispatcher('/ap/users/{identifier}/outbox', (ctx, identifier) => {
      if (!federatedUser(db, { id: identifier })) return null;
      return {
        items: publicRecipeIds(db, identifier).map((id) =>
          recipeCreate(ctx, sharedRecipe(db, id), identifier),
        ),
      };
    })
    .setCounter(
      (_ctx, identifier) => publicRecipeIds(db, identifier, 10_000).length,
    );

  fed.setObjectDispatcher(Note, '/ap/recipes/{id}', (ctx, { id }) => {
    const row = db
      .select({
        ownerId: schema.recipe.ownerId,
        visibility: schema.recipe.visibility,
      })
      .from(schema.recipe)
      .where(eq(schema.recipe.id, id))
      .get();
    if (!row || row.visibility !== 'public') return null;
    if (!federatedUser(db, { id: row.ownerId })) return null;
    return recipeNote(ctx, sharedRecipe(db, id), row.ownerId);
  });

  fed
    .setInboxListeners('/ap/users/{identifier}/inbox', '/ap/inbox')
    .on(Follow, async (ctx, follow) => {
      if (!follow.id || !follow.actorId || !follow.objectId) return;
      const target = ctx.parseUri(follow.objectId);
      if (target?.type !== 'actor') return;
      const user = federatedUser(db, { id: target.identifier });
      if (!user) return;
      const follower = await follow.getActor(ctx);
      if (!isActor(follower) || !follower.id || !follower.inboxId) return;
      await rememberActor(db, follower);
      db.insert(schema.follow)
        .values({
          followerActorUri: follower.id.href,
          followeeId: user.id,
          status: 'accepted',
          activityUri: follow.id.href,
        })
        .onConflictDoUpdate({
          target: [schema.follow.followerActorUri, schema.follow.followeeId],
          set: { activityUri: follow.id.href, status: 'accepted' },
        })
        .run();
      await ctx.sendActivity(
        { identifier: user.id },
        follower,
        new Accept({
          id: new URL(`#accept-${randomUUID()}`, ctx.getActorUri(user.id)),
          actor: ctx.getActorUri(user.id),
          object: follow,
        }),
      );
    })
    .on(Undo, async (ctx, undo) => {
      if (!undo.actorId) return;
      const object = await undo.getObject(ctx);
      if (!(object instanceof Follow)) return;
      // Only the follower can undo their follow.
      if (object.actorId && object.actorId.href !== undo.actorId.href) return;
      const target = object.objectId ? ctx.parseUri(object.objectId) : null;
      if (target?.type !== 'actor') return;
      db.delete(schema.follow)
        .where(
          and(
            eq(schema.follow.followerActorUri, undo.actorId.href),
            eq(schema.follow.followeeId, target.identifier),
          ),
        )
        .run();
    })
    .on(Accept, async (ctx, accept) => {
      // A cook elsewhere accepted a follow from someone here.
      if (!accept.actorId) return;
      await followAccepted(
        ctx,
        db,
        config,
        accept.actorId.href,
        accept.objectId?.href ?? null,
      );
    })
    .on(Reject, (_ctx, reject) => {
      if (!reject.actorId) return;
      followRejected(db, reject.actorId.href, reject.objectId?.href ?? null);
    })
    .on(Create, async (_ctx, create) => {
      if (!create.actorId) return;
      const object = await create.getObject();
      if (object instanceof Note) {
        await ingestNote(db, config, object, create.actorId.href);
      }
    })
    .on(Update, async (_ctx, update) => {
      if (!update.actorId) return;
      const object = await update.getObject();
      if (object instanceof Note) {
        await ingestNote(db, config, object, update.actorId.href);
      }
    })
    .on(Delete, (_ctx, del) => {
      if (!del.actorId) return;
      // A recipe deleted (or made private) on their server.
      if (del.objectId && del.objectId.href !== del.actorId.href) {
        forgetRemoteRecipe(db, del.objectId.href, del.actorId.href);
        return;
      }
      // An account deleted elsewhere: forget it and its follows.
      if (del.objectId?.href !== del.actorId.href) return;
      db.delete(schema.follow)
        .where(eq(schema.follow.followerActorUri, del.actorId.href))
        .run();
      db.delete(schema.remoteActor)
        .where(eq(schema.remoteActor.uri, del.actorId.href))
        .run();
    })
    .onError((_ctx, error) => {
      console.warn('Federation inbox error:', error);
    });

  fed.setNodeInfoDispatcher('/nodeinfo/2.1', () => {
    const [{ users }] = db
      .select({ users: count() })
      .from(schema.user)
      .where(eq(schema.user.federated, true))
      .all();
    const [{ posts }] = db
      .select({ posts: count() })
      .from(schema.recipe)
      .innerJoin(schema.user, eq(schema.user.id, schema.recipe.ownerId))
      .where(
        and(
          eq(schema.recipe.visibility, 'public'),
          eq(schema.user.federated, true),
        ),
      )
      .all();
    return {
      software: {
        name: 'opencook',
        version: /^\d+\.\d+\.\d+/.test(version) ? version : '0.0.0',
        repository: new URL('https://github.com/stretch0/openCook'),
      },
      protocols: ['activitypub'],
      usage: {
        users: { total: users },
        localPosts: posts,
        localComments: 0,
      },
      openRegistrations: !config.inviteOnly,
    };
  });

  return fed;
}

export function escapeHtml(s: string) {
  return s.replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ] as string,
  );
}
