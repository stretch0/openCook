import { Hono } from 'hono';
import type { InstanceInfo } from '@opencook/schemas';
import type { AppEnv } from '../context.js';
import { DEMO_LOGIN } from '../demo/seed.js';
import { accountCount } from '../services/guests.js';
import { version } from '../version.js';

export const instanceRoutes = new Hono<AppEnv>().get('/', (c) => {
  const config = c.get('config');
  // Guests don't count: the first account is still the admin's.
  const needsSetup = accountCount(c.get('db')) === 0;
  return c.json<InstanceInfo>({
    name: config.instanceName,
    version,
    inviteOnly: config.inviteOnly,
    passwordLogin: config.passwordLogin,
    contact: config.contact,
    needsSetup,
    guestAccess: config.guestAccess && !needsSetup,
    origin: config.origin,
    photoSearch: Boolean(config.pexelsApiKey),
    demo: config.demo ? DEMO_LOGIN : null,
  });
});
