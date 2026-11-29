import { zValidator } from '@hono/zod-validator';
import { Hono } from 'hono';
import {
  createShopSchema,
  pickShopSchema,
  sectionNameSchema,
  updateShopSchema,
} from '@opencook/schemas';
import { type AuthedEnv, requireUser } from '../context.js';
import {
  addSection,
  addShop,
  customSections,
  listShops,
  pickShop,
  removeSection,
  removeShop,
  renameSection,
  updateShop,
} from '../services/shops.js';
import { viewerOf } from './viewer.js';

/** The household's own sections of the shop. */
export const sectionRoutes = new Hono<AuthedEnv>()
  .use(requireUser)
  .get('/', (c) =>
    c.json(
      customSections(c.get('db'), viewerOf(c).householdId).map((s) => ({
        ...s,
        custom: true,
      })),
    ),
  )
  .post('/', zValidator('json', sectionNameSchema), (c) =>
    c.json(addSection(c.get('db'), viewerOf(c), c.req.valid('json').name), 201),
  )
  .patch('/:key', zValidator('json', sectionNameSchema), (c) =>
    c.json(
      renameSection(
        c.get('db'),
        viewerOf(c),
        c.req.param('key'),
        c.req.valid('json').name,
      ),
    ),
  )
  .delete('/:key', (c) => {
    removeSection(c.get('db'), viewerOf(c), c.req.param('key'));
    return c.body(null, 204);
  });

/** The household's shops, each with its own section order. */
export const shopRoutes = new Hono<AuthedEnv>()
  .use(requireUser)
  .get('/', (c) => c.json(listShops(c.get('db'), viewerOf(c))))
  .post('/', zValidator('json', createShopSchema), (c) =>
    c.json(addShop(c.get('db'), viewerOf(c), c.req.valid('json').name), 201),
  )
  /** Which shop this person is shopping at (null: the usual order). */
  .put('/current', zValidator('json', pickShopSchema), (c) =>
    c.json(pickShop(c.get('db'), viewerOf(c), c.req.valid('json').shopId)),
  )
  .patch('/:id', zValidator('json', updateShopSchema), (c) =>
    c.json(
      updateShop(
        c.get('db'),
        viewerOf(c),
        c.req.param('id'),
        c.req.valid('json'),
      ),
    ),
  )
  .delete('/:id', (c) => {
    removeShop(c.get('db'), viewerOf(c), c.req.param('id'));
    return c.body(null, 204);
  });
