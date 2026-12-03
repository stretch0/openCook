import { randomUUID } from 'node:crypto';
import { and, asc, eq, inArray, isNotNull, isNull } from 'drizzle-orm';
import { type Db, schema } from '@opencook/db';
import {
  combineAmounts,
  compoundParts,
  normalItemKey,
  parseIngredientLine,
  splitCompoundIngredient,
  splitLeadingPreparation,
} from '@opencook/domain';
import { householdOf, householdRecipeIds } from './households.js';
import {
  knownItemCheck,
  mergeItems,
  previewItems,
  resolveItems,
} from './items.js';

type IngredientRow = typeof schema.recipeIngredient.$inferSelect;

/**
 * Brings saved ingredients and items up to date with how openCook now reads
 * ingredient lines, so the shopping list adds up things written differently
 * ("thumb-size piece fresh ginger" and "ginger, grated" are both ginger).
 *
 * Safe to run on every start: it only touches ingredients whose name still
 * came from their original line (never ones someone typed in by hand), and
 * a second run finds nothing left to change.
 */
export function tidyIngredients(db: Db) {
  const ingredients = reparseIngredients(db);
  const items = mergeRenamedItems(db);
  const lines = combineDuplicateLines(db);
  return { ingredients, items, lines };
}

/** Re-reads ingredient lines that the parser now understands better. */
function reparseIngredients(db: Db): number {
  const rows = db
    .select()
    .from(schema.recipeIngredient)
    .where(isNotNull(schema.recipeIngredient.rawText))
    .all();
  const changedRecipes = new Set<string>();
  const fresh = new Map<string, ReturnType<typeof parseIngredientLine>>();
  for (const row of rows) {
    const raw = row.rawText as string;
    // A name someone changed by hand isn't in the line any more: leave it.
    if (!raw.toLowerCase().includes(row.name.toLowerCase())) continue;
    const parsed = parseIngredientLine(raw);
    if (parsed.name === row.name) continue;
    // Already split from "salt and pepper" into its own ingredient.
    const halves = compoundParts(parsed.name)?.map(
      (p) => splitLeadingPreparation(p).name,
    );
    if (halves?.includes(row.name)) continue;
    fresh.set(`${row.recipeId}/${row.id}`, parsed);
    changedRecipes.add(row.recipeId);
  }
  if (!changedRecipes.size) return 0;

  const owners = new Map(
    db
      .select({ id: schema.recipe.id, ownerId: schema.recipe.ownerId })
      .from(schema.recipe)
      .where(inArray(schema.recipe.id, [...changedRecipes]))
      .all()
      .map((r) => [r.id, r.ownerId]),
  );
  const known = new Map<string, (name: string) => boolean>();
  let changed = 0;
  for (const recipeId of changedRecipes) {
    const ownerId = owners.get(recipeId);
    if (!ownerId) continue;
    const householdId = householdOf(db, ownerId);
    let isKnown = known.get(householdId);
    if (!isKnown) {
      isKnown = knownItemCheck(db, householdId);
      known.set(householdId, isKnown);
    }
    const current = db
      .select()
      .from(schema.recipeIngredient)
      .where(eq(schema.recipeIngredient.recipeId, recipeId))
      .orderBy(asc(schema.recipeIngredient.position))
      .all();
    const used = new Set(current.map((r) => r.id));
    const next: IngredientRow[] = current.flatMap((row) => {
      const parsed = fresh.get(`${recipeId}/${row.id}`);
      if (!parsed) return [row];
      changed++;
      return splitCompoundIngredient(parsed, isKnown).map((p, n) => {
        let id = row.id;
        if (n > 0) {
          do id = randomUUID().slice(0, 8);
          while (used.has(id));
          used.add(id);
        }
        return {
          ...row,
          id,
          quantity: p.quantity,
          quantityMax: p.quantityMax,
          unit: p.unit,
          name: p.name,
          preparation: p.preparation,
          note: p.note,
          optional: p.optional,
          scaling: p.scaling,
        };
      });
    });
    const items = resolveItems(
      db,
      householdId,
      next.map((r) => r.name),
    );
    db.transaction((tx) => {
      tx.delete(schema.recipeIngredient)
        .where(eq(schema.recipeIngredient.recipeId, recipeId))
        .run();
      tx.insert(schema.recipeIngredient)
        .values(
          next.map((r, position) => ({
            ...r,
            position,
            itemId: items[position]?.item.id ?? r.itemId,
          })),
        )
        .run();
    });
  }
  return changed;
}

/**
 * Household items whose name now reads as another item ("Thumb-size piece
 * fresh ginger" → Ginger) are merged into it, so list lines and purchase
 * history move across and the old name keeps working as an alias.
 */
function mergeRenamedItems(db: Db): number {
  const own = db
    .select()
    .from(schema.item)
    .where(isNotNull(schema.item.householdId))
    .all();
  let merged = 0;
  const recipeIds = new Map<string, string[]>();
  for (const item of own) {
    const householdId = item.householdId as string;
    const name = parseIngredientLine(item.name).name;
    const key = normalItemKey(name);
    if (!key || key === item.normalKey) continue;
    const match = previewItems(db, householdId, [name])[0]?.item?.id;
    if (!match || match === item.id) continue;
    if (!recipeIds.has(householdId))
      recipeIds.set(householdId, householdRecipeIds(db, householdId));
    mergeItems(
      db,
      householdId,
      item.id,
      match,
      recipeIds.get(householdId) as string[],
    );
    merged++;
  }
  return merged;
}

/**
 * Two lines for the same item on one list (left by a merge) become one,
 * when their amounts can be added up.
 */
function combineDuplicateLines(db: Db): number {
  const lines = db
    .select()
    .from(schema.shoppingListItem)
    .where(
      and(
        isNull(schema.shoppingListItem.checkedAt),
        isNotNull(schema.shoppingListItem.itemId),
      ),
    )
    .orderBy(asc(schema.shoppingListItem.createdAt))
    .all();
  const kept = new Map<string, (typeof lines)[number][]>();
  let combined = 0;
  db.transaction((tx) => {
    for (const line of lines) {
      const key = `${line.listId}/${line.itemId}`;
      const earlier = kept.get(key) ?? [];
      let into: (typeof lines)[number] | undefined;
      let amount: ReturnType<typeof combineAmounts> = null;
      for (const e of earlier) {
        amount = combineAmounts(e, line);
        if (amount) {
          into = e;
          break;
        }
      }
      if (!into || !amount) {
        kept.set(key, [...earlier, line]);
        continue;
      }
      const sources = [...into.sources];
      for (const s of line.sources) {
        if (!sources.some((x) => x.recipeId === s.recipeId)) sources.push(s);
      }
      tx.update(schema.shoppingListItem)
        .set({
          quantity: amount.quantity,
          unit: amount.unit,
          sources,
          note: into.note ?? line.note,
        })
        .where(eq(schema.shoppingListItem.id, into.id))
        .run();
      tx.delete(schema.shoppingListItem)
        .where(eq(schema.shoppingListItem.id, line.id))
        .run();
      Object.assign(into, { ...amount, sources });
      combined++;
    }
  });
  return combined;
}
