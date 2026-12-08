import { eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { type Db, schema } from '@opencook/db';
import { handleMcpRequest, type OpenCookServices } from '@opencook/mcp';
import { today } from '@opencook/domain';
import { importRecipeFromUrl } from '@opencook/recipe-import';
import { type Config, forRequest } from '../config.js';
import type { AppEnv } from '../context.js';
import {
  addToCollection,
  createCollection,
  getCollection,
  listCollections,
  removeFromCollection,
} from '../services/collections.js';
import { HttpError } from '../services/errors.js';
import { downloadImage } from '../services/images.js';
import { needsAccount } from '../services/guests.js';
import { searchPhotos, usePhoto } from '../services/photos.js';
import { householdOf, householdRecipeIds } from '../services/households.js';
import { mergeItems, previewItems } from '../services/items.js';
import {
  addRecipeToList,
  addToList,
  checkListItems,
  getList,
  listLists,
  purchaseHistory,
  removeListItems,
  updateListItem,
} from '../services/shopping.js';
import {
  type Viewer,
  createRecipe,
  deleteRecipe,
  forkRecipe,
  getRecipe,
  listRecipes,
  listTags,
  logCooked,
  setNote,
  setRecipeImage,
  updateRecipe,
} from '../services/recipes.js';
import {
  getPantry,
  restockSuggestions,
  updatePantry,
} from '../services/pantry.js';
import {
  addNeedsToList,
  addPlanEntry,
  getPlan,
  removePlanEntry,
  shoppingNeeds,
  updatePlanEntry,
} from '../services/planner.js';
import {
  followCook,
  getCookProfile,
  getFeed,
  searchCooks,
  unfollowCook,
} from '../services/social.js';
import { verifyToken } from '../services/tokens.js';
import { version } from '../version.js';

function servicesFor(
  db: Db,
  config: Config,
  viewer: Viewer,
  timezone: string,
  photoFetch: typeof fetch | undefined,
): OpenCookServices {
  const fetchImage = async (url: string, ownerId: string) =>
    (
      await downloadImage(db, config.dataDir, ownerId, url, {
        allowPrivate: config.allowPrivateImports,
      })
    ).id;
  return {
    searchRecipes: (q) => listRecipes(db, viewer, q),
    getRecipe: (id) => getRecipe(db, viewer, id),
    listTags: () => listTags(db, viewer),
    createRecipe: (input) => createRecipe(db, viewer, input, { fetchImage }),
    updateRecipe: (id, input) =>
      updateRecipe(db, viewer, id, input, { fetchImage }),
    deleteRecipe: (id) => deleteRecipe(db, viewer, id),
    setNote: (id, text) => setNote(db, viewer, id, text),
    logCooked: (id, input) => logCooked(db, viewer, id, input),
    forkRecipe: (id) => forkRecipe(db, viewer, id, config.origin),
    photos: config.pexelsApiKey
      ? {
          search: (q, page) =>
            searchPhotos(q, page, {
              apiKey: config.pexelsApiKey,
              fetchImpl: photoFetch,
            }),
          useForRecipe: async (recipeId, photoId) => {
            // Check it's theirs before downloading anything.
            if (!getRecipe(db, viewer, recipeId).mine) {
              throw new HttpError(
                403,
                'Only the owner can change this recipe.',
              );
            }
            const image = await usePhoto(
              db,
              config.dataDir,
              viewer.userId,
              photoId,
              {
                apiKey: config.pexelsApiKey,
                fetchImpl: photoFetch,
                allowPrivate: config.allowPrivateImports,
              },
            );
            return setRecipeImage(db, viewer, recipeId, image.id);
          },
        }
      : undefined,
    listLists: () => listLists(db, viewer),
    getList: (id) => getList(db, viewer, id),
    addToList: (id, entries) => addToList(db, viewer, id, entries),
    updateListItem: (id, line, patch) =>
      updateListItem(db, viewer, id, line, patch),
    removeListItems: (id, ids) => removeListItems(db, viewer, id, ids),
    checkListItems: (id, ids, checked) =>
      checkListItems(db, viewer, id, ids, checked, 'mcp'),
    addRecipeToList: (id, input) => addRecipeToList(db, viewer, id, input),
    purchaseHistory: (input) => purchaseHistory(db, viewer, input),
    previewItems: (names) => previewItems(db, viewer.householdId, names),
    mergeItems: (from, into) =>
      mergeItems(
        db,
        viewer.householdId,
        from,
        into,
        householdRecipeIds(db, viewer.householdId),
      ),
    getPlan: (input) =>
      getPlan(db, viewer, { ...input, today: today(timezone) }),
    addPlanEntry: (input) => addPlanEntry(db, viewer, input, today(timezone)),
    updatePlanEntry: (id, patch) => updatePlanEntry(db, viewer, id, patch),
    removePlanEntry: (id) => removePlanEntry(db, viewer, id),
    shoppingNeeds: (selection) => shoppingNeeds(db, viewer, selection),
    addNeedsToList: (input) => addNeedsToList(db, viewer, input),
    getPantry: () => getPantry(db, viewer),
    updatePantry: (input) => updatePantry(db, viewer, input),
    restockSuggestions: () => restockSuggestions(db, viewer),
    listCollections: () => listCollections(db, viewer),
    getCollection: (id) => getCollection(db, viewer, id),
    createCollection: (input) => createCollection(db, viewer, input),
    addToCollection: (id, recipeIds) =>
      addToCollection(db, viewer, id, recipeIds),
    removeFromCollection: (id, recipeIds) =>
      removeFromCollection(db, viewer, id, recipeIds),
    importFromUrl: (url) =>
      importRecipeFromUrl(url, { allowPrivate: config.allowPrivateImports }),
    getFeed: (query) => getFeed(db, viewer, query),
    getCook: (id) => getCookProfile(db, viewer, id),
    findCooks: (q) => searchCooks(db, viewer, q, new URL(config.origin).host),
    followCook: (id) => followCook(db, viewer, id),
    unfollowCook: (id) => unfollowCook(db, viewer, id),
  };
}

/**
 * The MCP endpoint AI assistants connect to, at /mcp. Authenticated with a
 * personal API token (Settings → AI assistants) sent as a Bearer token.
 */
export const mcpRoutes = (photoFetch?: typeof fetch) =>
  new Hono<AppEnv>()
    // Bearer tokens, never cookies, so browser-based clients may call it.
    .use(
      '*',
      cors({
        origin: '*',
        allowMethods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
        allowHeaders: [
          'content-type',
          'authorization',
          'mcp-protocol-version',
          'mcp-session-id',
          'last-event-id',
        ],
        exposeHeaders: ['www-authenticate', 'mcp-session-id'],
        maxAge: 86400,
      }),
    )
    .all('/', async (c) => {
      const db = c.get('db');
      const config = c.get('config');
      const header = c.req.header('authorization') ?? '';
      const token = header.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
      const grant = token ? verifyToken(db, token) : null;
      if (!grant) {
        // Points apps at the discovery document, which leads them to sign-in.
        const metadata = `${forRequest(config, c.req.url).origin}/.well-known/oauth-protected-resource/mcp`;
        c.header(
          'WWW-Authenticate',
          `Bearer resource_metadata="${metadata}"${token ? ', error="invalid_token"' : ''}`,
        );
        return c.json(
          {
            error:
              'Sign in to openCook from your AI app, or send an API token as "Authorization: Bearer ock_…" (Settings → AI assistants).',
          },
          401,
        );
      }
      const user = db
        .select({
          units: schema.user.units,
          timezone: schema.user.timezone,
          isAnonymous: schema.user.isAnonymous,
        })
        .from(schema.user)
        .where(eq(schema.user.id, grant.userId))
        .get();
      if (!user) return c.json({ error: 'Unauthorized' }, 401);
      // Guests can't make tokens; this keeps it so if one ever had one.
      if (user.isAnonymous) {
        const e = needsAccount('connect AI assistants');
        return c.json({ error: e.message }, e.status);
      }
      const viewer = {
        userId: grant.userId,
        householdId: householdOf(db, grant.userId),
      };
      return handleMcpRequest(c.req.raw, {
        services: servicesFor(db, config, viewer, user.timezone, photoFetch),
        scopes: grant.scopes,
        preference: user.units,
        origin: config.origin,
        version,
      });
    });
