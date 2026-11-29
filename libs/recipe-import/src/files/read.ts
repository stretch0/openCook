import { OPENCOOK_EXPORT_MANIFEST } from '@opencook/schemas';
import {
  type ArchiveLimits,
  DEFAULT_ARCHIVE_LIMITS,
  ImportFileError,
  ImportLimitError,
  type ZipEntry,
  gunzipLimited,
  isGzip,
  isZip,
  readZip,
  safeEntryName,
} from '../zip.js';
import {
  type FileOptions,
  type ImportItem,
  type ImportedPhoto,
  type RecipeFile,
  failed,
} from './fit.js';
import { looksLikeMealie, mealieRecipe } from './mealie.js';
import {
  looksLikeOpenCook,
  openCookPhotoFile,
  openCookRecipe,
  openCookRecipes,
} from './opencook.js';
import { looksLikePaprika, paprikaRecipe } from './paprika.js';
import { findRecipeNodes, schemaOrgRecipe } from './schema-org.js';

export type RecipeFileOptions = Partial<FileOptions> & {
  limits?: ArchiveLimits;
  /** Most recipes to read from one file. */
  maxRecipes?: number;
};

const UNREADABLE =
  'openCook can’t read that file. It takes an openCook export, a Paprika export (.paprikarecipes), a Mealie recipe or export, or a JSON file of schema.org recipes.';

/**
 * Works out what a recipe file is and reads it, one recipe at a time, so a
 * large export never has to be decompressed all at once. Throws
 * ImportFileError for files it can't read at all; problems with single
 * recipes come back as items with `ok: false`.
 */
export async function openRecipeFile(
  bytes: Uint8Array,
  options: RecipeFileOptions = {},
): Promise<RecipeFile> {
  const opts = {
    maxPhotoBytes: options.maxPhotoBytes ?? 15 * 1024 * 1024,
    limits: options.limits ?? DEFAULT_ARCHIVE_LIMITS,
    maxRecipes: options.maxRecipes ?? 2000,
  };
  if (isZip(bytes)) return openZip(readZip(bytes, opts.limits), opts);
  if (isGzip(bytes)) {
    return openJson(
      parseJson(await gunzipLimited(bytes, opts.limits.maxEntryBytes)),
      opts,
    );
  }
  if (bytes.length > opts.limits.maxEntryBytes) {
    throw new ImportLimitError('That file is too large.');
  }
  return openJson(parseJson(bytes), opts);
}

type Opts = Required<RecipeFileOptions>;

function rethrowLimit(e: unknown) {
  if (e instanceof ImportLimitError) throw e;
}

function parseJson(bytes: Uint8Array): unknown {
  try {
    // TextDecoder drops a byte order mark at the start.
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new ImportFileError(UNREADABLE);
  }
}

/** The value, or the values in an array or a list response ({ items }). */
function many(v: unknown): unknown[] {
  if (Array.isArray(v)) return v;
  const items = (v as { items?: unknown })?.items;
  return Array.isArray(items) ? items : [v];
}

async function* limited(
  items: AsyncIterable<ImportItem> | Iterable<ImportItem>,
  max: number,
): AsyncIterable<ImportItem> {
  let n = 0;
  for await (const item of items) {
    if (++n > max) {
      yield {
        title: 'The rest of the file',
        ok: false,
        error: `Only the first ${max} recipes in a file are imported.`,
      };
      return;
    }
    yield item;
  }
}

function openJson(value: unknown, opts: Opts): RecipeFile {
  if (looksLikeOpenCook(value)) {
    const recipes = openCookRecipes(value);
    return {
      format: 'opencook',
      items: limited(
        recipes.map((r, i) => openCookRecipe(r, i, null)),
        opts.maxRecipes,
      ),
    };
  }
  const list = many(value);
  if (list.some(looksLikePaprika)) {
    return {
      format: 'paprika',
      items: limited(
        list.map((r, i) => paprikaRecipe(r, `Recipe ${i + 1}`, opts)),
        opts.maxRecipes,
      ),
    };
  }
  if (list.some(looksLikeMealie)) {
    return {
      format: 'mealie',
      items: limited(
        list
          .filter(looksLikeMealie)
          .map((r, i) => mealieRecipe(r, `Recipe ${i + 1}`, null)),
        opts.maxRecipes,
      ),
    };
  }
  const nodes = findRecipeNodes(value, opts.maxRecipes + 1);
  if (nodes.length) {
    return {
      format: 'schema.org',
      items: limited(
        nodes.map((n, i) => schemaOrgRecipe(n, `Recipe ${i + 1}`)),
        opts.maxRecipes,
      ),
    };
  }
  throw new ImportFileError(UNREADABLE);
}

const dirOf = (name: string) => name.slice(0, name.lastIndexOf('/') + 1);
const baseOf = (name: string) =>
  name
    .slice(name.lastIndexOf('/') + 1)
    .replace(/\.[^.]+$/, '')
    .slice(0, 200);
const isImage = (name: string) => /\.(webp|jpe?g|png|gif|avif)$/i.test(name);

async function openZip(entries: ZipEntry[], opts: Opts): Promise<RecipeFile> {
  const byName = new Map(entries.map((e) => [e.name, e]));

  // openCook: opencook.json at the top, or in a single folder.
  const manifest = entries
    .filter(
      (e) =>
        e.name === OPENCOOK_EXPORT_MANIFEST ||
        e.name.endsWith(`/${OPENCOOK_EXPORT_MANIFEST}`),
    )
    .sort((a, b) => a.name.length - b.name.length)[0];
  if (manifest) {
    const root = dirOf(manifest.name);
    const recipes = openCookRecipes(parseJson(await manifest.read()));
    return {
      format: 'opencook',
      items: limited(
        openCookItems(recipes, root, byName, opts),
        opts.maxRecipes,
      ),
    };
  }

  const paprika = entries.filter((e) => /\.paprikarecipe$/i.test(e.name));
  if (paprika.length) {
    return {
      format: 'paprika',
      items: limited(paprikaItems(paprika, opts), opts.maxRecipes),
    };
  }

  const json = entries.filter((e) => /\.json$/i.test(e.name));
  for (const entry of json) {
    let value: unknown;
    try {
      value = parseJson(await entry.read());
    } catch (e) {
      rethrowLimit(e);
      continue;
    }
    if (many(value).some(looksLikeMealie)) {
      return {
        format: 'mealie',
        items: limited(mealieItems(json, byName, opts), opts.maxRecipes),
      };
    }
    if (findRecipeNodes(value, 1).length) {
      return {
        format: 'schema.org',
        items: limited(schemaOrgItems(json, opts), opts.maxRecipes),
      };
    }
  }
  throw new ImportFileError(UNREADABLE);
}

async function* openCookItems(
  recipes: unknown[],
  root: string,
  byName: Map<string, ZipEntry>,
  opts: Opts,
): AsyncIterable<ImportItem> {
  for (const [i, raw] of recipes.entries()) {
    const file = openCookPhotoFile(raw);
    const path = file ? safeEntryName(root + file) : null;
    const entry = path ? byName.get(path) : undefined;
    let photo: Uint8Array | null = null;
    if (entry && entry.size <= opts.maxPhotoBytes) {
      try {
        photo = await entry.read();
      } catch (e) {
        // Imported without its photo, unless the file is over a limit.
        rethrowLimit(e);
      }
    }
    yield openCookRecipe(raw, i, photo);
  }
}

async function* paprikaItems(
  entries: ZipEntry[],
  opts: Opts,
): AsyncIterable<ImportItem> {
  // Each recipe is gzipped inside the zip, so count what that unpacks to.
  let total = 0;
  for (const entry of entries) {
    const label = baseOf(entry.name);
    let value: unknown;
    try {
      const data = await gunzipLimited(
        await entry.read(),
        opts.limits.maxEntryBytes,
      );
      total += data.length;
      if (total > opts.limits.maxTotalBytes) {
        throw new ImportLimitError('That file is too large once uncompressed.');
      }
      value = parseJson(data);
    } catch (e) {
      rethrowLimit(e);
      yield failed(label, e);
      continue;
    }
    yield paprikaRecipe(value, label, opts);
  }
}

/** A Mealie recipe's photo: images/ next to its JSON, or images/<slug>.* at the top. */
async function mealiePhoto(
  entry: ZipEntry,
  value: unknown,
  byName: Map<string, ZipEntry>,
  opts: Opts,
): Promise<ImportedPhoto | null> {
  const dir = dirOf(entry.name);
  const slug = String(
    (value as { slug?: unknown })?.slug ?? baseOf(entry.name),
  );
  const candidates = [...byName.values()].filter(
    (e) =>
      isImage(e.name) &&
      (e.name.startsWith(`${dir}images/`) || baseOf(e.name) === slug),
  );
  const best =
    candidates.find((e) => baseOf(e.name) === 'original') ??
    candidates.find((e) => baseOf(e.name) === slug) ??
    candidates.find((e) => baseOf(e.name) === 'min-original') ??
    (dir
      ? candidates.find((e) => e.name.startsWith(`${dir}images/`))
      : undefined);
  if (!best || best.size > opts.maxPhotoBytes) return null;
  try {
    return { bytes: await best.read(), credit: null, sourceUrl: null };
  } catch (e) {
    rethrowLimit(e);
    return null;
  }
}

async function* mealieItems(
  entries: ZipEntry[],
  byName: Map<string, ZipEntry>,
  opts: Opts,
): AsyncIterable<ImportItem> {
  for (const entry of entries) {
    const label = baseOf(entry.name);
    let value: unknown;
    try {
      value = parseJson(await entry.read());
    } catch (e) {
      rethrowLimit(e);
      yield failed(label, e);
      continue;
    }
    const recipes = many(value).filter(looksLikeMealie);
    for (const raw of recipes) {
      const photo =
        recipes.length === 1
          ? await mealiePhoto(entry, raw, byName, opts)
          : null;
      yield mealieRecipe(raw, label, photo);
    }
  }
}

async function* schemaOrgItems(
  entries: ZipEntry[],
  opts: Opts,
): AsyncIterable<ImportItem> {
  for (const entry of entries) {
    const label = baseOf(entry.name);
    let value: unknown;
    try {
      value = parseJson(await entry.read());
    } catch (e) {
      rethrowLimit(e);
      yield failed(label, e);
      continue;
    }
    for (const node of findRecipeNodes(value, opts.maxRecipes + 1)) {
      yield schemaOrgRecipe(node, label);
    }
  }
}
