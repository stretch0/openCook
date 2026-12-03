import { zValidator } from '@hono/zod-validator';
import { Hono } from 'hono';
import { cookSearchQuerySchema, feedQuerySchema } from '@opencook/schemas';
import { type AuthedEnv, requireUser } from '../context.js';
import {
  followCook,
  getCookProfile,
  getFeed,
  listFollowers,
  listFollowing,
  searchCooks,
  unfollowCook,
} from '../services/social.js';
import { viewerOf } from './viewer.js';

/** Cooks' profiles, following, and the feed of people you follow. */
export const cookRoutes = new Hono<AuthedEnv>()
  .use(requireUser)
  .get('/', zValidator('query', cookSearchQuerySchema), (c) =>
    c.json(
      searchCooks(
        c.get('db'),
        viewerOf(c),
        c.req.valid('query').q,
        new URL(c.get('config').origin).host,
      ),
    ),
  )
  .get('/feed', zValidator('query', feedQuerySchema), (c) =>
    c.json(getFeed(c.get('db'), viewerOf(c), c.req.valid('query'))),
  )
  // Who follows someone is theirs to see, so these lists are only your own.
  .get('/me/followers', (c) => c.json(listFollowers(c.get('db'), viewerOf(c))))
  .get('/me/following', (c) => c.json(listFollowing(c.get('db'), viewerOf(c))))
  .get('/:id', (c) =>
    c.json(getCookProfile(c.get('db'), viewerOf(c), c.req.param('id'))),
  )
  .put('/:id/follow', (c) =>
    c.json(followCook(c.get('db'), viewerOf(c), c.req.param('id'))),
  )
  .delete('/:id/follow', (c) =>
    c.json(unfollowCook(c.get('db'), viewerOf(c), c.req.param('id'))),
  );
