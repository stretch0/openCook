import { createMiddleware } from 'hono/factory';
import type { AppEnv } from '../context.js';

/**
 * What visitors can't do on the public demo, where everyone shares one
 * login: make accounts or change the login, keep a way back in (API tokens,
 * connecting an AI assistant), store their own files (uploads, imports from
 * a file), reach other servers (the fediverse) or use admin tools.
 * Everything else works, and is undone by the nightly reset.
 */
const ALLOWED_AUTH = new Set(['/api/auth/sign-in/email', '/api/auth/sign-out']);

const BLOCKED: [method: string, path: RegExp][] = [
  ['*', /^\/api\/admin(\/|$)/],
  ['*', /^\/api\/tokens(\/|$)/],
  ['*', /^\/api\/oauth(\/|$)/],
  ['*', /^\/oauth(\/|$)/],
  ['POST', /^\/api\/images\/?$/],
  ['POST', /^\/api\/photos\/use$/],
  ['POST', /^\/api\/transfer\/import$/],
  ['PUT', /^\/api\/fediverse\/?$/],
  ['*', /^\/api\/remote\//],
  ['POST', /^\/api\/household\/(join|leave)$/],
];

export const demoLimits = createMiddleware<AppEnv>(async (c, next) => {
  const { method, path } = c.req;
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return next();
  }
  const blocked = path.startsWith('/api/auth/')
    ? !ALLOWED_AUTH.has(path)
    : BLOCKED.some(([m, re]) => (m === '*' || m === method) && re.test(path));
  if (!blocked) return next();
  return c.json(
    {
      error:
        "That's turned off on the demo. Run your own openCook to try it: see github.com/stretch0/openCook.",
    },
    403,
  );
});
