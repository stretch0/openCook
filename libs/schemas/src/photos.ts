import { z } from 'zod';

/** Searching a photo library (Pexels) for a recipe's picture. */
export const photoSearchQuerySchema = z.object({
  q: z.string().trim().min(1).max(100),
  page: z.coerce.number().int().min(1).max(20).default(1),
});

export const photoResultSchema = z.object({
  id: z.string(),
  /** A small version to show in the results; the full one is fetched on use. */
  thumbUrl: z.string(),
  width: z.number(),
  height: z.number(),
  alt: z.string().nullable(),
  /** The photo's average colour, shown while it loads. */
  color: z.string().nullable(),
  photographer: z.string(),
  photographerUrl: z.string().nullable(),
  pageUrl: z.string(),
});
export type PhotoResult = z.infer<typeof photoResultSchema>;

export const photoSearchResultSchema = z.object({
  provider: z.literal('pexels'),
  photos: z.array(photoResultSchema),
  hasMore: z.boolean(),
});
export type PhotoSearchResult = z.infer<typeof photoSearchResultSchema>;

/** Keep one of the results: the server downloads and stores it. */
export const usePhotoSchema = z.object({
  provider: z.literal('pexels'),
  id: z.string().regex(/^\d{1,20}$/, 'Not a Pexels photo id.'),
});
export type UsePhoto = z.infer<typeof usePhotoSchema>;

/** Change just a recipe's photo (null removes it). */
export const setRecipeImageSchema = z.object({
  imageId: z.string().nullable(),
});
