import {
  type IngredientAmount,
  type Scaling,
  displayAmount,
} from './ingredient.js';
import { NUMBER_PATTERN, formatQuantity, parseNumber } from './quantity.js';
import {
  type MeasurePreference,
  type UnitDef,
  UNITS,
  convertRangeForCook,
} from './units.js';

export type StepSegment = { text: string; amount?: boolean };

export type StepIngredient = IngredientAmount & {
  id: string;
  name: string;
  scaling?: Scaling;
};

// Only weights and volumes are scaled in step text. Counts like "cut into 4
// pieces" or times like "bake for 20 minutes" are left alone.
const MEASURE_ALIASES = UNITS.filter((d) => d.dimension !== 'other')
  .flatMap((d) => [d.code, d.singular, d.plural, ...d.aliases])
  .map(escapeRegExp)
  .sort((a, b) => b.length - a.length);

const AMOUNT_IN_TEXT = new RegExp(
  `(?<![\\w.,/])(${NUMBER_PATTERN})(?:\\s*(?:-|–|to)\\s*(${NUMBER_PATTERN}))?\\s*(${MEASURE_ALIASES.join('|')})(?![\\w])`,
  'gi',
);

// No optional spaces inside: the captures are trimmed instead, which keeps
// the pattern linear on any input.
const TOKEN = /\{\{(ing|qty):([^{}]*)\}\}/g;

function escapeRegExp(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Splits a step into text and amounts, scaling amounts by `factor`.
 *
 * Amounts written in the text ("add 200 g flour") are found and scaled
 * automatically. Agents can also write `{{ing:<ingredient id>}}`, which shows
 * that ingredient's scaled amount and name, or `{{qty:200 g}}` to mark an
 * amount explicitly.
 */
export function scaleStep(
  text: string,
  factor: number,
  {
    preference,
    ingredients = [],
  }: { preference?: MeasurePreference; ingredients?: StepIngredient[] } = {},
): StepSegment[] {
  const byId = new Map(ingredients.map((i) => [i.id, i]));
  const out: StepSegment[] = [];
  let last = 0;
  for (const m of text.matchAll(TOKEN)) {
    out.push(...scaleFreeText(text.slice(last, m.index), factor, preference));
    if (m[1] === 'ing') {
      const ing = byId.get(m[2].trim());
      if (ing) {
        const amount = displayAmount(ing, factor, preference);
        out.push({
          text: amount ? `${amount} ${ing.name}` : ing.name,
          amount: true,
        });
      }
    } else {
      out.push(...scaleFreeText(m[2].trim(), factor, preference, true));
    }
    last = (m.index ?? 0) + m[0].length;
  }
  out.push(...scaleFreeText(text.slice(last), factor, preference));
  return merge(out);
}

/** scaleStep as plain text. */
export function scaleStepText(
  text: string,
  factor: number,
  options?: Parameters<typeof scaleStep>[2],
): string {
  return scaleStep(text, factor, options)
    .map((s) => s.text)
    .join('');
}

function scaleFreeText(
  text: string,
  factor: number,
  preference: MeasurePreference | undefined,
  forceAmount = false,
): StepSegment[] {
  const out: StepSegment[] = [];
  let last = 0;
  for (const m of text.matchAll(AMOUNT_IN_TEXT)) {
    const quantity = parseNumber(m[1]);
    const unit = UNITS.find((d) =>
      [d.code, d.singular, d.plural, ...d.aliases].some(
        (a) => a.toLowerCase() === m[3].toLowerCase(),
      ),
    );
    if (quantity === null || !unit) continue;
    out.push({ text: text.slice(last, m.index) });
    out.push({
      text: displayAmount(
        {
          quantity,
          quantityMax: m[2] ? parseNumber(m[2]) : null,
          unit: unit.code,
        },
        factor,
        preference,
      ),
      amount: true,
    });
    last = (m.index ?? 0) + m[0].length;
  }
  const rest = text.slice(last);
  if (rest)
    out.push(forceAmount ? { text: rest, amount: true } : { text: rest });
  return out;
}

function merge(segments: StepSegment[]): StepSegment[] {
  const out: StepSegment[] = [];
  for (const s of segments) {
    if (!s.text) continue;
    const prev = out[out.length - 1];
    if (prev && !prev.amount && !s.amount) prev.text += s.text;
    else out.push({ ...s });
  }
  return out;
}

type FoundAmount = {
  start: number;
  end: number;
  quantity: number;
  quantityMax: number | null;
  unit: UnitDef;
};

function findAmounts(text: string): FoundAmount[] {
  const out: FoundAmount[] = [];
  for (const m of text.matchAll(AMOUNT_IN_TEXT)) {
    const quantity = parseNumber(m[1]);
    const unit = UNITS.find((d) =>
      [d.code, d.singular, d.plural, ...d.aliases].some(
        (a) => a.toLowerCase() === m[3].toLowerCase(),
      ),
    );
    if (quantity === null || !unit) continue;
    const start = m.index ?? 0;
    out.push({
      start,
      end: start + m[0].length,
      quantity,
      quantityMax: m[2] ? parseNumber(m[2]) : null,
      unit,
    });
  }
  return out;
}

/**
 * Rewrites the amounts in a step in the reader's measures, rounded to what
 * a cook can measure: "add 1 cup milk" → "add 235 ml milk". Where the step
 * already gives both ("1 cup (240 ml)", "4 oz / 115 g"), the reader's one
 * is kept and the other dropped.
 */
export function stepTextInMeasures(
  text: string,
  preference: MeasurePreference,
): string {
  const mine = preference === 'imperial' ? 'us' : 'metric';
  const other = preference === 'imperial' ? 'metric' : 'us';
  const amounts = findAmounts(text);
  let out = '';
  let last = 0;
  for (let n = 0; n < amounts.length; n++) {
    const a = amounts[n];
    const b = amounts[n + 1];
    // A pair like "1 cup (240 ml)" or "115 g/4 oz": keep the reader's half.
    if (b) {
      const between = text.slice(a.end, b.start);
      const paren = /^ ?\( ?$/.test(between);
      const close = paren ? /^ ?\)/.exec(text.slice(b.end)) : null;
      const pair = (paren && close) || /^ ?(?:\/|or) ?$/.test(between);
      const systems = [a.unit.system, b.unit.system];
      if (pair && systems.includes(mine) && systems.includes(other)) {
        const keep = a.unit.system === mine ? a : b;
        out += text.slice(last, a.start) + text.slice(keep.start, keep.end);
        last = b.end + (close ? close[0].length : 0);
        n++;
        continue;
      }
    }
    if (a.unit.dimension === 'other') continue;
    const c = convertRangeForCook(
      a.quantity,
      a.quantityMax,
      a.unit.code,
      preference,
    );
    if (!c.converted) continue;
    out +=
      text.slice(last, a.start) +
      formatQuantity(c.quantity, c.unit, c.quantityMax);
    last = a.end;
  }
  return out + text.slice(last);
}
