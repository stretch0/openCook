import type { Db } from '@opencook/db';
import type {
  ImageInfo,
  PhotoResult,
  PhotoSearchResult,
} from '@opencook/schemas';
import { HttpError } from './errors.js';
import { downloadImage } from './images.js';

/**
 * Photo search through Pexels (https://www.pexels.com/api/), whose licence
 * lets us keep a copy, so recipe photos keep working offline and don't call
 * out to Pexels every time they're shown. The photographer is credited under
 * the photo, as Pexels asks.
 */
const API = 'https://api.pexels.com/v1';
const PER_PAGE = 18;

type PexelsPhoto = {
  id: number;
  width: number;
  height: number;
  url: string;
  photographer: string;
  photographer_url?: string;
  avg_color?: string | null;
  alt?: string | null;
  src: { medium: string; large: string; large2x: string };
};

export type PhotoOptions = {
  apiKey: string | undefined;
  fetchImpl?: typeof fetch;
};

function requireKey(apiKey: string | undefined): string {
  if (!apiKey) {
    throw new HttpError(404, "Photo search isn't set up on this server.");
  }
  return apiKey;
}

async function pexels<T>(
  path: string,
  { apiKey, fetchImpl = fetch }: PhotoOptions,
): Promise<T> {
  let res: Response;
  try {
    res = await fetchImpl(`${API}${path}`, {
      headers: {
        authorization: requireKey(apiKey),
        accept: 'application/json',
      },
      signal: AbortSignal.timeout(10_000),
    });
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(502, "Couldn't reach the photo library.");
  }
  if (res.status === 404) throw new HttpError(404, 'That photo is gone.');
  if (res.status === 429) {
    throw new HttpError(503, 'Too many photo searches; try again later.');
  }
  if (!res.ok) {
    throw new HttpError(502, `The photo library said no (${res.status}).`);
  }
  return (await res.json()) as T;
}

/** Only download pictures from Pexels' own image host. */
function pexelsImageUrl(url: string): string {
  const u = new URL(url);
  if (u.protocol !== 'https:' || u.hostname !== 'images.pexels.com') {
    throw new HttpError(502, 'The photo library sent an unexpected link.');
  }
  return u.href;
}

function toResult(p: PexelsPhoto): PhotoResult {
  return {
    id: String(p.id),
    thumbUrl: pexelsImageUrl(p.src.medium),
    width: p.width,
    height: p.height,
    alt: p.alt || null,
    color: p.avg_color ?? null,
    photographer: p.photographer,
    photographerUrl: p.photographer_url ?? null,
    pageUrl: p.url,
  };
}

export async function searchPhotos(
  q: string,
  page: number,
  options: PhotoOptions,
): Promise<PhotoSearchResult> {
  const params = new URLSearchParams({
    query: q,
    page: String(page),
    per_page: String(PER_PAGE),
    orientation: 'landscape',
  });
  const body = await pexels<{
    photos: PexelsPhoto[];
    next_page?: string;
  }>(`/search?${params}`, options);
  return {
    provider: 'pexels',
    photos: body.photos.map(toResult),
    hasMore: Boolean(body.next_page),
  };
}

/** Looks the photo up again (rather than trusting a link from the browser), then keeps a copy. */
export async function usePhoto(
  db: Db,
  dataDir: string,
  ownerId: string,
  id: string,
  options: PhotoOptions & { allowPrivate?: boolean },
): Promise<ImageInfo> {
  const photo = await pexels<PexelsPhoto>(
    `/photos/${encodeURIComponent(id)}`,
    options,
  );
  return downloadImage(
    db,
    dataDir,
    ownerId,
    pexelsImageUrl(photo.src.large2x ?? photo.src.large),
    {
      fetchImpl: options.fetchImpl,
      allowPrivate: options.allowPrivate,
      sourceUrl: photo.url,
      credit: {
        name: photo.photographer,
        url: photo.photographer_url ?? null,
      },
    },
  );
}
