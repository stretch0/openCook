import { and, asc, eq } from 'drizzle-orm';
import { type Db, schema } from '@opencook/db';
import {
  AISLE_NAMES,
  type CustomSection,
  aisleOrder,
  cleanSectionName,
  orderedSections,
  sectionNameTaken,
} from '@opencook/domain';
import type { Section, Shop, ShopRef, Shops } from '@opencook/schemas';
import { HttpError, notFound } from './errors.js';
import { listChanged } from './events.js';

type Viewer = { userId: string; householdId: string };
type ShopRow = typeof schema.shop.$inferSelect;

const MAX_SECTIONS = 30;
const MAX_SHOPS = 20;

/**
 * Sections and shops change how every list in the household is sorted, so
 * open lists refetch (over the same live updates as list edits).
 */
export function sectionsChanged(
  db: Db,
  householdId: string,
  by: string | null,
) {
  for (const l of db
    .select({ id: schema.shoppingList.id })
    .from(schema.shoppingList)
    .where(eq(schema.shoppingList.householdId, householdId))
    .all())
    listChanged(l.id, by);
}

/** The household's own sections, oldest first. */
export function customSections(db: Db, householdId: string): CustomSection[] {
  return db
    .select({
      key: schema.householdSection.id,
      name: schema.householdSection.name,
    })
    .from(schema.householdSection)
    .where(eq(schema.householdSection.householdId, householdId))
    .orderBy(asc(schema.householdSection.createdAt))
    .all();
}

/** Whether a section key is built in, one of the household's, or unknown. */
export function sectionKind(
  db: Db,
  householdId: string,
  key: string,
): 'built-in' | 'custom' | null {
  if (AISLE_NAMES[key]) return 'built-in';
  return customSections(db, householdId).some((s) => s.key === key)
    ? 'custom'
    : null;
}

function ownSection(db: Db, householdId: string, key: string) {
  const row = db
    .select()
    .from(schema.householdSection)
    .where(
      and(
        eq(schema.householdSection.id, key),
        eq(schema.householdSection.householdId, householdId),
      ),
    )
    .get();
  if (!row) throw notFound('Section not found');
  return row;
}

function checkSectionName(
  db: Db,
  householdId: string,
  name: string,
  except?: string,
) {
  const clean = cleanSectionName(name);
  if (sectionNameTaken(clean, customSections(db, householdId), except))
    throw new HttpError(422, `There's already a section called “${clean}”.`);
  return clean;
}

export function addSection(db: Db, viewer: Viewer, name: string): Section {
  if (customSections(db, viewer.householdId).length >= MAX_SECTIONS)
    throw new HttpError(422, `You can have up to ${MAX_SECTIONS} sections.`);
  const clean = checkSectionName(db, viewer.householdId, name);
  const [row] = db
    .insert(schema.householdSection)
    .values({ householdId: viewer.householdId, name: clean })
    .returning()
    .all();
  sectionsChanged(db, viewer.householdId, viewer.userId);
  return { key: row.id, name: row.name, custom: true };
}

export function renameSection(
  db: Db,
  viewer: Viewer,
  key: string,
  name: string,
): Section {
  ownSection(db, viewer.householdId, key);
  const clean = checkSectionName(db, viewer.householdId, name, key);
  db.update(schema.householdSection)
    .set({ name: clean })
    .where(eq(schema.householdSection.id, key))
    .run();
  sectionsChanged(db, viewer.householdId, viewer.userId);
  return { key, name: clean, custom: true };
}

/**
 * Removes one of the household's sections. Items moved into it go back to
 * their usual section. (Moves into a custom section are always kept as a
 * household preference, never on the item itself, so forgetting them is
 * enough.)
 */
export function removeSection(db: Db, viewer: Viewer, key: string) {
  ownSection(db, viewer.householdId, key);
  db.transaction((tx) => {
    tx.delete(schema.householdItemPreference)
      .where(
        and(
          eq(schema.householdItemPreference.householdId, viewer.householdId),
          eq(schema.householdItemPreference.category, key),
        ),
      )
      .run();
    tx.delete(schema.householdSection)
      .where(eq(schema.householdSection.id, key))
      .run();
  });
  sectionsChanged(db, viewer.householdId, viewer.userId);
}

/** The household's usual order, as saved (may be partial or empty). */
function usualOrder(db: Db, householdId: string): string[] | null {
  return (
    db
      .select({ order: schema.household.aisleOrder })
      .from(schema.household)
      .where(eq(schema.household.id, householdId))
      .get()?.order ?? null
  );
}

function householdShops(db: Db, householdId: string): ShopRow[] {
  return db
    .select()
    .from(schema.shop)
    .where(eq(schema.shop.householdId, householdId))
    .orderBy(asc(schema.shop.createdAt))
    .all();
}

function ownShop(db: Db, householdId: string, shopId: string): ShopRow {
  const row = db
    .select()
    .from(schema.shop)
    .where(
      and(eq(schema.shop.id, shopId), eq(schema.shop.householdId, householdId)),
    )
    .get();
  if (!row) throw notFound('Shop not found');
  return row;
}

/** The shop this person picked, if it's one of their household's. */
function chosenShop(db: Db, viewer: Viewer): ShopRow | undefined {
  return db
    .select({ shop: schema.shop })
    .from(schema.shopChoice)
    .innerJoin(schema.shop, eq(schema.shop.id, schema.shopChoice.shopId))
    .where(
      and(
        eq(schema.shopChoice.userId, viewer.userId),
        eq(schema.shop.householdId, viewer.householdId),
      ),
    )
    .get()?.shop;
}

function toShop(row: ShopRow, custom: CustomSection[]): Shop {
  return {
    id: row.id,
    name: row.name,
    order: aisleOrder(
      row.aisleOrder,
      custom.map((s) => s.key),
    ),
  };
}

export function listShops(db: Db, viewer: Viewer): Shops {
  const custom = customSections(db, viewer.householdId);
  return {
    shops: householdShops(db, viewer.householdId).map((s) => toShop(s, custom)),
    currentShopId: chosenShop(db, viewer)?.id ?? null,
  };
}

function checkShopName(
  db: Db,
  householdId: string,
  name: string,
  except?: string,
) {
  const clean = cleanSectionName(name);
  if (
    householdShops(db, householdId).some(
      (s) => s.id !== except && s.name.toLowerCase() === clean.toLowerCase(),
    )
  )
    throw new HttpError(422, `There's already a shop called “${clean}”.`);
  return clean;
}

/**
 * Adds a shop. It starts with the household's usual order, and the person
 * adding it is now shopping there.
 */
export function addShop(db: Db, viewer: Viewer, name: string): Shop {
  if (householdShops(db, viewer.householdId).length >= MAX_SHOPS)
    throw new HttpError(422, `You can have up to ${MAX_SHOPS} shops.`);
  const clean = checkShopName(db, viewer.householdId, name);
  const custom = customSections(db, viewer.householdId);
  const [row] = db
    .insert(schema.shop)
    .values({
      householdId: viewer.householdId,
      name: clean,
      aisleOrder: aisleOrder(
        usualOrder(db, viewer.householdId),
        custom.map((s) => s.key),
      ),
    })
    .returning()
    .all();
  choose(db, viewer.userId, row.id);
  sectionsChanged(db, viewer.householdId, viewer.userId);
  return toShop(row, custom);
}

export function updateShop(
  db: Db,
  viewer: Viewer,
  shopId: string,
  patch: { name?: string; order?: string[] },
): Shop {
  ownShop(db, viewer.householdId, shopId);
  const custom = customSections(db, viewer.householdId);
  db.update(schema.shop)
    .set({
      ...(patch.name !== undefined
        ? { name: checkShopName(db, viewer.householdId, patch.name, shopId) }
        : {}),
      ...(patch.order !== undefined
        ? {
            aisleOrder: aisleOrder(
              patch.order,
              custom.map((s) => s.key),
            ),
          }
        : {}),
    })
    .where(eq(schema.shop.id, shopId))
    .run();
  sectionsChanged(db, viewer.householdId, viewer.userId);
  return toShop(ownShop(db, viewer.householdId, shopId), custom);
}

/** Removes a shop; anyone shopping there goes back to the usual order. */
export function removeShop(db: Db, viewer: Viewer, shopId: string) {
  ownShop(db, viewer.householdId, shopId);
  db.delete(schema.shop).where(eq(schema.shop.id, shopId)).run();
  sectionsChanged(db, viewer.householdId, viewer.userId);
}

function choose(db: Db, userId: string, shopId: string | null) {
  if (!shopId) {
    db.delete(schema.shopChoice)
      .where(eq(schema.shopChoice.userId, userId))
      .run();
    return;
  }
  db.insert(schema.shopChoice)
    .values({ userId, shopId })
    .onConflictDoUpdate({
      target: schema.shopChoice.userId,
      set: { shopId, updatedAt: new Date() },
    })
    .run();
}

/**
 * Picks the shop this person is shopping at, for them only: people in a
 * household often shop at different places. Null is the usual order.
 */
export function pickShop(db: Db, viewer: Viewer, shopId: string | null): Shops {
  if (shopId) ownShop(db, viewer.householdId, shopId);
  choose(db, viewer.userId, shopId);
  sectionsChanged(db, viewer.householdId, viewer.userId);
  return listShops(db, viewer);
}

/**
 * How lists are sorted for this person: their shop's order (or the
 * household's usual one), every section named, and the shops to pick from.
 */
export function shopView(
  db: Db,
  viewer: Viewer,
): {
  aisleOrder: string[];
  sections: Section[];
  shop: ShopRef | null;
  shops: ShopRef[];
} {
  const custom = customSections(db, viewer.householdId);
  const shop = chosenShop(db, viewer);
  const sections = orderedSections(
    shop ? shop.aisleOrder : usualOrder(db, viewer.householdId),
    custom,
  );
  return {
    aisleOrder: sections.map((s) => s.key),
    sections,
    shop: shop ? { id: shop.id, name: shop.name } : null,
    shops: householdShops(db, viewer.householdId).map((s) => ({
      id: s.id,
      name: s.name,
    })),
  };
}
