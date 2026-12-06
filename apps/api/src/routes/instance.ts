import { count } from 'drizzle-orm';
import { Hono } from 'hono';
import { schema } from '@opencook/db';
import type { InstanceInfo } from '@opencook/schemas';
import type { AppEnv } from '../context.js';
import { DEMO_LOGIN } from '../demo/seed.js';
import { version } from '../version.js';

export const instanceRoutes = new Hono<AppEnv>().get('/', (c) => {
  const config = c.get('config');
  const [{ users }] = c
    .get('db')
    .select({ users: count() })
    .from(schema.user)
    .all();
  return c.json<InstanceInfo>({
    name: config.instanceName,
    version,
    inviteOnly: config.inviteOnly,
    passwordLogin: config.passwordLogin,
    contact: config.contact,
    needsSetup: users === 0,
    origin: config.origin,
    photoSearch: Boolean(config.pexelsApiKey),
    demo: config.demo ? DEMO_LOGIN : null,
  });
});
