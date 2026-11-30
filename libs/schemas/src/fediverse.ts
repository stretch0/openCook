import { z } from 'zod';
import { ingredientSchema } from './recipe.js';

/** The name in @username@host: lowercase letters, digits and underscores. */
export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(
    /^[a-z0-9_]{1,30}$/,
    'Use up to 30 lowercase letters, numbers and underscores.',
  );

export const fediverseSettingsSchema = z.object({
  enabled: z.boolean(),
  username: z.string().nullable(),
  /** "@andrew@cook.example", once there's a username. */
  handle: z.string().nullable(),
  /** A free username to offer when there isn't one yet. */
  suggestedUsername: z.string(),
  /** People on other servers following them. */
  followers: z.number(),
});
export type FediverseSettings = z.infer<typeof fediverseSettingsSchema>;

export const updateFediverseSchema = z.object({
  enabled: z.boolean(),
  username: usernameSchema.optional(),
});

/** A cook on another server, as seen from here. */
export const remoteCookSchema = z.object({
  /** Their ActivityPub actor id. */
  uri: z.string(),
  name: z.string(),
  /** "@ada@cook.example", when their server says. */
  handle: z.string().nullable(),
  /** Their profile page. */
  url: z.string().nullable(),
  summary: z.string().nullable(),
  /** Whether the viewer follows them: waiting for their server, or yes. */
  status: z.enum(['pending', 'accepted']).nullable(),
});
export type RemoteCook = z.infer<typeof remoteCookSchema>;

export const remoteCookRefSchema = z.object({
  /** A handle (@name@server), or a profile or actor URL. */
  ref: z.string().trim().min(3).max(500),
});

/** A recipe from a cook on another server, read from its page there. */
export const remoteRecipeSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  imageUrl: z.string().nullable(),
  servings: z.number(),
  prepMinutes: z.number().nullable(),
  cookMinutes: z.number().nullable(),
  cuisine: z.string().nullable(),
  tags: z.array(z.string()),
  ingredients: z.array(ingredientSchema),
  steps: z.array(z.string()),
  /** Its page on their server. */
  url: z.string(),
  owner: z.object({
    uri: z.string(),
    name: z.string(),
    handle: z.string().nullable(),
    url: z.string().nullable(),
  }),
  publishedAt: z.iso.datetime(),
});
export type RemoteRecipe = z.infer<typeof remoteRecipeSchema>;
