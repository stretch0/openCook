import { zValidator } from '@hono/zod-validator';
import { Hono } from 'hono';
import { photoSearchQuerySchema, usePhotoSchema } from '@opencook/schemas';
import { type AuthedEnv, requireUser } from '../context.js';
import { searchPhotos, usePhoto } from '../services/photos.js';

/** Photo search for recipe pictures. `photoFetch` replaces fetch in tests. */
export const photoRoutes = (photoFetch?: typeof fetch) =>
  new Hono<AuthedEnv>()
    .use(requireUser)
    .get('/search', zValidator('query', photoSearchQuerySchema), async (c) => {
      const { q, page } = c.req.valid('query');
      return c.json(
        await searchPhotos(q, page, {
          apiKey: c.get('config').pexelsApiKey,
          fetchImpl: photoFetch,
        }),
      );
    })
    .post('/use', zValidator('json', usePhotoSchema), async (c) => {
      const config = c.get('config');
      const image = await usePhoto(
        c.get('db'),
        config.dataDir,
        c.get('user').id,
        c.req.valid('json').id,
        {
          apiKey: config.pexelsApiKey,
          fetchImpl: photoFetch,
          allowPrivate: config.allowPrivateImports,
        },
      );
      return c.json(image, 201);
    });
