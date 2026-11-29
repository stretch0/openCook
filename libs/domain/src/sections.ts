import { AISLE_NAMES } from './catalogue.js';
import { aisleOrder } from './shopping.js';

/** A household's own section, e.g. "Deli counter". Its key is its id. */
export type CustomSection = { key: string; name: string };

export type Section = { key: string; name: string; custom: boolean };

/**
 * Every section, built-in and the household's own, in a shop's order (see
 * aisleOrder for how sections it hasn't placed are filled in).
 */
export function orderedSections(
  order: string[] | null | undefined,
  custom: readonly CustomSection[] = [],
): Section[] {
  const own = new Map(custom.map((s) => [s.key, s.name]));
  return aisleOrder(order, [...own.keys()]).map((key) =>
    AISLE_NAMES[key]
      ? { key, name: AISLE_NAMES[key], custom: false }
      : { key, name: own.get(key) as string, custom: true },
  );
}

/** A section or shop name as typed, tidied: "  Deli   counter " → "Deli counter". */
export function cleanSectionName(name: string): string {
  return name.trim().replace(/\s+/g, ' ');
}

const comparable = (name: string) =>
  cleanSectionName(name)
    .toLowerCase()
    .split(' ')
    .map((word) => (word === '&' ? 'and' : word))
    .join(' ')
    // "veg&fruit" written without spaces.
    .replaceAll('&', ' and ');

/**
 * Whether a name is already used by another section, built-in or the
 * household's own ("fruit and veg" is Fruit & veg). `except` is the key of
 * the section being renamed.
 */
export function sectionNameTaken(
  name: string,
  custom: readonly CustomSection[],
  except?: string,
): boolean {
  const wanted = comparable(name);
  return (
    Object.values(AISLE_NAMES).some((n) => comparable(n) === wanted) ||
    custom.some((s) => s.key !== except && comparable(s.name) === wanted)
  );
}
