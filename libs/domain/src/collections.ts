/**
 * Ordering and covers for collections of recipes. A collection keeps its
 * recipes in the order its owner chose; new ones go at the end.
 */

/**
 * The new order after someone asks for `requested`: those ids first, in that
 * order, then any of `current` they didn't mention, in their old order (for
 * example a recipe the person can't see any more). Ids that aren't in the
 * collection, and repeats, are ignored.
 */
export function reorder(
  current: readonly string[],
  requested: readonly string[],
): string[] {
  const inCollection = new Set(current);
  const placed = new Set<string>();
  for (const id of requested) {
    if (inCollection.has(id)) placed.add(id);
  }
  return [...placed, ...current.filter((id) => !placed.has(id))];
}

/**
 * Moves one id up (negative) or down (positive) by `offset` places, stopping
 * at either end. Unknown ids leave the order as it was.
 */
export function moveBy(
  ids: readonly string[],
  id: string,
  offset: number,
): string[] {
  const from = ids.indexOf(id);
  if (from < 0) return [...ids];
  const to = Math.min(Math.max(from + offset, 0), ids.length - 1);
  const next = [...ids];
  next.splice(from, 1);
  next.splice(to, 0, id);
  return next;
}

/** The recipe whose picture a collection shows: the first with a photo, else the first. */
export function coverRecipe<T extends { imageUrl: string | null }>(
  recipes: readonly T[],
): T | null {
  return recipes.find((r) => r.imageUrl) ?? recipes[0] ?? null;
}

/** Whether two collection names are the same, ignoring case and spacing. */
export function sameCollectionName(a: string, b: string): boolean {
  const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
  return norm(a) === norm(b);
}
