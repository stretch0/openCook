import { z } from 'zod';
import { servingsFrom } from '../jsonld.js';
import {
  type ImportItem,
  type ImportedPhoto,
  cut,
  dateFrom,
  finish,
  hostOf,
  ingredientsFrom,
  minutesFrom,
  servingsOf,
  stepsFrom,
  tagsFrom,
  webUrl,
  zodMessage,
} from './fit.js';

const textish = z.union([z.string(), z.number()]).nullish();
const named = z.union([z.string(), z.object({ name: z.string().nullish() })]);

const mealieIngredientSchema = z.union([
  z.string(),
  z.object({
    title: z.string().nullish(),
    note: z.string().nullish(),
    display: z.string().nullish(),
    originalText: z.string().nullish(),
    quantity: z.number().nullish(),
    unit: z
      .object({
        name: z.string().nullish(),
        abbreviation: z.string().nullish(),
      })
      .nullish(),
    food: z.object({ name: z.string().nullish() }).nullish(),
    disableAmount: z.boolean().nullish(),
  }),
]);

const mealieStepSchema = z.union([
  z.string(),
  z.object({
    title: z.string().nullish(),
    summary: z.string().nullish(),
    text: z.string().nullish(),
  }),
]);

/** A Mealie recipe, as its API and its recipe export write it. */
export const mealieRecipeSchema = z.object({
  name: z.string(),
  slug: z.string().nullish(),
  description: z.string().nullish(),
  recipeServings: z.number().nullish(),
  recipeYield: textish,
  prepTime: textish,
  cookTime: textish,
  performTime: textish,
  totalTime: textish,
  recipeCategory: z.array(named).nullish(),
  tags: z.array(named).nullish(),
  recipeIngredient: z.array(mealieIngredientSchema).nullish(),
  recipeInstructions: z.array(mealieStepSchema).nullish(),
  orgURL: z.string().nullish(),
  notes: z
    .array(
      z.object({ title: z.string().nullish(), text: z.string().nullish() }),
    )
    .nullish(),
  dateAdded: z.string().nullish(),
  createdAt: z.string().nullish(),
  lastMade: z.string().nullish(),
});

/** Whether a parsed JSON value looks like a Mealie recipe (not schema.org). */
export function looksLikeMealie(v: unknown): boolean {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const o = v as Record<string, unknown>;
  return (
    !('@type' in o) &&
    typeof o['name'] === 'string' &&
    (Array.isArray(o['recipeIngredient']) ||
      Array.isArray(o['recipeInstructions']))
  );
}

function ingredientText(i: z.infer<typeof mealieIngredientSchema>) {
  if (typeof i === 'string') return i;
  if (i.originalText?.trim()) return i.originalText;
  if (i.display?.trim()) return i.display;
  // With amounts turned off, Mealie keeps the whole line in the note.
  if (i.disableAmount || (!i.food && !i.quantity)) return i.note ?? '';
  const amount = i.quantity ? String(Math.round(i.quantity * 1000) / 1000) : '';
  const unit = i.unit?.abbreviation || i.unit?.name || '';
  const name = [amount, unit, i.food?.name ?? ''].filter(Boolean).join(' ');
  return [name, i.note].filter(Boolean).join(', ');
}

const nameOf = (v: z.infer<typeof named>) =>
  typeof v === 'string' ? v : (v.name ?? '');

export function mealieRecipe(
  raw: unknown,
  label: string,
  photo: ImportedPhoto | null,
): ImportItem {
  const parsed = mealieRecipeSchema.safeParse(raw);
  if (!parsed.success) {
    return { title: label, ok: false, error: zodMessage(parsed.error) };
  }
  const m = parsed.data;
  const title = cut(m.name, 200) ?? label;
  const sourceUrl = webUrl(m.orgURL);
  const prep = minutesFrom(m.prepTime);
  const cook = minutesFrom(m.cookTime) ?? minutesFrom(m.performTime);
  const total = minutesFrom(m.totalTime);
  const lastMade = dateFrom(m.lastMade);
  const notes = (m.notes ?? [])
    .map((n) => [n.title, n.text].filter((s) => s?.trim()).join('\n'))
    .filter(Boolean)
    .join('\n\n');
  return finish(
    title,
    {
      title,
      description: cut(m.description, 5000),
      servings: servingsOf(
        m.recipeServings || servingsFrom(m.recipeYield ?? null),
      ),
      prepMinutes: prep,
      cookMinutes: cook ?? (total && prep ? Math.max(total - prep, 0) : total),
      tags: tagsFrom([
        ...(m.recipeCategory ?? []).map(nameOf),
        ...(m.tags ?? []).map(nameOf),
      ]),
      sourceUrl,
      sourceName: hostOf(sourceUrl),
      ingredients: ingredientsFrom(
        (m.recipeIngredient ?? []).map((i) => ({
          text: ingredientText(i),
          section:
            typeof i === 'string' ? undefined : i.title?.trim() || undefined,
        })),
      ),
      steps: stepsFrom(
        (m.recipeInstructions ?? []).map((s) =>
          typeof s === 'string'
            ? { text: s }
            : { text: s.text ?? s.summary ?? '', section: s.title || null },
        ),
      ),
    },
    {
      note: cut(notes, 10000),
      cooked: lastMade ? [{ cookedAt: lastMade.toISOString() }] : [],
      photo,
      createdAt: dateFrom(m.dateAdded ?? m.createdAt),
    },
  );
}
