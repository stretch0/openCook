import { z } from 'zod';

export const itemSchema = z.object({
  id: z.string(),
  name: z.string(),
  category: z.string(),
  /** Whether it's in the shared catalogue or this household's own. */
  shared: z.boolean(),
});
export type Item = z.infer<typeof itemSchema>;

export const itemSearchSchema = z.object({
  /** An exact match (same normal key or alias), if there is one. */
  match: itemSchema.nullable(),
  /** Close spellings, for "Did you mean…?". */
  suggestions: z.array(itemSchema),
});
export type ItemSearch = z.infer<typeof itemSearchSchema>;

export const itemPreviewRequestSchema = z.object({
  names: z.array(z.string().max(200)).max(200),
});
export type ItemPreviewRequest = z.infer<typeof itemPreviewRequestSchema>;

/** What a name would shop as, without creating anything. */
export const itemPreviewSchema = z.object({
  name: z.string(),
  /** The item it matches; null when it would be a new item. */
  item: itemSchema.nullable(),
  match: z.enum(['exact', 'alias', 'new']),
  /** For new items: close names, for "Did you mean…?". */
  suggestions: z.array(itemSchema),
});
export type ItemPreview = z.infer<typeof itemPreviewSchema>;
