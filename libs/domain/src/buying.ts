import { cleanName, normalItemKey } from './items.js';
import { formatQuantity } from './quantity.js';
import { type Amount, combineAmounts } from './shopping.js';

/**
 * How an amount reads on a shopping list: what you'd pick up in the shop,
 * and what the recipes need when that's different. Recipes ask for 3 cloves
 * of garlic or half a lemon; you buy a bulb, or a lemon.
 *
 * The list keeps the recipes' amounts (so two recipes' cloves add up
 * exactly) and only shows them this way.
 */
export type BuyingAmount = {
  /** "1 bulb", "200 g", "" when there's no amount. */
  amount: string;
  /** What the recipes need, when the amount above isn't it: "3 cloves". */
  needed: string | null;
};

const words = (name: string) => new Set(cleanName(name).split(' '));
const hasAny = (name: string, list: readonly string[]) => {
  const w = words(name);
  return list.some((x) => w.has(x));
};

/** Soft herbs, sold fresh in bunches or packs. */
const FRESH_HERBS = [
  'parsley',
  'coriander',
  'cilantro',
  'basil',
  'mint',
  'dill',
  'chives',
  'chervil',
  'tarragon',
] as const;
/** Herbs often used by the sprig. */
const SPRIG_HERBS = [
  ...FRESH_HERBS,
  'thyme',
  'rosemary',
  'sage',
  'oregano',
  'marjoram',
] as const;
const BREAD = [
  'bread',
  'sourdough',
  'loaf',
  'bloomer',
  'baguette',
  'ciabatta',
  'brioche',
  'rye',
  'focaccia',
] as const;
const NOT_FRESH = ['dried', 'ground', 'powder', 'flakes', 'paste'] as const;

type Rule = {
  /** The recipes' unit(s) this applies to. */
  units: readonly string[];
  matches: (name: string) => boolean;
  /** The unit you buy, and roughly how many recipe units come in one. */
  buy: string;
  per: number;
};

const RULES: Rule[] = [
  {
    units: ['clove'],
    matches: (n) => hasAny(n, ['garlic']),
    buy: 'bulb',
    per: 10,
  },
  {
    units: ['sprig'],
    matches: (n) => hasAny(n, SPRIG_HERBS) && !hasAny(n, NOT_FRESH),
    buy: 'bunch',
    per: 15,
  },
  {
    // "2 tbsp chopped parsley": nobody sells a tablespoon of parsley.
    units: ['tbsp', 'tsp', 'handful', 'cup', 'g'],
    matches: (n) => hasAny(n, FRESH_HERBS) && !hasAny(n, NOT_FRESH),
    buy: 'bunch',
    per: Infinity,
  },
  {
    units: ['stalk', 'stick'],
    matches: (n) => hasAny(n, ['celery']),
    buy: 'head',
    per: 8,
  },
  {
    units: ['slice'],
    matches: (n) => hasAny(n, BREAD),
    buy: 'loaf',
    per: 12,
  },
];

export function buyingAmount(
  name: string,
  quantity: number | null,
  unit: string | null,
): BuyingAmount {
  const exact = formatQuantity(quantity, unit);
  if (quantity === null || quantity <= 0)
    return { amount: exact, needed: null };
  const rule = unit
    ? RULES.find((r) => r.units.includes(unit) && r.matches(name))
    : undefined;
  if (rule) {
    // Big amounts in grams of herbs can stay as they are.
    if (unit === 'g' && quantity > 30) return { amount: exact, needed: null };
    const n = Math.max(1, Math.ceil(quantity / rule.per));
    return { amount: formatQuantity(n, rule.buy), needed: exact };
  }
  // "4 thick slices crusty sourdough": the slices are in the name.
  if (!unit && hasAny(name, ['slice', 'slices']) && hasAny(name, BREAD)) {
    const slices = `${formatQuantity(quantity, null)} ${quantity === 1 ? 'slice' : 'slices'}`;
    return {
      amount: formatQuantity(Math.max(1, Math.ceil(quantity / 12)), 'loaf'),
      needed: slices,
    };
  }
  // Things you count come whole: half a lemon means buying a lemon.
  if ((!unit || unit === 'piece') && !Number.isInteger(quantity)) {
    return { amount: formatQuantity(Math.ceil(quantity), unit), needed: exact };
  }
  return { amount: exact, needed: null };
}

/** One line per item: what several of a recipe's lines add up to. */
export type IngredientGroup<T> = Amount & {
  key: string;
  name: string;
  /** The recipe lines in it. */
  lines: T[];
};

/**
 * Puts a recipe's lines for the same item together, adding their amounts
 * where they can be (garlic in the stew and garlic to serve: 3 cloves).
 * Amounts that can't be added (2 cans and 400 g) stay separate lines.
 */
export function groupIngredients<
  T extends Amount & { itemId?: string | null; name: string },
>(lines: T[]): IngredientGroup<T>[] {
  const out: IngredientGroup<T>[] = [];
  for (const line of lines) {
    const key = line.itemId ?? `name:${normalItemKey(line.name)}`;
    const group = out.find((g) => g.key === key && combineAmounts(g, line));
    if (group) {
      const sum = combineAmounts(group, line) as Amount;
      group.quantity = sum.quantity;
      group.unit = sum.unit;
      group.lines.push(line);
    } else {
      out.push({
        key,
        name: line.name,
        quantity: line.quantity,
        unit: line.unit,
        lines: [line],
      });
    }
  }
  // Two groups can share a key (cans and grams of tomatoes): keep keys unique.
  const seen = new Map<string, number>();
  for (const g of out) {
    const n = seen.get(g.key) ?? 0;
    seen.set(g.key, n + 1);
    if (n) g.key = `${g.key}#${n}`;
  }
  return out;
}
