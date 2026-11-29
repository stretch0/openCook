import { zValidator } from '@hono/zod-validator';
import { Hono } from 'hono';
import {
  collectionListQuerySchema,
  collectionOrderSchema,
  collectionRecipeInputSchema,
  createCollectionSchema,
  renameCollectionSchema,
} from '@opencook/schemas';
import { type AuthedEnv, requireUser } from '../context.js';
import {
  addToCollection,
  createCollection,
  deleteCollection,
  getCollection,
  listCollections,
  removeFromCollection,
  renameCollection,
  reorderCollection,
} from '../services/collections.js';
import { viewerOf } from './viewer.js';

export const collectionRoutes = new Hono<AuthedEnv>()
  .use(requireUser)
  .get('/', zValidator('query', collectionListQuerySchema), (c) =>
    c.json(listCollections(c.get('db'), viewerOf(c), c.req.valid('query'))),
  )
  .post('/', zValidator('json', createCollectionSchema), (c) =>
    c.json(
      createCollection(c.get('db'), viewerOf(c), c.req.valid('json')),
      201,
    ),
  )
  .get('/:id', (c) =>
    c.json(getCollection(c.get('db'), viewerOf(c), c.req.param('id'))),
  )
  .patch('/:id', zValidator('json', renameCollectionSchema), (c) =>
    c.json(
      renameCollection(
        c.get('db'),
        viewerOf(c),
        c.req.param('id'),
        c.req.valid('json').name,
      ),
    ),
  )
  .delete('/:id', (c) => {
    deleteCollection(c.get('db'), viewerOf(c), c.req.param('id'));
    return c.body(null, 204);
  })
  .post('/:id/recipes', zValidator('json', collectionRecipeInputSchema), (c) =>
    c.json(
      addToCollection(c.get('db'), viewerOf(c), c.req.param('id'), [
        c.req.valid('json').recipeId,
      ]),
    ),
  )
  .delete('/:id/recipes/:recipeId', (c) =>
    c.json(
      removeFromCollection(c.get('db'), viewerOf(c), c.req.param('id'), [
        c.req.param('recipeId'),
      ]),
    ),
  )
  .put('/:id/order', zValidator('json', collectionOrderSchema), (c) =>
    c.json(
      reorderCollection(
        c.get('db'),
        viewerOf(c),
        c.req.param('id'),
        c.req.valid('json').recipeIds,
      ),
    ),
  );
