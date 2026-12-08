import { createMiddleware } from 'hono/factory';
import type { Db } from '@opencook/db';
import type { Auth } from './auth.js';
import type { Config } from './config.js';
import { needsAccount } from './services/guests.js';

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  role: string;
  units: string;
  timezone: string;
  /** A guest, not (yet) an account. See services/guests.ts. */
  isAnonymous?: boolean | null;
};

export type AppEnv = {
  Variables: {
    db: Db;
    config: Config;
    auth: Auth;
    user: SessionUser | null;
  };
};

export type AuthedEnv = {
  Variables: AppEnv['Variables'] & { user: SessionUser };
};

export const requireUser = createMiddleware<AuthedEnv>(async (c, next) => {
  if (!c.get('user')) return c.json({ error: 'Unauthorized' }, 401);
  return next();
});

export const requireAdmin = createMiddleware<AuthedEnv>(async (c, next) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'Unauthorized' }, 401);
  if (user.role !== 'admin') return c.json({ error: 'Forbidden' }, 403);
  return next();
});

/**
 * For what only an account can do (API tokens, AI assistants, the
 * fediverse, sharing, household invites): 401 without a session, and a 403
 * asking guests to sign up, e.g. requireAccount('connect AI assistants').
 */
export const requireAccount = (action: string) =>
  createMiddleware<AuthedEnv>(async (c, next) => {
    const user = c.get('user');
    if (!user) return c.json({ error: 'Unauthorized' }, 401);
    if (user.isAnonymous) {
      const e = needsAccount(action);
      return c.json({ error: e.message }, e.status);
    }
    return next();
  });
