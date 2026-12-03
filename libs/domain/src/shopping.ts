import { AISLE_NAMES } from './catalogue.js';
import { cleanName, normalItemKey } from './items.js';
import { bestUnit, compatibleUnits, convert, unitDef } from './units.js';

export type Amount = { quantity: number | null; unit: string | null };

/**
 * Adds two amounts of the same item for a shopping list: 200 g + 1 kg is
 * 1.2 kg, 2 + 3 is 5, "some milk" + 2 l is 2 l. Returns null when they can't
 * be added (2 cans + 400 g), so the list keeps them as separate lines.
 */
export function combineAmounts(a: Amount, b: Amount): Amount | null {
  if (a.quantity === null && b.quantity === null) {
    return a.unit === b.unit || !a.unit || !b.unit
      ? { quantity: null, unit: a.unit ?? b.unit }
      : null;
  }
  if (a.quantity === null)
    return a.unit && a.unit !== b.unit && !compatibleUnits(a.unit, b.unit)
      ? null
      : b;
  if (b.quantity === null)
    return b.unit && b.unit !== a.unit && !compatibleUnits(a.unit, b.unit)
      ? null
      : a;
  if (!compatibleUnits(a.unit, b.unit)) return null;
  if (a.unit === b.unit)
    return { quantity: a.quantity + b.quantity, unit: a.unit };
  // Different units of the same dimension: add in the first, then tidy up.
  const sum =
    a.quantity + convert(b.quantity, b.unit as string, a.unit as string);
  const def = unitDef(a.unit);
  if (!def || def.dimension === 'other') return { quantity: sum, unit: a.unit };
  return bestUnit(sum, a.unit as string);
}

/** The order aisles appear on a list, roughly the walk round a supermarket. */
export const AISLE_ORDER = Object.keys(AISLE_NAMES);

/**
 * A household's own aisle order made complete: unknown names dropped, and
 * any aisle it hasn't placed added at the end in the usual order. `extra`
 * are the keys of the household's own sections: one it hasn't placed goes
 * just before Other when Other comes last, otherwise at the end.
 */
export function aisleOrder(
  custom?: string[] | null,
  extra: readonly string[] = [],
): string[] {
  const valid = new Set([...AISLE_ORDER, ...extra]);
  const known = (custom ?? []).filter(
    (a, i, all) => valid.has(a) && all.indexOf(a) === i,
  );
  const full = [...known, ...AISLE_ORDER.filter((a) => !known.includes(a))];
  const unplaced = extra.filter(
    (a, i) => !full.includes(a) && extra.indexOf(a) === i,
  );
  if (!unplaced.length) return full;
  const at = full[full.length - 1] === 'other' ? full.length - 1 : full.length;
  return [...full.slice(0, at), ...unplaced, ...full.slice(at)];
}

export function aisleRank(
  category: string,
  order: string[] = AISLE_ORDER,
): number {
  const i = order.indexOf(category);
  return i < 0 ? order.length : i;
}

/**
 * Groups list lines by aisle, in the household's order (or the usual one),
 * keeping each group's order. `sections` are the household's own sections;
 * a line in a section that isn't known goes under Other.
 */
export function groupByAisle<T extends { category: string }>(
  items: T[],
  order?: string[] | null,
  sections: readonly { key: string; name: string }[] = [],
): { category: string; name: string; items: T[] }[] {
  const names: Record<string, string> = { ...AISLE_NAMES };
  for (const s of sections) names[s.key] ??= s.name;
  const full = aisleOrder(
    order,
    sections.map((s) => s.key),
  );
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = names[item.category] ? item.category : 'other';
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return [...groups.entries()]
    .sort((x, y) => aisleRank(x[0], full) - aisleRank(y[0], full))
    .map(([category, list]) => ({
      category,
      name: names[category],
      items: list,
    }));
}

/**
 * A sensible aisle for something new, from items already known: "cherry
 * vine tomatoes" goes with tomatoes, "smoked streaky bacon" with bacon. The
 * end of a name usually says what it is, so the last words count first.
 * Falls back to "other".
 */
export function guessCategory(
  name: string,
  known: { keys: string[]; category: string }[],
): string {
  const words = cleanName(name).split(' ').filter(Boolean);
  if (!words.length) return 'other';
  const byKey = new Map<string, string>();
  for (const k of known) {
    if (k.category === 'other') continue;
    for (const key of k.keys) if (!byKey.has(key)) byKey.set(key, k.category);
  }
  // Longest run of words first, and of equal runs the later one, since the
  // end of a name usually says what it is: "tinned tomatoes, chopped" is
  // tinned tomatoes, "fabric softener sheets" is fabric softener.
  for (let len = words.length; len >= 1; len--) {
    for (let start = words.length - len; start >= 0; start--) {
      const phrase = words.slice(start, start + len);
      if (len === 1 && phrase[0].length <= 2) continue;
      const hit = byKey.get(normalItemKey(phrase.join(' ')));
      if (hit) return hit;
    }
  }
  return 'other';
}

/**
 * How long something ticked off stays "in the trolley" on the list, where it
 * can be put back, before it's just recently bought: about one shop.
 */
export const TROLLEY_MS = 3 * 60 * 60 * 1000;

/** Whether a line ticked at `checkedAt` is still in this trip's trolley. */
export function inTrolley(
  checkedAt: string | Date | null,
  now: Date = new Date(),
): boolean {
  if (!checkedAt) return false;
  const at = new Date(checkedAt).getTime();
  return now.getTime() - at < TROLLEY_MS;
}
