import { randomUUID } from 'node:crypto';
import { and, eq, isNotNull } from 'drizzle-orm';
import type { Context } from '@fedify/fedify';
import {
  type Actor,
  Create,
  Follow,
  Link,
  Note,
  type Object as APObject,
  Undo,
  isActor,
} from '@fedify/fedify/vocab';
import { importRecipeFromUrl } from '@opencook/recipe-import';
import { type Db, schema } from '@opencook/db';
import type { RemoteCook } from '@opencook/schemas';
import type { Config } from '../config.js';
import { HttpError } from '../services/errors.js';
import { federatedUser, rememberActor } from './federation.js';

/**
 * Following cooks on other servers (another openCook, or anything that
 * speaks ActivityPub), and keeping their public recipes here.
 */

type Ctx = Context<void>;

/** "@ada@cook.example", "ada@cook.example" or a profile/actor URL. */
export async function lookupCook(
  ctx: Ctx,
  db: Db,
  viewerId: string,
  ref: string,
): Promise<RemoteCook> {
  let actor: unknown;
  try {
    actor = await ctx.lookupObject(ref.trim());
  } catch {
    actor = null;
  }
  if (!isActor(actor) || !actor.id || !actor.inboxId) {
    throw new HttpError(
      404,
      'No one found by that name. Check the handle, e.g. @name@their-server.',
    );
  }
  if (actor.id.origin === new URL(ctx.canonicalOrigin).origin) {
    throw new HttpError(
      422,
      "That's someone on this server: find them in Discover.",
    );
  }
  await rememberActor(db, actor);
  return remoteCook(db, viewerId, actor.id.href, actor);
}

function remoteCook(
  db: Db,
  viewerId: string,
  uri: string,
  actor?: Actor,
): RemoteCook {
  const row = db
    .select()
    .from(schema.remoteActor)
    .where(eq(schema.remoteActor.uri, uri))
    .get();
  if (!row) throw new HttpError(404, 'Cook not found.');
  const follow = db
    .select({ status: schema.follow.status })
    .from(schema.follow)
    .where(
      and(
        eq(schema.follow.followerId, viewerId),
        eq(schema.follow.followeeActorUri, uri),
      ),
    )
    .get();
  return {
    uri,
    name: row.name ?? row.handle ?? new URL(uri).host,
    handle: row.handle,
    url: row.url,
    summary: actor?.summary ? stripHtml(actor.summary.toString()) : null,
    status: follow?.status ?? null,
  };
}

const stripHtml = (html: string) =>
  html
    .replace(/<[^>]{0,500}>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 300);

/** Sends a Follow from the viewer; it waits as pending until they Accept. */
export async function followRemote(
  ctx: Ctx,
  db: Db,
  viewerId: string,
  uri: string,
): Promise<RemoteCook> {
  const me = federatedUser(db, { id: viewerId });
  if (!me) {
    throw new HttpError(
      409,
      'Turn on Fediverse in Settings first: other servers need a name to know who is following.',
    );
  }
  const actor = await ctx.lookupObject(uri).catch(() => null);
  if (!isActor(actor) || !actor.id || !actor.inboxId) {
    throw new HttpError(404, 'Cook not found.');
  }
  await rememberActor(db, actor);
  const existing = db
    .select()
    .from(schema.follow)
    .where(
      and(
        eq(schema.follow.followerId, viewerId),
        eq(schema.follow.followeeActorUri, actor.id.href),
      ),
    )
    .get();
  if (existing?.status === 'accepted') {
    return remoteCook(db, viewerId, actor.id.href, actor);
  }
  const followId = new URL(
    `#follow-${randomUUID()}`,
    ctx.getActorUri(viewerId),
  );
  db.insert(schema.follow)
    .values({
      followerId: viewerId,
      followeeActorUri: actor.id.href,
      status: 'pending',
      activityUri: followId.href,
    })
    .onConflictDoUpdate({
      target: [schema.follow.followerId, schema.follow.followeeActorUri],
      set: { status: 'pending', activityUri: followId.href },
    })
    .run();
  await ctx.sendActivity(
    { identifier: viewerId },
    actor,
    new Follow({
      id: followId,
      actor: ctx.getActorUri(viewerId),
      object: actor.id,
    }),
  );
  return remoteCook(db, viewerId, actor.id.href, actor);
}

export async function unfollowRemote(
  ctx: Ctx,
  db: Db,
  viewerId: string,
  uri: string,
): Promise<RemoteCook | null> {
  const row = db
    .select()
    .from(schema.follow)
    .where(
      and(
        eq(schema.follow.followerId, viewerId),
        eq(schema.follow.followeeActorUri, uri),
      ),
    )
    .get();
  if (!row) return null;
  db.delete(schema.follow).where(eq(schema.follow.id, row.id)).run();
  const actor = db
    .select()
    .from(schema.remoteActor)
    .where(eq(schema.remoteActor.uri, uri))
    .get();
  if (actor && row.activityUri && federatedUser(db, { id: viewerId })) {
    await ctx.sendActivity(
      { identifier: viewerId },
      { id: new URL(actor.uri), inboxId: new URL(actor.inbox) },
      new Undo({
        id: new URL(`#undo-${randomUUID()}`, ctx.getActorUri(viewerId)),
        actor: ctx.getActorUri(viewerId),
        object: new Follow({
          id: new URL(row.activityUri),
          actor: ctx.getActorUri(viewerId),
          object: new URL(uri),
        }),
      }),
    );
  }
  dropUnfollowed(db, uri);
  return remoteCook(db, viewerId, uri);
}

/** When nobody here follows a cook any more, their recipes go too. */
function dropUnfollowed(db: Db, actorUri: string) {
  if (!followedHere(db, actorUri, ['accepted', 'pending'])) {
    db.delete(schema.remoteRecipe)
      .where(eq(schema.remoteRecipe.actorUri, actorUri))
      .run();
  }
}

function followedHere(
  db: Db,
  actorUri: string,
  statuses: ('accepted' | 'pending')[] = ['accepted'],
) {
  const rows = db
    .select({ status: schema.follow.status })
    .from(schema.follow)
    .where(
      and(
        eq(schema.follow.followeeActorUri, actorUri),
        isNotNull(schema.follow.followerId),
      ),
    )
    .all();
  return rows.some((r) => statuses.includes(r.status));
}

/** Their server said yes: the follow counts, and we fetch recent recipes. */
export async function followAccepted(
  ctx: Ctx,
  db: Db,
  config: Config,
  actorUri: string,
  followUri: string | null,
) {
  const rows = db
    .select()
    .from(schema.follow)
    .where(
      and(
        eq(schema.follow.followeeActorUri, actorUri),
        isNotNull(schema.follow.followerId),
      ),
    )
    .all()
    // Match the Follow it accepts; servers that don't say which accept all.
    .filter((r) => !followUri || r.activityUri === followUri);
  if (!rows.length) return;
  for (const r of rows) {
    db.update(schema.follow)
      .set({ status: 'accepted' })
      .where(eq(schema.follow.id, r.id))
      .run();
  }
  await backfill(ctx, db, config, actorUri);
}

export function followRejected(
  db: Db,
  actorUri: string,
  followUri: string | null,
) {
  const rows = db
    .select()
    .from(schema.follow)
    .where(eq(schema.follow.followeeActorUri, actorUri))
    .all()
    .filter((r) => r.followerId && (!followUri || r.activityUri === followUri));
  for (const r of rows) {
    db.delete(schema.follow).where(eq(schema.follow.id, r.id)).run();
  }
  dropUnfollowed(db, actorUri);
}

const BACKFILL = 20;

/** Their recent posts, so following someone doesn't start with an empty feed. */
async function backfill(ctx: Ctx, db: Db, config: Config, actorUri: string) {
  try {
    const actor = await ctx.lookupObject(actorUri);
    if (!isActor(actor)) return;
    const outbox = await actor.getOutbox();
    if (!outbox) return;
    let n = 0;
    for await (const item of ctx.traverseCollection(outbox)) {
      if (++n > BACKFILL) break;
      if (!(item instanceof Create)) continue;
      const object = await item.getObject();
      if (object instanceof Note && item.actorId?.href === actorUri) {
        await ingestNote(db, config, object, actorUri);
      }
    }
  } catch (e) {
    console.warn('Could not fetch recent recipes from', actorUri, e);
  }
}

function linkHref(url: APObject['url']): URL | null {
  if (url instanceof URL) return url;
  if (url instanceof Link) return url.href ?? null;
  return null;
}

/**
 * A post from someone followed here. If it links to a recipe page on their
 * own server, the recipe is read from that page (its schema.org JSON-LD)
 * and kept; other posts (say a Mastodon toot) are ignored.
 */
export async function ingestNote(
  db: Db,
  config: Config,
  note: Note,
  actorUri: string,
): Promise<boolean> {
  if (!note.id || !followedHere(db, actorUri)) return false;
  // Only their own posts, linking to their own server.
  if (note.attributionId && note.attributionId.href !== actorUri) return false;
  const page = linkHref(note.url);
  if (!page || page.origin !== new URL(actorUri).origin) return false;
  let found;
  try {
    found = await importRecipeFromUrl(page.href, {
      allowPrivate: config.allowPrivateImports,
    });
  } catch {
    return false;
  }
  if (!found.found || !found.recipe) return false;
  const r = found.recipe;
  const values = {
    actorUri,
    url: page.href,
    title: r.title.slice(0, 200),
    description: r.description?.slice(0, 5000) ?? null,
    imageUrl: found.imageUrl,
    servings: r.servings ?? null,
    prepMinutes: r.prepMinutes ?? null,
    cookMinutes: r.cookMinutes ?? null,
    cuisine: r.cuisine ?? null,
    tags: (r.tags ?? []).slice(0, 30),
    ingredients: r.ingredients.slice(0, 200),
    steps: r.steps.slice(0, 200),
    publishedAt: note.published
      ? new Date(note.published.epochMilliseconds)
      : new Date(),
    updatedAt: new Date(),
  };
  db.insert(schema.remoteRecipe)
    .values({ uri: note.id.href, ...values })
    .onConflictDoUpdate({
      target: schema.remoteRecipe.uri,
      // Keep its place in the feed; take the new content.
      set: { ...values, publishedAt: undefined },
    })
    .run();
  return true;
}

export function forgetRemoteRecipe(db: Db, uri: string, actorUri: string) {
  db.delete(schema.remoteRecipe)
    .where(
      and(
        eq(schema.remoteRecipe.uri, uri),
        eq(schema.remoteRecipe.actorUri, actorUri),
      ),
    )
    .run();
}
