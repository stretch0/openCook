import { z } from 'zod';
import { servingsFrom } from '../jsonld.js';
import {
  type FileOptions,
  type ImportItem,
  cut,
  dateFrom,
  decodeBase64,
  finish,
  hostOf,
  ingredientsFrom,
  minutesFrom,
  servingsOf,
  stepsFromText,
  tagsFrom,
  webUrl,
  zodMessage,
} from './fit.js';

const textish = z.union([z.string(), z.number()]).nullish();

/**
 * One recipe from Paprika (each `.paprikarecipe` in a `.paprikarecipes` zip
 * is this, gzipped). Only the fields openCook uses; the rest are ignored.
 */
export const paprikaRecipeSchema = z.object({
  name: z.string().nullish(),
  description: z.string().nullish(),
  ingredients: z.string().nullish(),
  directions: z.string().nullish(),
  notes: z.string().nullish(),
  servings: textish,
  prep_time: textish,
  cook_time: textish,
  total_time: textish,
  categories: z.array(z.string()).nullish(),
  source: z.string().nullish(),
  source_url: z.string().nullish(),
  image_url: z.string().nullish(),
  photo_data: z.string().nullish(),
  photos: z.array(z.object({ data: z.string().nullish() })).nullish(),
  created: z.string().nullish(),
});

/** Whether a parsed JSON value looks like a Paprika recipe. */
export function looksLikePaprika(v: unknown): boolean {
  return (
    !!v &&
    typeof v === 'object' &&
    !Array.isArray(v) &&
    'name' in v &&
    ('directions' in v ||
      typeof (v as { ingredients?: unknown }).ingredients === 'string')
  );
}

export function paprikaRecipe(
  raw: unknown,
  label: string,
  { maxPhotoBytes }: FileOptions,
): ImportItem {
  const parsed = paprikaRecipeSchema.safeParse(raw);
  if (!parsed.success) {
    return { title: label, ok: false, error: zodMessage(parsed.error) };
  }
  const p = parsed.data;
  const title = cut(p.name, 200) ?? label;
  const sourceUrl = webUrl(p.source_url);
  const prep = minutesFrom(p.prep_time);
  const cook = minutesFrom(p.cook_time);
  const total = minutesFrom(p.total_time);
  const bytes =
    decodeBase64(p.photo_data, maxPhotoBytes) ??
    decodeBase64(p.photos?.[0]?.data, maxPhotoBytes);
  return finish(
    title,
    {
      title,
      description: cut(p.description, 5000),
      servings: servingsOf(servingsFrom(p.servings ?? null)),
      prepMinutes: prep,
      cookMinutes: cook ?? (total && prep ? Math.max(total - prep, 0) : total),
      tags: tagsFrom(p.categories ?? []),
      sourceUrl,
      sourceName: cut(p.source, 200) ?? hostOf(sourceUrl),
      // Downloaded only when the file had no photo of its own.
      imageUrl: bytes ? null : webUrl(p.image_url),
      ingredients: ingredientsFrom(
        (p.ingredients ?? '').split('\n').map((text) => ({ text })),
      ),
      steps: stepsFromText(p.directions ?? null),
    },
    {
      note: cut(p.notes, 10000),
      cooked: [],
      photo: bytes ? { bytes, credit: null, sourceUrl } : null,
      createdAt: dateFrom(p.created),
    },
  );
}
