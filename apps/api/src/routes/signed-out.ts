import type { Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import { today } from '@opencook/domain';
import {
  itemPreviewRequestSchema,
  planQuerySchema,
  recipeListQuerySchema,
} from '@opencook/schemas';
import type { AppEnv } from '../context.js';
import { getAisleOrder } from '../services/households.js';
import { previewItems } from '../services/items.js';
import { getPantry } from '../services/pantry.js';
import { getPlan } from '../services/planner.js';
import { sharedRecipe } from '../services/public-page.js';
import {
  type Viewer,
  listRecipes,
  recipeFacetCounts,
} from '../services/recipes.js';
import { shopView } from '../services/shops.js';

/**
 * What the main screens (recipes, list, plan, pantry, discover, settings)
 * get before someone has saved anything, so they show empty rather than
 * sending people to sign in. Nobody owns anything, so these are read with a
 * viewer that matches no rows; nothing here writes. Anything not listed
 * still answers 401 (requireUser).
 *
 * The web app makes someone a guest on their first change (lib/api.ts).
 */
const NOBODY: Viewer = { userId: '', householdId: '' };

const ONGOING = {
  id: 'ongoing',
  name: 'Shopping list',
  kind: 'ongoing',
  shared: true,
  canChangeSharing: false,
};

type Read = (c: Context<AppEnv>) => Response | Promise<Response>;

const reads: [method: string, path: RegExp, read: Read][] = [
  [
    'GET',
    /^\/api\/recipes\/?$/,
    (c) =>
      c.json(
        // Discover still shows public recipes.
        listRecipes(
          c.get('db'),
          NOBODY,
          recipeListQuerySchema.parse(c.req.query()),
        ),
      ),
  ],
  [
    'GET',
    /^\/api\/recipes\/facets$/,
    (c) => c.json(recipeFacetCounts(c.get('db'), NOBODY)),
  ],
  ['GET', /^\/api\/recipes\/tags$/, (c) => c.json([])],
  // A recipe shared by link (404 for a private one), for its address.
  [
    'GET',
    /^\/api\/recipes\/[^/]+$/,
    (c) => c.json(sharedRecipe(c.get('db'), c.req.path.split('/').pop()!)),
  ],
  ['GET', /^\/api\/collections\/?$/, (c) => c.json([])],
  ['GET', /^\/api\/cooks\/feed$/, (c) => c.json({ recipes: [], next: null })],
  ['GET', /^\/api\/cooks\/me\/(followers|following)$/, (c) => c.json([])],
  ['GET', /^\/api\/remote\/following$/, (c) => c.json([])],
  ['GET', /^\/api\/lists\/?$/, (c) => c.json([{ ...ONGOING, remaining: 0 }])],
  [
    'GET',
    /^\/api\/lists\/ongoing$/,
    (c) =>
      c.json({
        ...ONGOING,
        ...shopView(c.get('db'), NOBODY),
        items: [],
        recentlyBought: [],
      }),
  ],
  [
    'GET',
    /^\/api\/plan\/?$/,
    (c) => {
      const { from, days } = planQuerySchema.parse(c.req.query());
      return c.json(
        getPlan(c.get('db'), NOBODY, { from, days, today: today() }),
      );
    },
  ],
  ['GET', /^\/api\/pantry\/?$/, (c) => c.json(getPantry(c.get('db'), NOBODY))],
  ['GET', /^\/api\/pantry\/(regulars|restock)$/, (c) => c.json([])],
  ['GET', /^\/api\/purchases\/?$/, (c) => c.json([])],
  [
    'GET',
    /^\/api\/shops\/?$/,
    (c) => c.json({ shops: [], currentShopId: null }),
  ],
  ['GET', /^\/api\/sections\/?$/, (c) => c.json([])],
  [
    'GET',
    /^\/api\/household\/aisles$/,
    (c) => c.json({ order: getAisleOrder(c.get('db'), '') }),
  ],
  ['GET', /^\/api\/items\/?$/, (c) => c.json([])],
  // Reads, though sent as a POST: what the (empty) plan needs, and what each
  // ingredient line would shop as.
  ['POST', /^\/api\/plan\/shopping\/preview$/, (c) => c.json([])],
  [
    'POST',
    /^\/api\/items\/preview$/,
    async (c) => {
      const { names } = itemPreviewRequestSchema.parse(await c.req.json());
      return c.json(previewItems(c.get('db'), '', names));
    },
  ],
];

export const signedOutReads = createMiddleware<AppEnv>(async (c, next) => {
  if (c.get('user')) return next();
  const found = reads.find(
    ([method, path]) => method === c.req.method && path.test(c.req.path),
  );
  return found ? found[2](c) : next();
});
