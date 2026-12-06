import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { serveStatic } from '@hono/node-server/serve-static';
import { getConnInfo } from '@hono/node-server/conninfo';
import { type Context, Hono } from 'hono';
import { logger } from 'hono/logger';
import { ZodError } from 'zod';
import type { Db } from '@opencook/db';
import { FetchError } from '@opencook/recipe-import';
import type { Auth } from './auth.js';
import type { Config } from './config.js';
import type { AppEnv } from './context.js';
import { securityHeaders } from './security-headers.js';
import { demoLimits } from './demo/limits.js';
import { HttpError } from './services/errors.js';
import { invitePreviewForLink } from './services/households.js';
import {
  appPreview,
  invitePreview,
  withLinkPreview,
} from './services/link-preview.js';
import { adminRoutes } from './routes/admin.js';
import { cookRoutes } from './routes/cooks.js';
import { collectionRoutes } from './routes/collections.js';
import { householdRoutes } from './routes/household.js';
import { listRoutes, purchaseRoutes } from './routes/lists.js';
import { pantryRoutes, planRoutes } from './routes/plan.js';
import { imageRoutes } from './routes/images.js';
import { photoRoutes } from './routes/photos.js';
import { federation } from '@fedify/hono';
import {
  type FederationOptions,
  createOpenCookFederation,
} from './federation/federation.js';
import { publishRecipes } from './federation/publish.js';
import { DbKvStore, DbMessageQueue } from './federation/store.js';
import { fediverseRoutes, profilePageRoutes } from './routes/fediverse.js';
import { remoteRoutes } from './routes/remote.js';
import { sharedRecipeRoutes } from './routes/shared.js';
import { instanceRoutes } from './routes/instance.js';
import { itemRoutes } from './routes/items.js';
import { mcpRoutes } from './routes/mcp.js';
import { consentRoutes, oauthRoutes, wellKnownRoutes } from './routes/oauth.js';
import { meRoutes } from './routes/me.js';
import { recipeRoutes } from './routes/recipes.js';
import { sectionRoutes, shopRoutes } from './routes/shops.js';
import { tokenRoutes } from './routes/tokens.js';
import { awakeRoute, pushRoutes, timerRoutes } from './routes/timers.js';
import { TimerBell } from './services/timers.js';
import { transferRoutes } from './routes/transfer.js';

export function createApp({
  db,
  auth,
  config,
  clientFetch,
  photoFetch,
  federation: federationOptions = {},
  timers = new TimerBell(db, config),
}: {
  db: Db;
  auth: Auth;
  config: Config;
  /** How client metadata documents are fetched; for tests. */
  clientFetch?: typeof fetch;
  /** How the photo library is reached; for tests. */
  photoFetch?: typeof fetch;
  /**
   * Federation settings, for tests: `queue: false` delivers during the
   * request instead of from the database queue.
   */
  federation?: Partial<Omit<FederationOptions, 'kv' | 'queue'>> & {
    queue?: false;
  };
  /** Rings kitchen timers by notification. */
  timers?: TimerBell;
}) {
  const app = new Hono<AppEnv>();
  const indexHtml = config.webDir ? readIndexHtml(config.webDir) : undefined;
  app.use('*', securityHeaders(config, indexHtml));

  // ActivityPub: WebFinger, NodeInfo, actors, inboxes. Fedify answers only
  // its own paths and passes everything else on.
  const { queue, ...fedOptions } = federationOptions;
  const fed = createOpenCookFederation(db, config, {
    kv: new DbKvStore(db),
    queue: queue === false ? undefined : new DbMessageQueue(db),
    ...fedOptions,
  });
  publishRecipes(fed, db, config);
  app.use(
    '*',
    federation(fed, () => undefined),
  );

  if (config.logRequests) app.use(logger());

  app.use('/api/*', async (c, next) => {
    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    c.set('user', session?.user ?? null);
    c.set('db', db);
    c.set('config', config);
    await next();
  });
  for (const path of [
    '/mcp',
    '/oauth/*',
    '/.well-known/*',
    '/r/*',
    '/@*',
    '/ap/*',
  ]) {
    app.use(path, async (c, next) => {
      c.set('user', null);
      c.set('db', db);
      c.set('config', config);
      await next();
    });
  }

  if (config.demo) {
    app.use('/api/*', demoLimits);
    app.use('/oauth/*', demoLimits);
  }

  app.onError((err, c) => {
    if (err instanceof HttpError) {
      return c.json({ error: err.message, details: err.details }, err.status);
    }
    if (err instanceof ZodError) {
      return c.json({ error: 'Invalid request', details: err.issues }, 422);
    }
    if (err instanceof FetchError) return c.json({ error: err.message }, 502);
    console.error(err);
    return c.json({ error: 'Something went wrong' }, 500);
  });

  app.on(['GET', 'POST'], '/api/auth/*', (c) =>
    auth.handler(withClientIp(c.req.raw, config.trustProxy ? null : c)),
  );
  app.get('/api/health', (c) => c.json({ ok: true }));
  app.route('/api/instance', instanceRoutes);
  app.route('/api/me', meRoutes);
  app.route('/api/admin', adminRoutes);
  app.route('/api/recipes', recipeRoutes);
  app.route('/api/cooks', cookRoutes);
  app.route('/api/collections', collectionRoutes);
  app.route('/api/items', itemRoutes);
  app.route('/api/household', householdRoutes);
  app.route('/api/lists', listRoutes);
  app.route('/api/sections', sectionRoutes);
  app.route('/api/shops', shopRoutes);
  app.route('/api/purchases', purchaseRoutes);
  app.route('/api/plan', planRoutes);
  app.route('/api/pantry', pantryRoutes);
  app.route('/api/tokens', tokenRoutes);
  app.route('/api/push', pushRoutes);
  app.route('/api/timers/awake', awakeRoute(timers));
  app.route('/api/timers', timerRoutes(timers));
  app.route('/api/transfer', transferRoutes);
  app.route('/api/images', imageRoutes);
  app.route('/api/photos', photoRoutes(photoFetch));
  app.route('/api/oauth', consentRoutes(clientFetch));
  app.route('/mcp', mcpRoutes(photoFetch));
  app.route('/oauth', oauthRoutes());
  app.route('/.well-known', wellKnownRoutes);
  app.route('/r', sharedRecipeRoutes);
  app.route('/api/fediverse', fediverseRoutes);
  app.route('/api/remote', remoteRoutes(fed));
  app.route('/', profilePageRoutes);
  app.all('/api/*', (c) => c.json({ error: 'Not found' }, 404));

  if (config.webDir && indexHtml !== undefined) {
    serveWeb(app, db, config, indexHtml);
  }

  return app;
}

/**
 * Better Auth rate-limits by client IP, read from X-Forwarded-For. Unless a
 * trusted proxy sets that header, replace it with the socket address so
 * clients cannot spoof it.
 */
function withClientIp(req: Request, c: Context | null) {
  if (!c) return req;
  let address: string | undefined;
  try {
    address = getConnInfo(c).remote.address;
  } catch {
    // No socket, e.g. in tests using app.request().
  }
  const headers = new Headers(req.headers);
  if (address) headers.set('x-forwarded-for', address);
  else headers.delete('x-forwarded-for');
  return new Request(req, { headers });
}

/** Serves the built PWA, falling back to index.html for client-side routes. */
function readIndexHtml(webDir: string) {
  const indexPath = join(webDir, 'index.html');
  if (!existsSync(indexPath)) {
    console.warn(`WEB_DIR is set but ${indexPath} does not exist`);
    return undefined;
  }
  return readFileSync(indexPath, 'utf8');
}

function serveWeb(
  app: Hono<AppEnv>,
  db: Db,
  config: Config,
  indexHtml: string,
) {
  const webDir = config.webDir as string;
  const page = withLinkPreview(indexHtml, appPreview(config.origin));
  // An invite previews as an invite in chat apps, not as the app.
  app.get('/join/:code', (c) => {
    const code = c.req.param('code');
    c.header('Cache-Control', 'no-cache');
    return c.html(
      withLinkPreview(
        indexHtml,
        invitePreview(config.origin, code, invitePreviewForLink(db, code)),
      ),
    );
  });
  app.get('/', (c) => {
    c.header('Cache-Control', 'no-cache');
    return c.html(page);
  });
  app.use(
    '*',
    serveStatic({
      root: webDir,
      onFound: (path, c) => {
        // The service worker and HTML must always be revalidated; hashed assets can be cached forever.
        c.header(
          'Cache-Control',
          path.includes('/assets/')
            ? 'public, max-age=31536000, immutable'
            : 'no-cache',
        );
      },
    }),
  );
  app.get('*', (c) => c.html(page));
}
