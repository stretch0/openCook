import { passkey } from '@better-auth/passkey';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import { anonymous } from 'better-auth/plugins';
import { type Db, schema } from '@opencook/db';
import type { Config } from './config.js';
import { HttpError } from './services/errors.js';
import {
  GUEST_EMAIL_DOMAIN,
  GUEST_NAME,
  IDLE_GUEST_TTL_MS,
  accountCount,
  mergeGuestInto,
} from './services/guests.js';
import { createHousehold } from './services/households.js';
import {
  findUsableInvite,
  inviteCodeFrom,
  markInviteUsed,
} from './services/invites.js';

export type Auth = ReturnType<typeof createAuth>;

/** How many guests one address can start, per hour. */
export const GUESTS_PER_HOUR = 20;

export function createAuth(
  db: Db,
  config: Config,
  {
    /** Off in tests, which sign up several people at once. */
    rateLimit = true,
    /** On even outside production; for testing the limits. */
    forceRateLimit = false,
  } = {},
) {
  return betterAuth({
    appName: config.instanceName,
    baseURL: config.origin,
    basePath: '/api/auth',
    secret: config.authSecret,
    trustedOrigins: config.trustedOrigins,
    // Signed in for 90 days since last use (Better Auth's default is 7).
    // Guests have no way back in once their session goes, so it matches
    // how long an idle guest is kept (IDLE_GUEST_TTL_MS).
    session: { expiresIn: IDLE_GUEST_TTL_MS / 1000 },
    database: drizzleAdapter(db, {
      provider: 'sqlite',
      schema: {
        user: schema.user,
        session: schema.session,
        account: schema.account,
        verification: schema.verification,
        passkey: schema.passkey,
      },
    }),
    emailAndPassword: { enabled: config.passwordLogin },
    rateLimit: rateLimit
      ? {
          ...(forceRateLimit ? { enabled: true } : {}),
          customRules: {
            '/sign-in/anonymous': { window: 60 * 60, max: GUESTS_PER_HOUR },
          },
        }
      : { enabled: false },
    // The app sets X-Forwarded-For itself unless TRUST_PROXY is on (see app.ts).
    advanced: { ipAddress: { ipAddressHeaders: ['x-forwarded-for'] } },
    plugins: [
      passkey({
        rpID: config.rpId,
        rpName: config.instanceName,
        origin: config.trustedOrigins,
      }),
      // Guests (services/guests.ts). The web app signs someone in as a
      // guest the first time they save something without an account.
      anonymous({
        emailDomainName: GUEST_EMAIL_DOMAIN,
        generateName: () => GUEST_NAME,
        // A guest signed in to an account they already had: what they made
        // as a guest moves to it, then the plugin deletes the guest.
        onLinkAccount: ({ anonymousUser, newUser }) => {
          if (newUser.user.isAnonymous) return;
          mergeGuestInto(db, anonymousUser.user.id, newUser.user.id);
        },
      }),
    ],
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== '/sign-in/anonymous') return;
        if (!config.guestAccess) {
          throw new APIError('FORBIDDEN', {
            message: 'Sign in or create an account to save things here.',
          });
        }
        // The first account is the admin's, made on purpose.
        if (accountCount(db) === 0) {
          throw new APIError('FORBIDDEN', {
            message: 'This openCook has not been set up yet.',
          });
        }
      }),
    },
    user: {
      additionalFields: {
        role: { type: 'string', input: false, defaultValue: 'member' },
        units: { type: 'string', defaultValue: 'metric' },
        timezone: { type: 'string', defaultValue: 'UTC' },
      },
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user, ctx) => {
            // Guests are never admins and need no invite; signing up later
            // is where those are checked (upgradeGuest).
            if ((user as { isAnonymous?: boolean }).isAnonymous) {
              return { data: { ...user, role: 'member' } };
            }
            if (accountCount(db) === 0) {
              return {
                data: {
                  ...user,
                  role: config.firstUserAdmin ? 'admin' : 'member',
                },
              };
            }
            if (config.inviteOnly) {
              try {
                findUsableInvite(db, inviteCodeFrom(ctx?.body), user.email);
              } catch (e) {
                if (e instanceof HttpError) {
                  throw new APIError('FORBIDDEN', { message: e.message });
                }
                throw e;
              }
            }
            return { data: { ...user, role: 'member' } };
          },
          after: async (user, ctx) => {
            createHousehold(db, user.id);
            const code = inviteCodeFrom(ctx?.body);
            if (code) markInviteUsed(db, code, user.id);
          },
        },
      },
    },
  });
}

/** Better Auth's own password hashing, for upgrading a guest in place. */
export async function passwordHasher(auth: Auth) {
  const ctx = await auth.$context;
  return {
    hash: (password: string) => ctx.password.hash(password),
    minLength: ctx.password.config.minPasswordLength,
    maxLength: ctx.password.config.maxPasswordLength,
  };
}
