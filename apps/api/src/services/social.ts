import {
  type SQL,
  and,
  asc,
  count,
  desc,
  eq,
  inArray,
  lt,
  ne,
  or,
  sql,
} from 'drizzle-orm';
import { type Db, schema } from '@opencook/db';
import { feedCursor, parseCookRef, parseFeedCursor } from '@opencook/domain';
import {
  type Cook,
  type CookMatch,
  type CookProfile,
  type FeedPage,
  type FeedQuery,
  type FollowState,
  type RecipeSummary,
  type RemoteCook,
  feedQuerySchema,
} from '@opencook/schemas';
import { HttpError, notFound } from './errors.js';
import { imageUrl } from './images.js';
import { type Viewer, lastCooked } from './recipes.js';

// Only public recipes ever appear on profiles and in feeds; unlisted and
// private ones never do, whoever is asking.
const isPublic = eq(schema.recipe.visibility, 'public');

/** Accepted follows between people here. Remote follows come with federation. */
const accepted = eq(schema.follow.status, 'accepted');

const recipeColumns = {
  recipe: schema.recipe,
  ownerName: schema.user.name,
};

type RecipeRow = {
  recipe: typeof schema.recipe.$inferSelect;
  ownerName: string;
};

function summaries(db: Db, viewer: Viewer, rows: RecipeRow[]): RecipeSummary[] {
  const cooked = lastCooked(
    db,
    viewer.userId,
    rows.map((r) => r.recipe.id),
  );
  return rows.map(({ recipe: r, ownerName }) => ({
    id: r.id,
    title: r.title,
    description: r.description,
    servings: r.servings,
    totalMinutes:
      r.prepMinutes == null && r.cookMinutes == null
        ? null
        : (r.prepMinutes ?? 0) + (r.cookMinutes ?? 0),
    tags: r.tags,
    visibility: r.visibility,
    imageUrl: imageUrl(r.imageId),
    owner: { id: r.ownerId, name: ownerName },
    lastCookedAt: cooked.get(r.id)?.toISOString() ?? null,
    updatedAt: r.updatedAt.toISOString(),
  }));
}

/** A cook on this instance, by id ("me" for the viewer). */
function findCook(db: Db, viewer: Viewer, ref: string) {
  const id = ref === 'me' ? viewer.userId : ref;
  const target = parseCookRef(id);
  if (target.kind !== 'local') {
    throw new HttpError(
      422,
      "Following cooks on other servers isn't possible yet.",
    );
  }
  const row = db
    .select({
      id: schema.user.id,
      name: schema.user.name,
      bio: schema.user.bio,
      isAnonymous: schema.user.isAnonymous,
    })
    .from(schema.user)
    .where(eq(schema.user.id, target.id))
    .get();
  // Guests have no public profile: only they see theirs.
  if (!row || (row.isAnonymous && row.id !== viewer.userId)) {
    throw notFound('Cook not found');
  }
  const { isAnonymous: _guest, ...cook } = row;
  return cook;
}

function isFollowing(db: Db, followerId: string, followeeId: string) {
  return !!db
    .select({ id: schema.follow.id })
    .from(schema.follow)
    .where(
      and(
        eq(schema.follow.followerId, followerId),
        eq(schema.follow.followeeId, followeeId),
        accepted,
      ),
    )
    .get();
}

function followerCount(db: Db, userId: string) {
  const [row] = db
    .select({ n: count() })
    .from(schema.follow)
    .where(and(eq(schema.follow.followeeId, userId), accepted))
    .all();
  return row?.n ?? 0;
}

function followingCount(db: Db, userId: string) {
  const [row] = db
    .select({ n: count() })
    .from(schema.follow)
    .where(and(eq(schema.follow.followerId, userId), accepted))
    .all();
  return row?.n ?? 0;
}

/** `%` and `_` typed into a search mean themselves. */
function likeAny(text: string) {
  return `%${text.toLowerCase().replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

/**
 * Cooks on this server whose name or username has every word typed ("dan
 * lop" finds Danica Lopez). "@dan" and "@dan@this-server" look for that
 * username. Anyone signed in here can find anyone here who hasn't turned
 * that off (user.findable); only public recipes are ever counted.
 */
export function searchCooks(
  db: Db,
  viewer: Viewer,
  q: string,
  localHost: string,
): CookMatch[] {
  let text = q.trim();
  const handle = text.match(/^@?([^@\s]+)@([^@\s]+)$/);
  if (handle && handle[2].toLowerCase() === localHost.toLowerCase()) {
    text = handle[1];
  }
  text = text.replace(/^@/, '');
  const words = text.split(/\s+/).filter(Boolean).slice(0, 5);
  if (!words.length) return [];
  const rows = db
    .select({
      id: schema.user.id,
      name: schema.user.name,
      bio: schema.user.bio,
      username: schema.user.username,
    })
    .from(schema.user)
    .where(
      and(
        ne(schema.user.id, viewer.userId),
        eq(schema.user.findable, true),
        ...words.map(
          (w) =>
            sql`(lower(${schema.user.name}) like ${likeAny(w)} escape '\\' or lower(coalesce(${schema.user.username}, '')) like ${likeAny(w)} escape '\\')`,
        ),
      ),
    )
    .orderBy(asc(schema.user.name))
    .limit(20)
    .all();
  return withCounts(db, viewer, rows);
}

type CookRow = Pick<CookMatch, 'id' | 'name' | 'bio' | 'username'>;

/** Adds each cook's public recipe count and whether the viewer follows them. */
function withCounts(db: Db, viewer: Viewer, rows: CookRow[]): CookMatch[] {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const recipes = new Map(
    db
      .select({ id: schema.recipe.ownerId, n: count() })
      .from(schema.recipe)
      .where(and(inArray(schema.recipe.ownerId, ids), isPublic))
      .groupBy(schema.recipe.ownerId)
      .all()
      .map((r) => [r.id, r.n]),
  );
  const followed = new Set(
    db
      .select({ id: schema.follow.followeeId })
      .from(schema.follow)
      .where(
        and(
          eq(schema.follow.followerId, viewer.userId),
          inArray(schema.follow.followeeId, ids),
          accepted,
        ),
      )
      .all()
      .map((r) => r.id),
  );
  return rows.map((r) => ({
    ...r,
    publicRecipes: recipes.get(r.id) ?? 0,
    followedByMe: followed.has(r.id),
  }));
}

/** A cook's profile: who they are, follow counts and their public recipes. */
export function getCookProfile(
  db: Db,
  viewer: Viewer,
  ref: string,
): CookProfile {
  const cook = findCook(db, viewer, ref);
  const rows = db
    .select(recipeColumns)
    .from(schema.recipe)
    .innerJoin(schema.user, eq(schema.user.id, schema.recipe.ownerId))
    .where(and(eq(schema.recipe.ownerId, cook.id), isPublic))
    .orderBy(desc(schema.recipe.createdAt), desc(schema.recipe.id))
    .limit(100)
    .all();
  const isMe = cook.id === viewer.userId;
  return {
    ...cook,
    followers: followerCount(db, cook.id),
    following: followingCount(db, cook.id),
    isMe,
    followedByMe: !isMe && isFollowing(db, viewer.userId, cook.id),
    followsMe: !isMe && isFollowing(db, cook.id, viewer.userId),
    recipes: summaries(db, viewer, rows),
  };
}

export function followCook(db: Db, viewer: Viewer, ref: string): FollowState {
  const cook = findCook(db, viewer, ref);
  if (cook.id === viewer.userId) {
    throw new HttpError(422, "You can't follow yourself.");
  }
  db.insert(schema.follow)
    .values({ followerId: viewer.userId, followeeId: cook.id })
    .onConflictDoNothing()
    .run();
  return { followedByMe: true, followers: followerCount(db, cook.id) };
}

export function unfollowCook(db: Db, viewer: Viewer, ref: string): FollowState {
  const cook = findCook(db, viewer, ref);
  db.delete(schema.follow)
    .where(
      and(
        eq(schema.follow.followerId, viewer.userId),
        eq(schema.follow.followeeId, cook.id),
      ),
    )
    .run();
  return { followedByMe: false, followers: followerCount(db, cook.id) };
}

/**
 * Who follows the viewer, newest first, here and on other servers. Only
 * ever the viewer's own.
 */
export function listFollowers(db: Db, viewer: Viewer): Cook[] {
  const local = db
    .select({
      id: schema.user.id,
      name: schema.user.name,
      bio: schema.user.bio,
      at: schema.follow.createdAt,
    })
    .from(schema.follow)
    .innerJoin(schema.user, eq(schema.user.id, schema.follow.followerId))
    .where(and(eq(schema.follow.followeeId, viewer.userId), accepted))
    .all()
    .map(({ at, ...cook }) => ({ cook: cook as Cook, at }));
  const remote = db
    .select({
      uri: schema.remoteActor.uri,
      name: schema.remoteActor.name,
      handle: schema.remoteActor.handle,
      url: schema.remoteActor.url,
      at: schema.follow.createdAt,
    })
    .from(schema.follow)
    .innerJoin(
      schema.remoteActor,
      eq(schema.remoteActor.uri, schema.follow.followerActorUri),
    )
    .where(and(eq(schema.follow.followeeId, viewer.userId), accepted))
    .all()
    .map((r) => ({
      cook: {
        id: r.uri,
        name: r.name ?? r.handle ?? new URL(r.uri).host,
        bio: null,
        remote: { handle: r.handle, url: r.url ?? r.uri },
      } as Cook,
      at: r.at,
    }));
  return [...local, ...remote]
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .map((x) => x.cook);
}

/** Who the viewer follows, newest first. */
export function listFollowing(db: Db, viewer: Viewer): CookMatch[] {
  const rows = db
    .select({
      id: schema.user.id,
      name: schema.user.name,
      bio: schema.user.bio,
      username: schema.user.username,
    })
    .from(schema.follow)
    .innerJoin(schema.user, eq(schema.user.id, schema.follow.followeeId))
    .where(and(eq(schema.follow.followerId, viewer.userId), accepted))
    .orderBy(desc(schema.follow.createdAt))
    .all();
  return withCounts(db, viewer, rows);
}

/** Public recipes from the cooks the viewer follows, newest first. */
export function getFeed(
  db: Db,
  viewer: Viewer,
  query: FeedQuery = {},
): FeedPage {
  const q = feedQuerySchema.parse(query);
  const conditions: (SQL | undefined)[] = [
    eq(schema.follow.followerId, viewer.userId),
    accepted,
    isPublic,
  ];
  if (q.before !== undefined) {
    const cursor = parseFeedCursor(q.before);
    if (!cursor) throw new HttpError(422, 'That page of the feed is unknown.');
    const at = new Date(cursor.at);
    conditions.push(
      or(
        lt(schema.recipe.createdAt, at),
        and(eq(schema.recipe.createdAt, at), lt(schema.recipe.id, cursor.id)),
      ),
    );
  }
  const local = db
    .select(recipeColumns)
    .from(schema.follow)
    .innerJoin(
      schema.recipe,
      eq(schema.recipe.ownerId, schema.follow.followeeId),
    )
    .innerJoin(schema.user, eq(schema.user.id, schema.recipe.ownerId))
    .where(and(...conditions))
    .orderBy(desc(schema.recipe.createdAt), desc(schema.recipe.id))
    .limit(q.limit + 1)
    .all();

  // Recipes from cooks on other servers the viewer follows.
  const remoteConditions: (SQL | undefined)[] = [
    eq(schema.follow.followerId, viewer.userId),
    accepted,
  ];
  if (q.before !== undefined) {
    const cursor = parseFeedCursor(q.before) as { at: number; id: string };
    const at = new Date(cursor.at);
    remoteConditions.push(
      or(
        lt(schema.remoteRecipe.publishedAt, at),
        and(
          eq(schema.remoteRecipe.publishedAt, at),
          lt(schema.remoteRecipe.id, cursor.id),
        ),
      ),
    );
  }
  const remote = db
    .select({ recipe: schema.remoteRecipe, actor: schema.remoteActor })
    .from(schema.follow)
    .innerJoin(
      schema.remoteRecipe,
      eq(schema.remoteRecipe.actorUri, schema.follow.followeeActorUri),
    )
    .innerJoin(
      schema.remoteActor,
      eq(schema.remoteActor.uri, schema.remoteRecipe.actorUri),
    )
    .where(and(...remoteConditions))
    .orderBy(
      desc(schema.remoteRecipe.publishedAt),
      desc(schema.remoteRecipe.id),
    )
    .limit(q.limit + 1)
    .all();

  type Entry = { at: Date; id: string; summary: () => RecipeSummary };
  const localSummaries = summaries(db, viewer, local);
  const entries: Entry[] = [
    ...local.map((row, i) => ({
      at: row.recipe.createdAt,
      id: row.recipe.id,
      summary: () => localSummaries[i],
    })),
    ...remote.map(({ recipe: r, actor }) => ({
      at: r.publishedAt,
      id: r.id,
      summary: () => remoteSummary(r, actor),
    })),
  ].sort((a, b) => b.at.getTime() - a.at.getTime() || (a.id < b.id ? 1 : -1));
  const page = entries.slice(0, q.limit);
  const last = page.at(-1);
  return {
    recipes: page.map((e) => e.summary()),
    next:
      entries.length > q.limit && last ? feedCursor(last.at, last.id) : null,
  };
}

type RemoteRecipeRow = typeof schema.remoteRecipe.$inferSelect;
type RemoteActorRow = typeof schema.remoteActor.$inferSelect;

const actorName = (a: RemoteActorRow) =>
  a.name ?? a.handle ?? new URL(a.uri).host;

/** A recipe from another server, as it's listed here (open at /remote/:id). */
function remoteSummary(
  r: RemoteRecipeRow,
  actor: RemoteActorRow,
): RecipeSummary {
  return {
    id: r.id,
    title: r.title,
    description: r.description,
    servings: r.servings ?? 4,
    totalMinutes:
      r.prepMinutes == null && r.cookMinutes == null
        ? null
        : (r.prepMinutes ?? 0) + (r.cookMinutes ?? 0),
    tags: r.tags,
    visibility: 'public',
    imageUrl: r.imageUrl,
    owner: { id: actor.uri, name: actorName(actor) },
    lastCookedAt: null,
    updatedAt: r.updatedAt.toISOString(),
    remote: { handle: actor.handle, url: r.url },
  };
}

const searchWords = (q: string) =>
  q.trim().replace(/^@/, '').split(/\s+/).filter(Boolean).slice(0, 5);

/**
 * Recipes from other servers that this server knows: those posted by cooks
 * someone here follows. Every word typed has to be in the title,
 * description or tags. ActivityPub has no shared search, so this is as far
 * as a search reaches.
 */
export function searchRemoteRecipes(db: Db, q: string): RecipeSummary[] {
  const words = searchWords(q);
  if (!words.length) return [];
  return db
    .select({ recipe: schema.remoteRecipe, actor: schema.remoteActor })
    .from(schema.remoteRecipe)
    .innerJoin(
      schema.remoteActor,
      eq(schema.remoteActor.uri, schema.remoteRecipe.actorUri),
    )
    .where(
      and(
        ...words.map(
          (w) =>
            sql`lower(${schema.remoteRecipe.title} || ' ' || coalesce(${schema.remoteRecipe.description}, '') || ' ' || ${schema.remoteRecipe.tags}) like ${likeAny(w)} escape '\\'`,
        ),
      ),
    )
    .orderBy(desc(schema.remoteRecipe.publishedAt))
    .limit(20)
    .all()
    .map(({ recipe, actor }) => remoteSummary(recipe, actor));
}

/**
 * Cooks on other servers that someone here follows, by name or handle.
 * Only followed cooks are searched: who follows people here stays private.
 */
export function searchKnownRemoteCooks(
  db: Db,
  viewer: Viewer,
  q: string,
): RemoteCook[] {
  const words = searchWords(q);
  if (!words.length) return [];
  const followedHere = db
    .select({ uri: schema.follow.followeeActorUri })
    .from(schema.follow)
    .where(accepted);
  const actors = db
    .select()
    .from(schema.remoteActor)
    .where(
      and(
        inArray(schema.remoteActor.uri, followedHere),
        ...words.map(
          (w) =>
            sql`(lower(coalesce(${schema.remoteActor.name}, '')) like ${likeAny(w)} escape '\\' or lower(coalesce(${schema.remoteActor.handle}, '')) like ${likeAny(w)} escape '\\')`,
        ),
      ),
    )
    .orderBy(asc(schema.remoteActor.name))
    .limit(20)
    .all();
  if (!actors.length) return [];
  const mine = new Map(
    db
      .select({
        uri: schema.follow.followeeActorUri,
        status: schema.follow.status,
      })
      .from(schema.follow)
      .where(
        and(
          eq(schema.follow.followerId, viewer.userId),
          inArray(
            schema.follow.followeeActorUri,
            actors.map((a) => a.uri),
          ),
        ),
      )
      .all()
      .map((r) => [r.uri, r.status]),
  );
  return actors.map((a) => ({
    uri: a.uri,
    name: actorName(a),
    handle: a.handle,
    url: a.url,
    summary: null,
    status: mine.get(a.uri) ?? null,
  }));
}
