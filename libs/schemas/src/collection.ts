import { z } from 'zod';
import { recipeSummarySchema } from './recipe.js';

export const collectionNameSchema = z.string().trim().min(1).max(60);

export const createCollectionSchema = z.object({
  name: collectionNameSchema,
  /** Recipes to put in it straight away, in this order. */
  recipeIds: z.array(z.string()).max(200).optional(),
});
export type CreateCollection = z.infer<typeof createCollectionSchema>;

export const renameCollectionSchema = z.object({ name: collectionNameSchema });

export const collectionRecipeInputSchema = z.object({ recipeId: z.string() });

/** The whole order; recipes left out keep their place after these. */
export const collectionOrderSchema = z.object({
  recipeIds: z.array(z.string()).max(2000),
});

export const collectionListQuerySchema = z.object({
  /** Also say whether each collection holds this recipe. */
  recipe: z.string().optional(),
});

/** What a collection's cover shows: a recipe's photo, or its drawing. */
export const collectionCoverSchema = z.object({
  recipeId: z.string(),
  title: z.string(),
  tags: z.array(z.string()),
  imageUrl: z.string().nullable(),
});

export const collectionSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  recipeCount: z.number(),
  cover: collectionCoverSchema.nullable(),
  /** Only when the list was asked about a recipe. */
  hasRecipe: z.boolean().optional(),
  updatedAt: z.iso.datetime(),
});
export type CollectionSummary = z.infer<typeof collectionSummarySchema>;

export const collectionSchema = z.object({
  id: z.string(),
  name: z.string(),
  /** In the owner's order. Recipes they can no longer see are left out. */
  recipes: z.array(recipeSummarySchema),
  updatedAt: z.iso.datetime(),
});
export type Collection = z.infer<typeof collectionSchema>;
