import { ingredientLine } from '@opencook/domain';
import {
  type CookLogEntry,
  type ExportedRecipe,
  OPENCOOK_EXPORT_FORMAT,
  OPENCOOK_EXPORT_VERSION,
  type OpenCookExport,
  type Recipe,
  exportedRecipeSchema,
  openCookExportSchema,
} from '@opencook/schemas';
import {
  type ImportItem,
  type ImportedPhoto,
  cookedFrom,
  dateFrom,
  finish,
  webUrl,
  zodMessage,
} from './fit.js';
import { ImportFileError } from '../zip.js';

export function looksLikeOpenCook(v: unknown): boolean {
  return (
    !!v &&
    typeof v === 'object' &&
    (v as { format?: unknown }).format === OPENCOOK_EXPORT_FORMAT
  );
}

/** Checks the outside of an openCook export and returns its recipes, unchecked. */
export function openCookRecipes(manifest: unknown): unknown[] {
  const parsed = openCookExportSchema.safeParse(manifest);
  if (!parsed.success) {
    const version = (manifest as { version?: unknown }).version;
    if (typeof version === 'number' && version > 1) {
      throw new ImportFileError(
        'That export is from a newer openCook. Update this one to import it.',
      );
    }
    throw new ImportFileError(
      `That openCook export is damaged (${zodMessage(parsed.error)}).`,
    );
  }
  return parsed.data.recipes;
}

/** The photo's path inside the zip, if the recipe has one. */
export function openCookPhotoFile(raw: unknown): string | null {
  const parsed = exportedRecipeSchema.shape.photo.safeParse(
    (raw as { photo?: unknown })?.photo,
  );
  return parsed.success && parsed.data ? parsed.data.file : null;
}

export function openCookRecipe(
  raw: unknown,
  index: number,
  photoBytes: Uint8Array | null,
): ImportItem {
  const rawTitle = (raw as { title?: unknown })?.title;
  const label =
    typeof rawTitle === 'string' && rawTitle.trim()
      ? rawTitle.trim().slice(0, 200)
      : `Recipe ${index + 1}`;
  const parsed = exportedRecipeSchema.safeParse(raw);
  if (!parsed.success) {
    return { title: label, ok: false, error: zodMessage(parsed.error) };
  }
  const r = parsed.data;
  const credit = r.photo?.credit;
  const photo: ImportedPhoto | null = photoBytes
    ? {
        bytes: photoBytes,
        credit: credit ? { name: credit.name, url: credit.url } : null,
        sourceUrl: credit?.sourceUrl ?? null,
      }
    : null;
  return finish(
    r.title,
    {
      title: r.title,
      description: r.description,
      servings: r.servings,
      prepMinutes: r.prepMinutes,
      cookMinutes: r.cookMinutes,
      cuisine: r.cuisine,
      tags: r.tags,
      visibility: r.visibility,
      sourceUrl: webUrl(r.sourceUrl),
      sourceName: r.sourceName,
      // Structured, keeping each ingredient's id so {{ing:<id>}} in steps
      // still points at it.
      ingredients: r.ingredients.map(({ line: _line, ...i }) => i),
      steps: r.steps,
    },
    {
      note: r.note,
      cooked: cookedFrom(
        r.cooked.map((c) => ({
          cookedAt: c.cookedAt,
          servings: c.servings ?? undefined,
          rating: c.rating ?? undefined,
          note: c.note ?? undefined,
        })),
      ),
      photo,
      createdAt: dateFrom(r.createdAt),
    },
  );
}

/** A recipe as it is written to an openCook export. */
export function exportedRecipe(
  r: Recipe,
  cooked: CookLogEntry[],
  photoFile: string | null,
): ExportedRecipe {
  return {
    title: r.title,
    description: r.description,
    servings: r.servings,
    prepMinutes: r.prepMinutes,
    cookMinutes: r.cookMinutes,
    cuisine: r.cuisine,
    tags: r.tags,
    visibility: r.visibility,
    sourceUrl: r.sourceUrl,
    sourceName: r.sourceName,
    ingredients: r.ingredients.map(({ itemId: _itemId, ...i }) => ({
      ...i,
      line: ingredientLine(i),
    })),
    steps: r.steps,
    note: r.note,
    cooked: [...cooked]
      .sort((a, b) => a.cookedAt.localeCompare(b.cookedAt))
      .map((c) => ({
        cookedAt: c.cookedAt,
        servings: c.servings,
        rating: c.rating,
        note: c.note,
      })),
    photo: photoFile ? { file: photoFile, credit: r.imageCredit } : null,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

export function openCookExport(
  recipes: ExportedRecipe[],
  app?: string,
  now = new Date(),
): OpenCookExport {
  return {
    format: OPENCOOK_EXPORT_FORMAT,
    version: OPENCOOK_EXPORT_VERSION,
    exportedAt: now.toISOString(),
    ...(app ? { app } : {}),
    recipes,
  };
}
