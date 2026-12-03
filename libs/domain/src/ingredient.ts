import { NUMBER_PATTERN, formatQuantity, parseNumber } from './quantity.js';
import {
  MULTI_WORD_UNIT_ALIASES,
  type MeasurePreference,
  bestUnit,
  convertRangeForCook,
  findUnit,
  unitDef,
} from './units.js';

/**
 * linear: scales with servings (most things).
 * fixed: stays the same whatever the servings (1 bay leaf, a tin for greasing).
 * to_taste: no amount; shown as written.
 */
export type Scaling = 'linear' | 'fixed' | 'to_taste';

export type ParsedIngredient = {
  quantity: number | null;
  quantityMax: number | null;
  unit: string | null;
  name: string;
  preparation: string | null;
  note: string | null;
  optional: boolean;
  scaling: Scaling;
  rawText: string;
};

const PACK_SIZE = new RegExp(
  `^\\s*(${NUMBER_PATTERN}\\s*-?\\s*(?:g|kg|ml|l|oz|lb|fl oz)\\.?)(?=\\s)`,
  'i',
);

const RANGE = new RegExp(
  `^(${NUMBER_PATTERN})(?:\\s*(?:-|–|—|to|or)\\s*(${NUMBER_PATTERN}))?`,
);

/**
 * Parses a line like "1 ½ cups plain flour, sifted" or "2-3 cloves garlic"
 * into an amount, unit, name and preparation. Never fails: anything it can't
 * read stays in the name, and the original line is kept in rawText.
 */
export function parseIngredientLine(line: string): ParsedIngredient {
  const rawText = line.trim().replace(/\s+/g, ' ');
  let s = rawText.replace(/^[-*•▢□]\s*/, '');
  let optional = false;
  let scaling: Scaling = 'linear';
  const notes: string[] = [];

  // Whitespace is already collapsed to single spaces, so the patterns below
  // use ` ?` rather than `\s*`: bounded, so they stay fast on any input.
  if (/\(optional\)|,? ?\boptional ?$|^optional:? ?/i.test(s)) {
    optional = true;
    s = s
      .replace(/ ?\(optional\)/i, '')
      .replace(/,? ?\boptional ?$/i, '')
      .replace(/^optional:? ?/i, '');
  }
  if (/\bto taste\b/i.test(s)) {
    scaling = 'to_taste';
    s = s.replace(/,? ?\bto taste\b/i, '').trim();
  }

  let quantity: number | null = null;
  let quantityMax: number | null = null;
  const range = s.match(RANGE);
  if (range) {
    quantity = parseNumber(range[1]);
    quantityMax = range[2] ? parseNumber(range[2]) : null;
    s = s.slice(range[0].length);
    // "2 x 400g tins": the multiplier is the amount.
    s = s.replace(/^\s*x\s+/i, ' ');
  } else {
    const article = s.match(/^(a|an|one)\s+/i);
    if (article && unitAt(s.slice(article[0].length))) {
      quantity = 1;
      s = s.slice(article[0].length);
    }
  }

  // A size in brackets right after the amount: "1 (400g) can tomatoes".
  const size = s.match(/^\s*\(([^)]*)\)/);
  if (size && quantity !== null) {
    notes.push(size[1].trim());
    s = s.slice(size[0].length);
  }

  // A pack size before the container: "2 x 400g tins", "1 14-oz can".
  if (quantity !== null) {
    const pack = s.match(PACK_SIZE);
    if (pack) {
      const container = unitAt(s.slice(pack[0].length));
      if (container && unitDef(container.code)?.dimension === 'other') {
        notes.push(pack[1].replace(/ ?- ?/, ' ').trim());
        s = s.slice(pack[0].length);
      }
    }
  }

  let unit: string | null = null;
  if (quantity !== null) {
    const found = unitAt(s);
    if (found) {
      unit = found.code;
      s = s.slice(found.length);
    }
  }

  // "Thumb-sized piece of ginger", "1 small knob of butter", "2 cm piece
  // ginger": the size is a note and the amount is one piece (or knob).
  if (unit === null) {
    const piece = sizedPieceAt(s, quantity !== null);
    if (piece) {
      if (piece.cm && quantity !== null) {
        notes.push(`${formatQuantity(quantity, null)} cm`);
      } else if (piece.note) {
        notes.push(piece.note);
      }
      if (piece.cm || quantity === null) quantity = 1;
      quantityMax = null;
      unit = piece.unit;
      s = s.slice(piece.length);
    }
  }
  s = s.replace(/^\s*\.?\s*(of\s+)?/i, '');

  let name = s;
  let preparation: string | null = null;
  const comma = name.indexOf(',');
  if (comma > 0) {
    preparation = name.slice(comma + 1).trim() || null;
    name = name.slice(0, comma);
  }
  // "Thinly sliced spring onions": the preparation goes with the others.
  const leading = splitLeadingPreparation(name);
  if (leading.preparation) {
    name = leading.name;
    preparation = [leading.preparation, preparation].filter(Boolean).join(', ');
  }
  const bracket = name.match(/ ?\(([^()]*)\) ?/);
  if (bracket) {
    notes.push(bracket[1].trim());
    name = name.replace(bracket[0], ' ');
  }
  name = name.trim();
  if (!name) name = rawText;

  if (quantityMax !== null && quantity !== null && quantityMax <= quantity) {
    quantityMax = null;
  }

  return {
    quantity,
    quantityMax,
    unit,
    name,
    preparation,
    note: notes.filter(Boolean).join('; ') || null,
    optional,
    scaling,
    rawText,
  };
}

/**
 * A piece of something by its size, at the start of what's left of a line:
 * "thumb-sized piece of ginger", "small knob of butter", "cm piece of"
 * (after "2"). Returns the size as a note, the unit, and how much it used.
 */
function sizedPieceAt(
  s: string,
  afterNumber: boolean,
): {
  note: string | null;
  unit: 'piece' | 'knob';
  cm: boolean;
  length: number;
} | null {
  const unitOf = (w: string | undefined) =>
    /knob/i.test(w ?? '') ? 'knob' : 'piece';
  const cm =
    afterNumber && s.match(/^\s*cm (piece|knob|chunk)s?(?: of)?(?= )/i);
  if (cm)
    return { note: null, unit: unitOf(cm[1]), cm: true, length: cm[0].length };
  const thumb = s.match(
    /^\s*(?:(?:a|an|one) )?((?:thumb|walnut)(?:[- ]?siz(?:e|ed))?)(?: (piece|knob|chunk)s?)?(?: of)?(?= )/i,
  );
  if (thumb) {
    return {
      note: thumb[1].toLowerCase(),
      unit: unitOf(thumb[2]),
      cm: false,
      length: thumb[0].length,
    };
  }
  const sized = s.match(
    /^\s*(?:(?:a|an|one) )?(small|medium|large|big|\d+(?:\.\d+)? ?cm) (piece|knob|chunk)s?(?: of)?(?= )/i,
  );
  if (sized) {
    return {
      note: sized[1].toLowerCase(),
      unit: unitOf(sized[2]),
      cm: false,
      length: sized[0].length,
    };
  }
  return null;
}

const PREP_ADVERB =
  '(?:very )?(?:thinly|finely|roughly|coarsely|freshly|lightly)';
/** Preparations that are fine on their own at the start of a line. */
const PREP_ALONE =
  'diced|shredded|torn|peeled|halved|quartered|deseeded|trimmed|julienned|steamed|cooked|boiled';
/** These name products on their own (chopped tomatoes, minced beef), so they need an adverb. */
const PREP_WITH_ADVERB = `sliced|chopped|grated|minced|crushed|ground|${PREP_ALONE}`;
const LEADING_PREP = new RegExp(
  `^((?:${PREP_ADVERB} (?:${PREP_WITH_ADVERB}))|(?:${PREP_ALONE}))(?: and (?:${PREP_ADVERB} )?(?:${PREP_WITH_ADVERB}))? `,
  'i',
);

/**
 * Moves a preparation at the start of a name to its own field:
 * "thinly sliced spring onions" → spring onions, "thinly sliced".
 * "Chopped tomatoes" and "minced beef" stay as they are: they're products.
 */
export function splitLeadingPreparation(name: string): {
  name: string;
  preparation: string | null;
} {
  const m = name.match(LEADING_PREP);
  if (!m || m[0].length >= name.length) return { name, preparation: null };
  return {
    name: name.slice(m[0].length).trim(),
    preparation: m[0].trim().toLowerCase(),
  };
}

/**
 * "Spring onions and steamed rice" → ["spring onions", "steamed rice"]: two
 * things to buy written as one line, usually to serve. Null when the name
 * isn't two parts. Whether to split is up to the caller (both halves should
 * be things the household buys: "macaroni and cheese" is one dish).
 */
export function compoundParts(name: string): [string, string] | null {
  const parts = name.split(/ (?:and|&) /i);
  if (parts.length !== 2) return null;
  const [a, b] = parts.map((p) => p.trim());
  if (!a || !b || /[,;/]/.test(a + b)) return null;
  return [a, b];
}

/**
 * "Salt and pepper" or "spring onions and steamed rice" written as one line
 * with no amount: two ingredients, when both halves are things `isKnown`
 * (the household's items). Anything else comes back as it was.
 */
export function splitCompoundIngredient<
  T extends Pick<ParsedIngredient, 'name' | 'preparation' | 'quantity'>,
>(ing: T, isKnown: (name: string) => boolean): T[] {
  if (ing.quantity !== null) return [ing];
  const parts = compoundParts(ing.name);
  if (!parts) return [ing];
  const [first, second] = parts.map(splitLeadingPreparation);
  if (!isKnown(first.name) || !isKnown(second.name)) return [ing];
  // A preparation after the comma belongs to the second; one before the
  // name ("thinly sliced") was already moved off the first.
  return [
    {
      ...ing,
      name: first.name,
      preparation:
        [ing.preparation, first.preparation].filter(Boolean).join(', ') || null,
    },
    { ...ing, name: second.name, preparation: second.preparation },
  ];
}

/** The unit at the start of `s` (after spaces), and how many characters it used. */
function unitAt(s: string): { code: string; length: number } | null {
  const lead = s.match(/^\s*/)?.[0].length ?? 0;
  const rest = s.slice(lead);
  const lower = rest.toLowerCase();
  for (const [alias, def] of MULTI_WORD_UNIT_ALIASES) {
    if (lower.startsWith(alias) && !/[a-z]/i.test(rest[alias.length] ?? '')) {
      return { code: def.code, length: lead + alias.length };
    }
  }
  const word = rest.match(/^[a-zA-Z]+\.?/)?.[0];
  if (!word) return null;
  const def = findUnit(word);
  if (!def) return null;
  // A lone "t"/"T" must be followed by a space to count as tsp/tbsp.
  if (
    word.length <= 2 &&
    !/^\s/.test(rest.slice(word.length)) &&
    rest.length > word.length
  ) {
    return null;
  }
  return { code: def.code, length: lead + word.length };
}

export type IngredientAmount = {
  quantity: number | null;
  quantityMax?: number | null;
  unit: string | null;
  scaling?: Scaling;
};

/** Multiplies an amount by `factor` (target servings ÷ recipe servings). */
export function scaleAmount<T extends IngredientAmount>(
  ingredient: T,
  factor: number,
): T {
  if (ingredient.scaling === 'fixed' || ingredient.scaling === 'to_taste') {
    return ingredient;
  }
  return {
    ...ingredient,
    quantity:
      ingredient.quantity === null ? null : ingredient.quantity * factor,
    quantityMax:
      ingredient.quantityMax == null
        ? ingredient.quantityMax
        : ingredient.quantityMax * factor,
  };
}

/** The factor that turns `from` servings into `to` servings. */
export function servingsFactor(from: number, to: number): number {
  return from > 0 && to > 0 ? to / from : 1;
}

/**
 * The amount as it should be shown: scaled, put in a sensible unit for the
 * reader's preference, and rounded, e.g. "1 ½ tbsp" or "1.2 kg".
 */
export function displayAmount(
  ingredient: IngredientAmount,
  factor = 1,
  preference?: MeasurePreference,
): string {
  const scaled = scaleAmount(ingredient, factor);
  if (scaled.quantity === null) return '';
  if (!scaled.unit) {
    return formatQuantity(scaled.quantity, null, scaled.quantityMax);
  }
  // Changing between metric and US units rounds to what a cook can measure.
  if (preference) {
    const c = convertRangeForCook(
      scaled.quantity,
      scaled.quantityMax,
      scaled.unit,
      preference,
    );
    if (c.converted) return formatQuantity(c.quantity, c.unit, c.quantityMax);
  }
  const best = bestUnit(scaled.quantity, scaled.unit, preference);
  const ratio = scaled.quantity ? best.quantity / scaled.quantity : 1;
  return formatQuantity(
    best.quantity,
    best.unit,
    scaled.quantityMax == null ? null : scaled.quantityMax * ratio,
  );
}

/**
 * Writes an ingredient back as a line that parseIngredientLine reads the
 * same way, for editing as text: "2–3 cloves garlic (large), crushed".
 */
export function ingredientLine(i: {
  quantity: number | null;
  quantityMax?: number | null;
  unit: string | null;
  name: string;
  preparation?: string | null;
  note?: string | null;
  optional?: boolean;
  scaling?: Scaling;
}): string {
  let line = [
    formatQuantity(i.quantity, i.unit, i.quantityMax).replace('–', '-'),
    i.name,
  ]
    .filter(Boolean)
    .join(' ');
  if (i.note) line += ` (${i.note})`;
  if (i.preparation) line += `, ${i.preparation}`;
  if (i.scaling === 'to_taste' && i.quantity === null) line += ', to taste';
  if (i.optional) line += ' (optional)';
  return line;
}

/**
 * An ingredient with its amount in the reader's measures, rounded to what
 * a cook can measure (1 cup → 235 ml, 200 g → 7 oz). Amounts already in
 * those measures, and counts like "2 cloves", come back unchanged.
 */
export function ingredientInMeasures<
  T extends {
    quantity?: number | null;
    quantityMax?: number | null;
    unit?: string | null;
  },
>(ingredient: T, preference: MeasurePreference): T {
  const unit =
    unitDef(ingredient.unit)?.code ??
    (ingredient.unit ? findUnit(ingredient.unit)?.code : undefined);
  if (ingredient.quantity == null || !unit) return ingredient;
  const c = convertRangeForCook(
    ingredient.quantity,
    ingredient.quantityMax,
    unit,
    preference,
  );
  if (!c.converted) return ingredient;
  return {
    ...ingredient,
    quantity: c.quantity,
    quantityMax: c.quantityMax,
    unit: c.unit,
  };
}

/** ingredientInMeasures for a line of text: "1 cup milk" → "235 ml milk". */
export function ingredientLineInMeasures(
  line: string,
  preference: MeasurePreference,
): string {
  const parsed = parseIngredientLine(line);
  const converted = ingredientInMeasures(parsed, preference);
  return converted === parsed ? line : ingredientLine(converted);
}
