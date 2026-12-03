/**
 * The units openCook understands. Quantities are stored in the unit the recipe
 * was written in; mass and volume can be converted through their base unit
 * (grams and millilitres). Everything else (cloves, cans, pinches) only
 * combines with the same unit.
 */
export type Dimension = 'mass' | 'volume' | 'other';

/** 'metric' and 'us' are measuring systems; 'any' units belong to neither. */
export type UnitSystem = 'metric' | 'us' | 'any';

/** How a user wants amounts shown. 'imperial' means US customary units. */
export type MeasurePreference = 'metric' | 'imperial';

export type UnitDef = {
  code: string;
  dimension: Dimension;
  /** Grams or millilitres in one of this unit. 1 for 'other' units. */
  toBase: number;
  system: UnitSystem;
  singular: string;
  plural: string;
  /** Spellings found in recipes, matched case-insensitively. */
  aliases: string[];
  /** Spellings matched only with this exact case ("T" vs "t"). */
  caseSensitiveAliases?: string[];
  /** Shown with kitchen fractions (½) rather than decimals. */
  fractions: boolean;
};

const u = (
  code: string,
  dimension: Dimension,
  toBase: number,
  system: UnitSystem,
  singular: string,
  plural: string,
  aliases: string[],
  fractions: boolean,
  caseSensitiveAliases?: string[],
): UnitDef => ({
  code,
  dimension,
  toBase,
  system,
  singular,
  plural,
  aliases,
  fractions,
  caseSensitiveAliases,
});

export const UNITS: UnitDef[] = [
  // Mass
  u(
    'mg',
    'mass',
    0.001,
    'metric',
    'mg',
    'mg',
    ['milligram', 'milligrams', 'milligramme', 'milligrammes'],
    false,
  ),
  u(
    'g',
    'mass',
    1,
    'metric',
    'g',
    'g',
    ['gram', 'grams', 'gramme', 'grammes', 'gr', 'grm', 'grms'],
    false,
  ),
  u(
    'kg',
    'mass',
    1000,
    'metric',
    'kg',
    'kg',
    [
      'kilogram',
      'kilograms',
      'kilogramme',
      'kilogrammes',
      'kilo',
      'kilos',
      'kgs',
    ],
    false,
  ),
  u('oz', 'mass', 28.349523125, 'us', 'oz', 'oz', ['ounce', 'ounces'], true),
  u(
    'lb',
    'mass',
    453.59237,
    'us',
    'lb',
    'lb',
    ['pound', 'pounds', 'lbs'],
    true,
  ),
  // Volume
  u(
    'ml',
    'volume',
    1,
    'metric',
    'ml',
    'ml',
    ['millilitre', 'millilitres', 'milliliter', 'milliliters', 'mls'],
    false,
  ),
  u(
    'cl',
    'volume',
    10,
    'metric',
    'cl',
    'cl',
    ['centilitre', 'centilitres', 'centiliter', 'centiliters'],
    false,
  ),
  u(
    'dl',
    'volume',
    100,
    'metric',
    'dl',
    'dl',
    ['decilitre', 'decilitres', 'deciliter', 'deciliters'],
    false,
  ),
  u(
    'l',
    'volume',
    1000,
    'metric',
    'l',
    'l',
    ['litre', 'litres', 'liter', 'liters', 'ltr', 'ltrs'],
    false,
  ),
  u(
    'tsp',
    'volume',
    4.92892159375,
    'any',
    'tsp',
    'tsp',
    ['teaspoon', 'teaspoons', 'tsps', 'tsp.'],
    true,
    ['t'],
  ),
  u(
    'tbsp',
    'volume',
    14.78676478125,
    'any',
    'tbsp',
    'tbsp',
    ['tablespoon', 'tablespoons', 'tbsps', 'tbs', 'tbl', 'tbsp.'],
    true,
    ['T', 'Tb'],
  ),
  u(
    'floz',
    'volume',
    29.5735295625,
    'us',
    'fl oz',
    'fl oz',
    ['fl oz', 'fl. oz.', 'fl. oz', 'fluid ounce', 'fluid ounces'],
    true,
  ),
  u('cup', 'volume', 236.5882365, 'us', 'cup', 'cups', ['cups', 'c.'], true),
  u(
    'pint',
    'volume',
    473.176473,
    'us',
    'pint',
    'pints',
    ['pints', 'pt', 'pts'],
    true,
  ),
  u(
    'quart',
    'volume',
    946.352946,
    'us',
    'quart',
    'quarts',
    ['quarts', 'qt', 'qts'],
    true,
  ),
  u(
    'gallon',
    'volume',
    3785.411784,
    'us',
    'gallon',
    'gallons',
    ['gallons', 'gal'],
    true,
  ),
  // Things you count
  u(
    'piece',
    'other',
    1,
    'any',
    'piece',
    'pieces',
    ['pieces', 'pc', 'pcs'],
    true,
  ),
  u('clove', 'other', 1, 'any', 'clove', 'cloves', ['cloves'], true),
  u('can', 'other', 1, 'any', 'can', 'cans', ['cans', 'tin', 'tins'], true),
  u('jar', 'other', 1, 'any', 'jar', 'jars', ['jars'], true),
  u('bottle', 'other', 1, 'any', 'bottle', 'bottles', ['bottles'], true),
  u(
    'packet',
    'other',
    1,
    'any',
    'packet',
    'packets',
    [
      'packets',
      'pack',
      'packs',
      'package',
      'packages',
      'pkg',
      'sachet',
      'sachets',
    ],
    true,
  ),
  u('bunch', 'other', 1, 'any', 'bunch', 'bunches', ['bunches'], true),
  u('head', 'other', 1, 'any', 'head', 'heads', ['heads'], true),
  u('bulb', 'other', 1, 'any', 'bulb', 'bulbs', ['bulbs'], true),
  u('sprig', 'other', 1, 'any', 'sprig', 'sprigs', ['sprigs'], true),
  u('stalk', 'other', 1, 'any', 'stalk', 'stalks', ['stalks'], true),
  u('stick', 'other', 1, 'any', 'stick', 'sticks', ['sticks'], true),
  u('slice', 'other', 1, 'any', 'slice', 'slices', ['slices'], true),
  u('loaf', 'other', 1, 'any', 'loaf', 'loaves', ['loaves'], true),
  u('rasher', 'other', 1, 'any', 'rasher', 'rashers', ['rashers'], true),
  u(
    'fillet',
    'other',
    1,
    'any',
    'fillet',
    'fillets',
    ['fillets', 'filet', 'filets'],
    true,
  ),
  u('leaf', 'other', 1, 'any', 'leaf', 'leaves', ['leaves'], true),
  u('handful', 'other', 1, 'any', 'handful', 'handfuls', ['handfuls'], true),
  u('pinch', 'other', 1, 'any', 'pinch', 'pinches', ['pinches'], true),
  u('dash', 'other', 1, 'any', 'dash', 'dashes', ['dashes'], true),
  u('drop', 'other', 1, 'any', 'drop', 'drops', ['drops'], true),
  u('knob', 'other', 1, 'any', 'knob', 'knobs', ['knobs'], true),
  u('splash', 'other', 1, 'any', 'splash', 'splashes', ['splashes'], true),
];

const byCode = new Map(UNITS.map((d) => [d.code, d]));
const byAlias = new Map<string, UnitDef>();
const byExactAlias = new Map<string, UnitDef>();
for (const d of UNITS) {
  for (const a of [d.code, d.singular, d.plural, ...d.aliases]) {
    byAlias.set(a.toLowerCase(), d);
  }
  for (const a of d.caseSensitiveAliases ?? []) byExactAlias.set(a, d);
}

export function unitDef(code: string | null | undefined): UnitDef | undefined {
  return code ? byCode.get(code) : undefined;
}

/** The unit a word like "Tablespoons" or "g" means, if any. */
export function findUnit(word: string): UnitDef | undefined {
  const exact = byExactAlias.get(word);
  if (exact) return exact;
  const lower = word.toLowerCase();
  return byAlias.get(lower) ?? byAlias.get(lower.replace(/\.$/, ''));
}

/** Multi-word aliases ("fl oz", "fluid ounces"), longest first, for the parser. */
export const MULTI_WORD_UNIT_ALIASES: [string, UnitDef][] = UNITS.flatMap((d) =>
  [d.singular, d.plural, ...d.aliases]
    .filter((a) => a.includes(' '))
    .map((a) => [a.toLowerCase(), d] as [string, UnitDef]),
).sort((a, b) => b[0].length - a[0].length);

/** Whether amounts in these two units can be added together. */
export function compatibleUnits(a: string | null, b: string | null): boolean {
  if (a === b) return true;
  const da = unitDef(a);
  const db = unitDef(b);
  return (
    !!da && !!db && da.dimension !== 'other' && da.dimension === db.dimension
  );
}

/** Converts between two compatible units. Throws for incompatible ones. */
export function convert(quantity: number, from: string, to: string): number {
  if (from === to) return quantity;
  const f = unitDef(from);
  const t = unitDef(to);
  if (!f || !t || !compatibleUnits(from, to)) {
    throw new Error(`Cannot convert ${from} to ${to}`);
  }
  return (quantity * f.toBase) / t.toBase;
}

/**
 * Picks a sensible unit to show an amount in: 1500 g becomes 1.5 kg,
 * 6 tsp becomes 2 tbsp, and 250 ml becomes 1 cup for someone who
 * prefers US measures. Never changes dimension. Without a preference, the
 * amount stays in the system it was written in.
 */
export function bestUnit(
  quantity: number,
  unit: string,
  preference?: MeasurePreference,
): { quantity: number; unit: string } {
  const def = unitDef(unit);
  if (!def || def.dimension === 'other') return { quantity, unit };
  const base = quantity * def.toBase;
  const system =
    preference === 'imperial'
      ? 'us'
      : preference === 'metric'
        ? 'metric'
        : def.system;

  if (def.dimension === 'mass') {
    if (system === 'us') {
      return base >= 453.59237
        ? { quantity: base / 453.59237, unit: 'lb' }
        : { quantity: base / 28.349523125, unit: 'oz' };
    }
    if (base < 1) return { quantity: base * 1000, unit: 'mg' };
    return base >= 1000
      ? { quantity: base / 1000, unit: 'kg' }
      : { quantity: base, unit: 'g' };
  }

  // Volume. Spoons are used everywhere: without a preference they lead on to
  // cups as in US recipes; for metric readers only small amounts stay in spoons.
  const tsp = 4.92892159375;
  const tbsp = 14.78676478125;
  const cup = 236.5882365;
  const spoons =
    system === 'us' ||
    (def.system === 'any' && (!preference || base < 4 * tbsp));
  if (spoons) {
    if (base < tbsp - 0.01) return { quantity: base / tsp, unit: 'tsp' };
    if (base < cup / 4 - 0.01 || (system !== 'us' && preference)) {
      return { quantity: base / tbsp, unit: 'tbsp' };
    }
    return { quantity: base / cup, unit: 'cup' };
  }
  return base >= 1000
    ? { quantity: base / 1000, unit: 'l' }
    : { quantity: base, unit: 'ml' };
}

// Grams or millilitres → the step a cook can measure to at that size.
const METRIC_STEPS: [below: number, step: number][] = [
  [1, 0.1],
  [10, 0.5],
  [20, 1],
  [250, 5],
  [1000, 10],
  [Infinity, 50],
];

// Fractions found on measuring spoons and cups.
const KITCHEN_PARTS = [0, 1 / 4, 1 / 3, 1 / 2, 2 / 3, 3 / 4, 1];

/**
 * Rounds an amount to one a cook can measure: 1.375 g → 1.5 g, 59.1 ml →
 * 60 ml, 236.6 ml → 235 ml, 1.76 oz → 1 ¾ oz. Used when converting between
 * metric and US measures, where exact conversions give amounts nobody weighs.
 */
export function roundForCook(quantity: number, unit: string): number {
  const def = unitDef(unit);
  if (!def || def.dimension === 'other' || quantity <= 0) return quantity;
  if (def.system === 'metric') {
    // Round kilograms and litres as grams and millilitres; milligrams as they are.
    const scale = def.code === 'mg' ? 1 : def.toBase;
    const n = quantity * scale;
    const step = (METRIC_STEPS.find(([below]) => n < below) ?? [0, 1])[1];
    const rounded = Math.max(step, Math.round(n / step) * step);
    return Number((rounded / scale).toFixed(6));
  }
  if (quantity >= 10) return Math.round(quantity);
  if (quantity < 1 / 4) return quantity < 3 / 16 ? 1 / 8 : 1 / 4;
  const whole = Math.floor(quantity);
  const rest = quantity - whole;
  const part = KITCHEN_PARTS.reduce((a, b) =>
    Math.abs(rest - b) < Math.abs(rest - a) ? b : a,
  );
  return whole + part;
}

/**
 * An amount in the reader's measures. When that means changing between
 * metric and US units the result is rounded with roundForCook; otherwise
 * (including spoons, which both use) the amount comes back as written.
 */
export function convertForCook(
  quantity: number,
  unit: string,
  preference: MeasurePreference,
): { quantity: number; unit: string; converted: boolean } {
  const def = unitDef(unit);
  // Spoons are used in both systems, so they only change system for display.
  if (!def || def.dimension === 'other' || def.system === 'any') {
    return { quantity, unit, converted: false };
  }
  const best = bestUnit(quantity, unit, preference);
  if (unitDef(best.unit)?.system === def.system) {
    return { quantity, unit, converted: false };
  }
  return {
    quantity: roundForCook(best.quantity, best.unit),
    unit: best.unit,
    converted: true,
  };
}

/** convertForCook for an amount that may be a range ("2–3 cups"), in one unit. */
export function convertRangeForCook(
  quantity: number,
  quantityMax: number | null | undefined,
  unit: string,
  preference: MeasurePreference,
): {
  quantity: number;
  quantityMax: number | null | undefined;
  unit: string;
  converted: boolean;
} {
  const low = convertForCook(quantity, unit, preference);
  if (!low.converted || quantityMax == null) {
    return { ...low, quantityMax };
  }
  return {
    ...low,
    quantityMax: roundForCook(convert(quantityMax, unit, low.unit), low.unit),
  };
}
