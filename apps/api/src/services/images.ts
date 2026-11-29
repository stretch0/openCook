import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp, { type OutputInfo } from 'sharp';
import { type Db, schema } from '@opencook/db';
import { safeFetch } from '@opencook/recipe-import';
import type { ImageCredit, ImageInfo } from '@opencook/schemas';
import { HttpError } from './errors.js';

const MAX_SIDE = 1600;
export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

export function imageUrl(imageId: string | null): string | null {
  return imageId ? `/api/images/${imageId}` : null;
}

type ImageRow = typeof schema.image.$inferSelect;

export function imageCredit(row: ImageRow): ImageCredit | null {
  return row.creditName
    ? { name: row.creditName, url: row.creditUrl, sourceUrl: row.sourceUrl }
    : null;
}

export function uploadsDir(dataDir: string) {
  return join(dataDir, 'uploads');
}

export function imagePath(dataDir: string, hash: string) {
  return join(uploadsDir(dataDir), `${hash}.webp`);
}

/**
 * Stores a photo: turned the right way up, shrunk to at most 1600px, saved
 * as WebP without its metadata (so no location from the phone's camera).
 * Identical photos share one file.
 */
export async function saveImage(
  db: Db,
  dataDir: string,
  ownerId: string,
  bytes: Uint8Array,
  sourceUrl: string | null = null,
  credit: { name: string; url: string | null } | null = null,
): Promise<ImageInfo> {
  let output: { data: Buffer; info: OutputInfo };
  try {
    output = await sharp(bytes, { limitInputPixels: 50_000_000 })
      .rotate()
      .resize(MAX_SIDE, MAX_SIDE, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer({ resolveWithObject: true });
  } catch {
    throw new HttpError(422, 'That file is not an image openCook can read.');
  }
  const hash = createHash('sha256').update(output.data).digest('hex');
  const path = imagePath(dataDir, hash);
  mkdirSync(uploadsDir(dataDir), { recursive: true });
  try {
    // 'wx' fails if the file exists, so there's no check-then-write race.
    writeFileSync(path, output.data, { flag: 'wx' });
  } catch (e) {
    // The same photo is already stored: files are named by their contents.
    if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
  }
  const [row] = db
    .insert(schema.image)
    .values({
      ownerId,
      hash,
      width: output.info.width,
      height: output.info.height,
      sourceUrl,
      creditName: credit?.name ?? null,
      creditUrl: credit?.url ?? null,
    })
    .returning()
    .all();
  return {
    id: row.id,
    url: imageUrl(row.id) as string,
    width: row.width,
    height: row.height,
    credit: imageCredit(row),
  };
}

/** Downloads a picture from the web (e.g. a recipe page's photo) and stores it. */
export async function downloadImage(
  db: Db,
  dataDir: string,
  ownerId: string,
  url: string,
  {
    sourceUrl = url,
    credit = null,
    ...options
  }: {
    allowPrivate?: boolean;
    fetchImpl?: typeof fetch;
    /** The page to credit, when it isn't the picture's own address. */
    sourceUrl?: string;
    credit?: { name: string; url: string | null } | null;
  } = {},
): Promise<ImageInfo> {
  const res = await safeFetch(url, {
    accept: 'image/*',
    maxBytes: MAX_UPLOAD_BYTES,
    ...options,
  });
  return saveImage(db, dataDir, ownerId, res.body, sourceUrl, credit);
}
