import { z } from 'zod';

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
  /** Whether people on this server can find them by name. */
  findable: z.boolean(),
});
export type Me = z.infer<typeof meSchema>;

export const BIO_MAX = 200;

export const updateMeSchema = meSchema
  .pick({ name: true, units: true, timezone: true, findable: true })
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
