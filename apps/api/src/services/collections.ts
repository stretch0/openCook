import { and, asc, eq, inArray, max, ne, or, sql } from 'drizzle-orm';
import { type Db, schema } from '@opencook/db';
import { coverRecipe, reorder, sameCollectionName } from '@opencook/domain';
import {
  type Collection,
  type CollectionSummary,
  type RecipeSummary,
  collectionNameSchema,
  createCollectionSchema,
} from '@opencook/schemas';
import { HttpError, notFound } from './errors.js';
import { imageUrl } from './images.js';
import { type Viewer, getRecipe } from './recipes.js';

type CollectionRow = typeof schema.collection.$inferSelect;

/**
 * Recipes the viewer can open: their own, their household's, and anyone's
 * shared by link or public (the same rule as opening a recipe). A recipe that
 * stops being visible, say after leaving a household, drops out of their
 * collections without being removed.
 */
function canSee(db: Db, viewer: Viewer) {
  return or(
    eq(schema.recipe.ownerId, viewer.userId),
    ne(schema.recipe.visibility, 'private'),
    inArray(
      schema.recipe.ownerId,
      db
        .select({ id: schema.householdMember.userId })
        .from(schema.householdMember)
        .where(eq(schema.householdMember.householdId, viewer.householdId)),
    ),
  );
}

function loadOwned(db: Db, viewer: Viewer, id: string): CollectionRow {
  const row = db
    .select()
    .from(schema.collection)
    .where(
      and(
        eq(schema.collection.id, id),
        eq(schema.collection.ownerId, viewer.userId),
      ),
    )
    .get();
  if (!row) throw notFound('Collection not found');
  return row;
}

function checkName(db: Db, viewer: Viewer, name: string, except?: string) {
  const taken = db
    .select({ id: schema.collection.id, name: schema.collection.name })
    .from(schema.collection)
    .where(eq(schema.collection.ownerId, viewer.userId))
    .all()
    .find((c) => c.id !== except && sameCollectionName(c.name, name));
  if (taken) {
    throw new HttpError(
      409,
      `You already have a collection called “${taken.name}”.`,
      {
        id: taken.id,
      },
    );
  }
}

/** The visible recipes in some collections, each in its owner's order. */
function recipesIn(db: Db, viewer: Viewer, collectionIds: string[]) {
  const out = new Map<string, RecipeSummary[]>();
  if (!collectionIds.length) return out;
  const rows = db
    .select({
      collectionId: schema.collectionRecipe.collectionId,
      recipe: schema.recipe,
      ownerName: schema.user.name,
    })
    .from(schema.collectionRecipe)
    .innerJoin(
      schema.recipe,
      eq(schema.recipe.id, schema.collectionRecipe.recipeId),
    )
    .innerJoin(schema.user, eq(schema.user.id, schema.recipe.ownerId))
    .where(
      and(
        inArray(schema.collectionRecipe.collectionId, collectionIds),
        canSee(db, viewer),
      ),
    )
    .orderBy(asc(schema.collectionRecipe.position))
    .all();
  const cooked = lastCooked(
    db,
    viewer.userId,
    rows.map((r) => r.recipe.id),
  );
  for (const { collectionId, recipe: r, ownerName } of rows) {
    const list = out.get(collectionId) ?? [];
    list.push({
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
    });
    out.set(collectionId, list);
  }
  return out;
}

function lastCooked(db: Db, userId: string, recipeIds: string[]) {
  if (!recipeIds.length) return new Map<string, Date>();
  const rows = db
    .select({
      recipeId: schema.cookLog.recipeId,
      at: max(schema.cookLog.cookedAt),
    })
    .from(schema.cookLog)
    .where(
      and(
        eq(schema.cookLog.userId, userId),
        inArray(schema.cookLog.recipeId, [...new Set(recipeIds)]),
      ),
    )
    .groupBy(schema.cookLog.recipeId)
    .all();
  return new Map(
    rows.filter((r) => r.at).map((r) => [r.recipeId, r.at as Date]),
  );
}

/** The viewer's collections, by name, each with its cover. */
export function listCollections(
  db: Db,
  viewer: Viewer,
  { recipe }: { recipe?: string } = {},
): CollectionSummary[] {
  const rows = db
    .select()
    .from(schema.collection)
    .where(eq(schema.collection.ownerId, viewer.userId))
    .orderBy(sql`lower(${schema.collection.name})`)
    .all();
  const recipes = recipesIn(
    db,
    viewer,
    rows.map((c) => c.id),
  );
  return rows.map((c) => {
    const list = recipes.get(c.id) ?? [];
    const cover = coverRecipe(list);
    return {
      id: c.id,
      name: c.name,
      recipeCount: list.length,
      cover: cover
        ? {
            recipeId: cover.id,
            title: cover.title,
            tags: cover.tags,
            imageUrl: cover.imageUrl,
          }
        : null,
      ...(recipe ? { hasRecipe: list.some((r) => r.id === recipe) } : {}),
      updatedAt: c.updatedAt.toISOString(),
    };
  });
}

export function getCollection(db: Db, viewer: Viewer, id: string): Collection {
  const c = loadOwned(db, viewer, id);
  return {
    id: c.id,
    name: c.name,
    recipes: recipesIn(db, viewer, [c.id]).get(c.id) ?? [],
    updatedAt: c.updatedAt.toISOString(),
  };
}

export function createCollection(
  db: Db,
  viewer: Viewer,
  raw: unknown,
): Collection {
  const input = createCollectionSchema.parse(raw);
  checkName(db, viewer, input.name);
  const recipeIds = [...new Set(input.recipeIds ?? [])];
  // Check them all first, so a bad id doesn't leave half a collection.
  for (const recipeId of recipeIds) getRecipe(db, viewer, recipeId);
  const id = db.transaction((tx) => {
    const [row] = tx
      .insert(schema.collection)
      .values({ ownerId: viewer.userId, name: input.name })
      .returning()
      .all();
    if (recipeIds.length) {
      tx.insert(schema.collectionRecipe)
        .values(
          recipeIds.map((recipeId, position) => ({
            collectionId: row.id,
            recipeId,
            position,
          })),
        )
        .run();
    }
    return row.id;
  });
  return getCollection(db, viewer, id);
}

export function renameCollection(
  db: Db,
  viewer: Viewer,
  id: string,
  rawName: string,
): Collection {
  loadOwned(db, viewer, id);
  const name = collectionNameSchema.parse(rawName);
  checkName(db, viewer, name, id);
  db.update(schema.collection)
    .set({ name })
    .where(eq(schema.collection.id, id))
    .run();
  return getCollection(db, viewer, id);
}

/** Deletes the collection only; its recipes stay where they are. */
export function deleteCollection(db: Db, viewer: Viewer, id: string) {
  loadOwned(db, viewer, id);
  db.delete(schema.collection).where(eq(schema.collection.id, id)).run();
}

/** Adds recipes the viewer can see to the end. Ones already in it stay put. */
export function addToCollection(
  db: Db,
  viewer: Viewer,
  id: string,
  recipeIds: string[],
): Collection {
  loadOwned(db, viewer, id);
  const wanted = [...new Set(recipeIds)];
  for (const recipeId of wanted) getRecipe(db, viewer, recipeId);
  db.transaction((tx) => {
    const existing = tx
      .select({
        recipeId: schema.collectionRecipe.recipeId,
        position: schema.collectionRecipe.position,
      })
      .from(schema.collectionRecipe)
      .where(eq(schema.collectionRecipe.collectionId, id))
      .all();
    const have = new Set(existing.map((e) => e.recipeId));
    let next = Math.max(-1, ...existing.map((e) => e.position)) + 1;
    const added = wanted.filter((r) => !have.has(r));
    if (!added.length) return;
    tx.insert(schema.collectionRecipe)
      .values(
        added.map((recipeId) => ({
          collectionId: id,
          recipeId,
          position: next++,
        })),
      )
      .run();
    touch(tx, id);
  });
  return getCollection(db, viewer, id);
}

/** Takes recipes out of the collection (never deletes the recipes). */
export function removeFromCollection(
  db: Db,
  viewer: Viewer,
  id: string,
  recipeIds: string[],
): Collection {
  loadOwned(db, viewer, id);
  if (recipeIds.length) {
    db.transaction((tx) => {
      tx.delete(schema.collectionRecipe)
        .where(
          and(
            eq(schema.collectionRecipe.collectionId, id),
            inArray(schema.collectionRecipe.recipeId, recipeIds),
          ),
        )
        .run();
      touch(tx, id);
    });
  }
  return getCollection(db, viewer, id);
}

/** Puts the collection's recipes in this order (see `reorder`). */
export function reorderCollection(
  db: Db,
  viewer: Viewer,
  id: string,
  recipeIds: string[],
): Collection {
  loadOwned(db, viewer, id);
  db.transaction((tx) => {
    const current = tx
      .select({ recipeId: schema.collectionRecipe.recipeId })
      .from(schema.collectionRecipe)
      .where(eq(schema.collectionRecipe.collectionId, id))
      .orderBy(asc(schema.collectionRecipe.position))
      .all()
      .map((r) => r.recipeId);
    reorder(current, recipeIds).forEach((recipeId, position) => {
      tx.update(schema.collectionRecipe)
        .set({ position })
        .where(
          and(
            eq(schema.collectionRecipe.collectionId, id),
            eq(schema.collectionRecipe.recipeId, recipeId),
          ),
        )
        .run();
    });
    touch(tx, id);
  });
  return getCollection(db, viewer, id);
}

function touch(
  tx: Parameters<Parameters<Db['transaction']>[0]>[0],
  id: string,
) {
  tx.update(schema.collection)
    .set({ updatedAt: new Date() })
    .where(eq(schema.collection.id, id))
    .run();
}
