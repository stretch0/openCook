import { resolve } from 'node:path';
import { z } from 'zod';

const bool = z
  .enum(['true', 'false', '1', '0'])
  .transform((v) => v === 'true' || v === '1');

const envSchema = z.object({
  NODE_ENV: z.string().default('development'),
  PORT: z.coerce.number().int().default(3000),
  /** Public URL the app is served from. Used for auth cookies and passkeys. */
  ORIGIN: z.url().default('http://localhost:3000'),
  /** Extra origins allowed to call the API, comma separated. */
  TRUSTED_ORIGINS: z.string().default(''),
  /**
   * Older addresses this server still answers on, comma separated, e.g. the
   * Fly address after moving to your own domain. AI assistants connected
   * through one keep working: sign-in for them names the address they used.
   */
  ORIGIN_ALIASES: z.string().default(''),
  /** WebAuthn relying party id. Defaults to the ORIGIN hostname. */
  RP_ID: z.string().optional(),
  BETTER_AUTH_SECRET: z.string().min(32).optional(),
  DATA_DIR: z.string().default('./data'),
  DATABASE_URL: z.string().optional(),
  MIGRATIONS_DIR: z.string().default('libs/db-migrations/migrations'),
  /** Built web app to serve. Leave unset in development (Vite serves it). */
  WEB_DIR: z.string().optional(),
  INSTANCE_NAME: z.string().default('openCook'),
  /** How members can reach whoever runs this instance, e.g. an email address. */
  INSTANCE_CONTACT: z.string().optional(),
  FIRST_USER_ADMIN: bool.default(true),
  INVITE_ONLY: bool.default(false),
  PASSWORD_LOGIN: bool.default(true),
  LOG_REQUESTS: bool.optional(),
  /** Set when running behind a reverse proxy that sets X-Forwarded-For. */
  TRUST_PROXY: bool.default(false),
  /**
   * Let recipe and photo imports reach addresses on private networks (e.g. a
   * recipe site on your LAN). Off by default.
   */
  ALLOW_PRIVATE_IMPORTS: bool.default(false),
  /**
   * A free Pexels API key (https://www.pexels.com/api/) turns on photo
   * search for recipes without a picture. Off when unset.
   */
  PEXELS_API_KEY: z.string().trim().optional(),
  /**
   * A public demo: the database is emptied and filled with sample data on
   * start and every night, and visitors share one login. Never set this on
   * an instance with real data. See docs/DEMO.md.
   */
  DEMO_MODE: bool.default(false),
  /**
   * Set by Fly.io. While a kitchen timer is running, the server keeps a
   * request open to itself through Fly's proxy, so the machine isn't stopped
   * for being idle before the timer's notification goes out.
   */
  FLY_APP_NAME: z.string().optional(),
});

export type Config = ReturnType<typeof loadConfig>;

const DEV_SECRET = 'opencook-development-secret-do-not-use-in-production';

export function loadConfig(env: NodeJS.ProcessEnv = process.env) {
  const e = envSchema.parse(env);
  const production = e.NODE_ENV === 'production';
  if (production && !e.BETTER_AUTH_SECRET) {
    throw new Error(
      'BETTER_AUTH_SECRET must be set (at least 32 characters). Generate one with: openssl rand -base64 32',
    );
  }
  const dataDir = resolve(e.DATA_DIR);
  const aliases = e.ORIGIN_ALIASES.split(',')
    .map((o) => o.trim())
    .filter(Boolean)
    .map((o) => {
      const url = z.url().safeParse(o);
      if (!url.success) throw new Error(`ORIGIN_ALIASES: ${o} is not a URL`);
      return new URL(url.data).origin;
    });
  return {
    production,
    port: e.PORT,
    origin: e.ORIGIN,
    /** ORIGIN first, then ORIGIN_ALIASES. */
    origins: [e.ORIGIN, ...aliases],
    trustedOrigins: [
      e.ORIGIN,
      ...aliases,
      // The Vite dev server, which proxies /api to this server.
      ...(production ? [] : ['http://localhost:4200']),
      ...e.TRUSTED_ORIGINS.split(',')
        .map((o) => o.trim())
        .filter(Boolean),
    ],
    rpId: e.RP_ID ?? new URL(e.ORIGIN).hostname,
    authSecret: e.BETTER_AUTH_SECRET ?? DEV_SECRET,
    dataDir,
    databasePath: e.DATABASE_URL ?? resolve(dataDir, 'opencook.db'),
    migrationsDir: resolve(e.MIGRATIONS_DIR),
    webDir: e.WEB_DIR ? resolve(e.WEB_DIR) : undefined,
    instanceName: e.INSTANCE_NAME,
    contact: e.INSTANCE_CONTACT?.trim() || null,
    firstUserAdmin: e.FIRST_USER_ADMIN,
    inviteOnly: e.INVITE_ONLY,
    passwordLogin: e.PASSWORD_LOGIN,
    logRequests: e.LOG_REQUESTS ?? !production,
    trustProxy: e.TRUST_PROXY,
    allowPrivateImports: e.ALLOW_PRIVATE_IMPORTS,
    pexelsApiKey: e.PEXELS_API_KEY || undefined,
    demo: e.DEMO_MODE,
    /** Where to hold a request open to stay awake for timers; see FLY_APP_NAME. */
    keepAwakeOrigin: e.FLY_APP_NAME
      ? `https://${e.FLY_APP_NAME}.fly.dev`
      : undefined,
  };
}

/**
 * The config as seen by a request: with `origin` set to the alias the request
 * came in on, if it came in on one. For OAuth, whose documents must name the
 * address the AI app used (RFC 9728, RFC 8414).
 */
export function forRequest(config: Config, url: string): Config {
  const host = new URL(url).host;
  const alias = config.origins.find((o) => new URL(o).host === host);
  return alias && alias !== config.origin
    ? { ...config, origin: alias }
    : config;
}
