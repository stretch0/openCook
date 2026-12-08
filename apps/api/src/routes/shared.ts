import { Hono } from 'hono';
import type { Recipe } from '@opencook/schemas';
import type { Auth } from '../auth.js';
import type { Config } from '../config.js';
import type { AppEnv } from '../context.js';
import type { Db } from '@opencook/db';
import { HttpError } from '../services/errors.js';
import {
  appPreview,
  recipePreview,
  withLinkPreview,
} from '../services/link-preview.js';
import {
  renderNotFound,
  renderRecipePage,
  sharedRecipe,
} from '../services/public-page.js';

/**
 * /recipes/:id, the one address for a recipe, in the app and to share.
 *
 * - Signed in: the app, with the recipe's link preview when it's shared.
 * - Signed out, and the recipe is unlisted or public: the recipe rendered on
 *   the server (services/public-page.ts), with its preview and JSON-LD, so
 *   anyone with the link can read it and any recipe app can import it.
 * - Signed out otherwise: "not found", with a link to sign in (it may be
 *   theirs, and private).
 *
 * /r/:id, the old share address, redirects here.
 */
export function recipePageRoutes(
  db: Db,
  config: Config,
  auth: Auth,
  indexHtml: string | undefined,
) {
  const app = (path: string, recipe: Recipe | null) =>
    withLinkPreview(
      indexHtml as string,
      recipe
        ? recipePreview(config.origin, recipe)
        : appPreview(config.origin, path),
    );

  return new Hono<AppEnv>()
    .get('/r/:id', (c) => {
      const query = new URL(c.req.url).search;
      return c.redirect(
        `/recipes/${encodeURIComponent(c.req.param('id'))}${query}`,
        301,
      );
    })
    .get('/recipes/:id', async (c, next) => {
      c.header('Cache-Control', 'no-cache');
      c.header('Vary', 'Cookie');
      const id = c.req.param('id');
      let recipe: Recipe | null = null;
      try {
        recipe = sharedRecipe(db, id);
      } catch (e) {
        // Private, or no such recipe: nothing to show signed out.
        if (!(e instanceof HttpError && e.status === 404)) throw e;
      }
      const session = await auth.api.getSession({
        headers: c.req.raw.headers,
      });
      // Signed out on an instance that lets anyone in as a guest: the app
      // itself, which reads shared recipes without a session (signed-out.ts).
      const asApp = indexHtml !== undefined && config.guestAccess;
      if (!session && recipe && !asApp) {
        const servings = Number(c.req.query('servings')) || undefined;
        return c.html(
          renderRecipePage(recipe, {
            origin: config.origin,
            instanceName: config.instanceName,
            servings,
          }),
        );
      }
      // New recipe (/recipes/new): the app, for a guest-to-be.
      if (!session && !recipe && !(asApp && id === 'new')) {
        return c.html(renderNotFound(config.instanceName, c.req.path), 404);
      }
      if (indexHtml === undefined) return next();
      return c.html(app(c.req.path, recipe));
    });
}
