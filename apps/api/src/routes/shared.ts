import { Hono } from 'hono';
import type { AppEnv } from '../context.js';
import { HttpError } from '../services/errors.js';
import {
  renderNotFound,
  renderRecipePage,
  sharedRecipe,
} from '../services/public-page.js';

/** /r/:id: a shared recipe, readable signed out (see services/public-page.ts). */
export const sharedRecipeRoutes = new Hono<AppEnv>().get('/:id', (c) => {
  const config = c.get('config');
  c.header('Cache-Control', 'no-cache');
  let recipe;
  try {
    recipe = sharedRecipe(c.get('db'), c.req.param('id'));
  } catch (e) {
    if (e instanceof HttpError) {
      return c.html(renderNotFound(config.instanceName), 404);
    }
    throw e;
  }
  const servings = Number(c.req.query('servings')) || undefined;
  return c.html(
    renderRecipePage(recipe, {
      origin: config.origin,
      instanceName: config.instanceName,
      servings,
    }),
  );
});
