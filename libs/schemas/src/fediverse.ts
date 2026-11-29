import { z } from 'zod';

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
