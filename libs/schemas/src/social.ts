import { z } from 'zod';
import { recipeSummarySchema } from './recipe.js';

/** A cook as listed among followers or people followed. */
export const cookSchema = z.object({
  id: z.string(),
  name: z.string(),
  bio: z.string().nullable(),
  /** Someone on another server (Mastodon…): their handle and profile page. */
  remote: z
    .object({ handle: z.string().nullable(), url: z.string().nullable() })
    .nullish(),
});
export type Cook = z.infer<typeof cookSchema>;

/**
 * A cook's profile. Anyone signed in can see the counts; only the cook
 * themselves can see who their followers are.
 */
export const cookProfileSchema = cookSchema.extend({
  followers: z.number().int(),
  following: z.number().int(),
  /** Whether this is the person asking. */
  isMe: z.boolean(),
  /** Whether the person asking follows them. */
  followedByMe: z.boolean(),
  /** Whether they follow the person asking. */
  followsMe: z.boolean(),
  /** Their public recipes, newest first. Never unlisted or private ones. */
  recipes: z.array(recipeSummarySchema),
});
export type CookProfile = z.infer<typeof cookProfileSchema>;

/** Looking for cooks on this server by name or username. */
export const cookSearchQuerySchema = z.object({
  q: z.string().trim().min(1).max(100),
});

/** A cook found by name: enough to tell people apart and follow them. */
export const cookMatchSchema = cookSchema.extend({
  /** Their fediverse username here, if they've picked one. */
  username: z.string().nullable(),
  publicRecipes: z.number().int(),
  followedByMe: z.boolean(),
});
export type CookMatch = z.infer<typeof cookMatchSchema>;

/** After following or unfollowing. */
export const followStateSchema = z.object({
  followedByMe: z.boolean(),
  followers: z.number().int(),
});
export type FollowState = z.infer<typeof followStateSchema>;

export const feedQuerySchema = z.object({
  /** The `next` value from the previous page. */
  before: z.string().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type FeedQuery = z.input<typeof feedQuerySchema>;

/** Public recipes from the cooks someone follows, newest first. */
export const feedPageSchema = z.object({
  recipes: z.array(recipeSummarySchema),
  /** Pass as `before` for the next page; null at the end. */
  next: z.string().nullable(),
});
export type FeedPage = z.infer<typeof feedPageSchema>;
