import { z } from 'zod';

/** A section of the shop: built in ("dairy") or the household's own. */
export const sectionSchema = z.object({
  /** "produce", or the id of one of the household's own sections. */
  key: z.string(),
  name: z.string(),
  /** The household added it, so it can be renamed or removed. */
  custom: z.boolean(),
});
export type Section = z.infer<typeof sectionSchema>;

export const sectionNameSchema = z.object({
  name: z.string().trim().min(1).max(40),
});

export const shopRefSchema = z.object({
  id: z.string(),
  name: z.string(),
});
export type ShopRef = z.infer<typeof shopRefSchema>;

export const shopSchema = shopRefSchema.extend({
  /** Section keys in this shop's order, every section included. */
  order: z.array(z.string()),
});
export type Shop = z.infer<typeof shopSchema>;

/** The household's shops, and the one this person is shopping at. */
export const shopsSchema = z.object({
  shops: z.array(shopSchema),
  /** Null: no shop picked, so the household's usual order. */
  currentShopId: z.string().nullable(),
});
export type Shops = z.infer<typeof shopsSchema>;

export const createShopSchema = z.object({
  name: z.string().trim().min(1).max(60),
});

export const updateShopSchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  /** Section keys in the order they come in this shop; missing ones go last. */
  order: z.array(z.string().max(40)).max(100).optional(),
});

export const pickShopSchema = z.object({
  /** Null goes back to the household's usual order. */
  shopId: z.string().nullable(),
});
