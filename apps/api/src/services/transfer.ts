import { readFile } from 'node:fs/promises';
import { and, asc, eq } from 'drizzle-orm';
import { ZodError } from 'zod';
import { type Db, schema } from '@opencook/db';
import {
  ImportFileError,
  type ImportedRecipe,
  exportedRecipe,
  openCookExport,
  openRecipeFile,
  writeZip,
} from '@opencook/recipe-import';
import {
  type ExportedRecipe,
  type ImportSummary,
  OPENCOOK_EXPORT_MANIFEST,
} from '@opencook/schemas';
import { HttpError } from './errors.js';
import { isGuest } from './guests.js';
import { MAX_UPLOAD_BYTES, imagePath, saveImage } from './images.js';
import {
  type ImageFetcher,
  type Viewer,
  cookHistory,
  createRecipe,
  getRecipe,
  logCooked,
  setNote,
} from './recipes.js';

/** Largest file that can be imported. */
export const MAX_IMPORT_BYTES = 200 * 1024 * 1024;
/** Most recipes read from one file. */
export const MAX_IMPORT_RECIPES = 5000;
/** Photos downloaded from links in one import (files without photos inside). */
const MAX_PHOTO_DOWNLOADS = 25;

/**
 * Every recipe the viewer owns as an openCook export: a zip with
 * opencook.json and the photos under images/.
 */
export async function exportRecipes(
  db: Db,
  viewer: Viewer,
  dataDir: string,
  app?: string,
): Promise<Uint8Array> {
  const rows = db
    .select({ id: schema.recipe.id })
    .from(schema.recipe)
    .where(eq(schema.recipe.ownerId, viewer.userId))
    .orderBy(asc(schema.recipe.createdAt))
    .all();
  const photos = new Map<string, Uint8Array>();
  const recipes: ExportedRecipe[] = [];
  for (const { id } of rows) {
    const recipe = getRecipe(db, viewer, id);
    let photoFile: string | null = null;
    if (recipe.imageId) {
      photoFile = `images/${recipe.imageId}.webp`;
      if (!photos.has(photoFile)) {
        const bytes = await imageBytes(db, dataDir, recipe.imageId);
        if (bytes) photos.set(photoFile, bytes);
        else photoFile = null;
      }
    }
    recipes.push(
      exportedRecipe(recipe, cookHistory(db, viewer, id), photoFile),
    );
  }
  const manifest = JSON.stringify(openCookExport(recipes, app), null, 2);
  return writeZip([
    {
      name: OPENCOOK_EXPORT_MANIFEST,
      data: new TextEncoder().encode(manifest),
    },
    // WebP is already compressed.
    ...[...photos].map(([name, data]) => ({ name, data, compress: false })),
  ]);
}

async function imageBytes(db: Db, dataDir: string, imageId: string) {
  const image = db
    .select({ hash: schema.image.hash })
    .from(schema.image)
    .where(eq(schema.image.id, imageId))
    .get();
  if (!image) return null;
  try {
    return new Uint8Array(await readFile(imagePath(dataDir, image.hash)));
  } catch {
    return null;
  }
}

/** Same title (ignoring case and spaces) and the same source link, or both without one. */
function duplicateKey(title: string, sourceUrl: string | null | undefined) {
  return `${title.trim().replace(/\s+/g, ' ').toLowerCase()}\n${sourceUrl ?? ''}`;
}

function errorMessage(e: unknown): string {
  if (e instanceof ZodError) {
    const issue = e.issues[0];
    return issue
      ? `${issue.path.join('.') || 'recipe'}: ${issue.message}`
      : 'Not a recipe openCook can read.';
  }
  if (e instanceof HttpError || e instanceof ImportFileError) return e.message;
  return 'Something went wrong saving this recipe.';
}

/**
 * Imports recipes from an openCook, Paprika, Mealie or schema.org file
 * through createRecipe, so ingredient lines are parsed like any other.
 * Likely duplicates are skipped, and a recipe that fails is reported
 * without stopping the rest.
 */
export async function importRecipes(
  db: Db,
  viewer: Viewer,
  dataDir: string,
  bytes: Uint8Array,
  { fetchImage }: { fetchImage?: ImageFetcher } = {},
): Promise<ImportSummary> {
  let file: Awaited<ReturnType<typeof openRecipeFile>>;
  try {
    file = await openRecipeFile(bytes, {
      maxPhotoBytes: MAX_UPLOAD_BYTES,
      maxRecipes: MAX_IMPORT_RECIPES,
    });
  } catch (e) {
    if (e instanceof ImportFileError) throw new HttpError(422, e.message);
    console.warn('Unreadable import file:', e);
    throw new HttpError(422, 'openCook can’t read that file.');
  }

  const existing = new Set(
    db
      .select({
        title: schema.recipe.title,
        sourceUrl: schema.recipe.sourceUrl,
      })
      .from(schema.recipe)
      .where(eq(schema.recipe.ownerId, viewer.userId))
      .all()
      .map((r) => duplicateKey(r.title, r.sourceUrl)),
  );

  let downloads = 0;
  const limitedFetch: ImageFetcher | undefined = fetchImage
    ? async (url, ownerId) => {
        if (++downloads > MAX_PHOTO_DOWNLOADS) {
          throw new Error('Too many photos to download in one import');
        }
        return fetchImage(url, ownerId);
      }
    : undefined;

  const summary: ImportSummary = {
    format: file.format,
    imported: [],
    skipped: [],
    errors: [],
  };
  try {
    for await (const item of file.items) {
      if (!item.ok) {
        summary.errors.push({ title: item.title, error: item.error });
        continue;
      }
      const key = duplicateKey(
        item.value.recipe.title,
        item.value.recipe.sourceUrl,
      );
      if (existing.has(key)) {
        summary.skipped.push({
          title: item.title,
          reason: 'You already have a recipe with this title and source.',
        });
        continue;
      }
      try {
        const id = await importOne(
          db,
          viewer,
          dataDir,
          item.value,
          limitedFetch,
        );
        existing.add(key);
        summary.imported.push({ id, title: item.title });
      } catch (e) {
        if (!(e instanceof HttpError || e instanceof ZodError)) {
          console.warn(`Couldn't import "${item.title}":`, e);
        }
        summary.errors.push({ title: item.title, error: errorMessage(e) });
      }
    }
  } catch (e) {
    // Over a limit part-way through, or damaged: keep what was imported.
    if (!(e instanceof ImportFileError)) {
      console.warn('Import stopped:', e);
    }
    summary.errors.push({
      title: 'The rest of the file',
      error:
        e instanceof ImportFileError
          ? e.message
          : 'openCook couldn’t read the rest of the file.',
    });
  }
  return summary;
}

async function importOne(
  db: Db,
  viewer: Viewer,
  dataDir: string,
  { recipe, note, cooked, photo, createdAt }: ImportedRecipe,
  fetchImage: ImageFetcher | undefined,
): Promise<string> {
  let imageId: string | null = null;
  if (photo) {
    try {
      imageId = (
        await saveImage(
          db,
          dataDir,
          viewer.userId,
          photo.bytes,
          photo.sourceUrl,
          photo.credit,
        )
      ).id;
    } catch {
      // Not a picture openCook can read: keep the recipe without it.
    }
  }
  let created: Awaited<ReturnType<typeof createRecipe>>;
  try {
    // Guests keep imported recipes private: sharing needs an account.
    const visibility = isGuest(db, viewer.userId)
      ? { visibility: 'private' as const }
      : {};
    created = await createRecipe(
      db,
      viewer,
      {
        ...recipe,
        ...(imageId ? { imageId, imageUrl: null } : {}),
        // Another app's recipes, or a backup without a say, stay private.
        visibility: recipe.visibility ?? 'private',
        ...visibility,
      },
      // A restored backup isn't news: don't post it to followers.
      { fetchImage, announce: false },
    );
  } catch (e) {
    if (imageId) {
      db.delete(schema.image).where(eq(schema.image.id, imageId)).run();
    }
    throw e;
  }
  try {
    if (note) setNote(db, viewer, created.id, note);
    for (const entry of cooked) logCooked(db, viewer, created.id, entry);
    if (createdAt) {
      db.update(schema.recipe)
        // Keeps updatedAt as it is rather than "now" a second time.
        .set({ createdAt, updatedAt: new Date(created.updatedAt) })
        .where(
          and(
            eq(schema.recipe.id, created.id),
            eq(schema.recipe.ownerId, viewer.userId),
          ),
        )
        .run();
    }
  } catch (e) {
    // All or nothing for each recipe.
    db.delete(schema.recipe).where(eq(schema.recipe.id, created.id)).run();
    throw e;
  }
  return created.id;
}
