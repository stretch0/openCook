import { z } from 'zod';
import {
  imageCreditSchema,
  ingredientSchema,
  stepSchema,
  visibilitySchema,
} from './recipe.js';

/**
 * openCook's own export file, version 1. A zip holding `opencook.json`
 * (this shape) and the photos under `images/`. A bare `opencook.json` can be
 * imported too, without photos.
 */
export const OPENCOOK_EXPORT_FORMAT = 'opencook-recipes';
export const OPENCOOK_EXPORT_VERSION = 1;
export const OPENCOOK_EXPORT_MANIFEST = 'opencook.json';

export const exportedIngredientSchema = ingredientSchema
  .omit({ itemId: true })
  .extend({
    /** The ingredient written as a line ("2 cloves garlic, crushed"), for other apps. */
    line: z.string().max(500),
  });

export const exportedCookSchema = z.object({
  cookedAt: z.iso.datetime(),
  servings: z.number().int().min(1).max(500).nullable(),
  rating: z.number().int().min(1).max(5).nullable(),
  note: z.string().max(2000).nullable(),
});

/** Optional fields have defaults, so a hand-edited file still imports. */
export const exportedRecipeSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().max(5000).nullable().default(null),
  servings: z.number().int().min(1).max(500).default(4),
  prepMinutes: z.number().int().min(0).max(10000).nullable().default(null),
  cookMinutes: z.number().int().min(0).max(10000).nullable().default(null),
  cuisine: z.string().max(100).nullable().default(null),
  tags: z.array(z.string().max(50)).max(30).default([]),
  visibility: visibilitySchema.default('private'),
  sourceUrl: z.string().max(2000).nullable().default(null),
  sourceName: z.string().max(200).nullable().default(null),
  ingredients: z.array(exportedIngredientSchema).max(200).default([]),
  steps: z.array(stepSchema).max(200).default([]),
  /** Your private note on the recipe. */
  note: z.string().max(10000).nullable().default(null),
  /** Each time you cooked it. */
  cooked: z.array(exportedCookSchema).max(5000).default([]),
  photo: z
    .object({
      /** Path inside the zip, e.g. "images/<id>.webp". */
      file: z.string().max(200),
      credit: imageCreditSchema.nullable(),
    })
    .nullable()
    .default(null),
  createdAt: z.iso.datetime().nullable().default(null),
  updatedAt: z.iso.datetime().nullable().default(null),
});
export type ExportedRecipe = z.input<typeof exportedRecipeSchema>;

export const openCookExportSchema = z.object({
  format: z.literal(OPENCOOK_EXPORT_FORMAT),
  version: z.literal(OPENCOOK_EXPORT_VERSION),
  exportedAt: z.iso.datetime(),
  /** The openCook version that wrote it. */
  app: z.string().max(100).optional(),
  recipes: z.array(z.unknown()).max(10_000),
});
export type OpenCookExport = Omit<
  z.infer<typeof openCookExportSchema>,
  'recipes'
> & { recipes: ExportedRecipe[] };

export const importFormatSchema = z.enum([
  'opencook',
  'paprika',
  'mealie',
  'schema.org',
]);
export type ImportFormat = z.infer<typeof importFormatSchema>;

/** What an import did, recipe by recipe. */
export const importSummarySchema = z.object({
  format: importFormatSchema,
  imported: z.array(z.object({ id: z.string(), title: z.string() })),
  /** Likely duplicates: same title and source link as a recipe you have. */
  skipped: z.array(z.object({ title: z.string(), reason: z.string() })),
  errors: z.array(z.object({ title: z.string(), error: z.string() })),
});
export type ImportSummary = z.infer<typeof importSummarySchema>;
