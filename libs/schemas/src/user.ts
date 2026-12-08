import { z } from 'zod';
import { visibilitySchema } from './recipe.js';

export const unitsSchema = z.enum(['metric', 'imperial']);
export type Units = z.infer<typeof unitsSchema>;

export const roleSchema = z.enum(['admin', 'member']);
export type Role = z.infer<typeof roleSchema>;

export const meSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.email(),
  role: roleSchema,
  units: unitsSchema,
  timezone: z.string(),
  /** A short line about them, shown on their profile. */
  bio: z.string().nullable(),
  /**
   * A guest: someone using openCook without an account, made the first time
   * they saved something. They can sign up and keep everything.
   */
  isAnonymous: z.boolean(),
  /** Whether people on this server can find them by name. */
  findable: z.boolean(),
  /** Who can see a recipe they make, until they change it. */
  newRecipeVisibility: visibilitySchema,
});
export type Me = z.infer<typeof meSchema>;

/**
 * A guest signing up: their guest account becomes a full one in place,
 * keeping its id and everything in it. Without a password, they must have
 * added a passkey first.
 */
export const upgradeGuestSchema = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: z.string().min(8).max(128).optional(),
  /** Needed when the instance is invite-only. */
  inviteCode: z.string().trim().max(100).optional(),
  timezone: z.string().max(100).optional(),
});
export type UpgradeGuest = z.infer<typeof upgradeGuestSchema>;

export const BIO_MAX = 200;

export const updateMeSchema = meSchema
  .pick({
    name: true,
    units: true,
    timezone: true,
    findable: true,
    newRecipeVisibility: true,
  })
  .extend({ bio: z.string().trim().max(BIO_MAX).nullable() })
  .partial();
export type UpdateMe = z.infer<typeof updateMeSchema>;

/** Instance settings the web app needs before anyone signs in. */
export const instanceInfoSchema = z.object({
  name: z.string(),
  version: z.string(),
  inviteOnly: z.boolean(),
  passwordLogin: z.boolean(),
  /** How to reach whoever runs this instance, shown before sign-up. */
  contact: z.string().nullable(),
  /** True until the first account has been created. */
  needsSetup: z.boolean(),
  /**
   * Whether people can use openCook without an account, as guests made the
   * first time they save something.
   */
  guestAccess: z.boolean(),
  /**
   * The address people should use (ORIGIN), for links to share. The app may
   * be open at an older address the server still answers on.
   */
  origin: z.string(),
  /** Whether this server can search a photo library for recipe pictures. */
  photoSearch: z.boolean(),
  /** On a public demo, the login everyone shares; null otherwise. */
  demo: z.object({ email: z.string(), password: z.string() }).nullable(),
});
export type InstanceInfo = z.infer<typeof instanceInfoSchema>;
