import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { type AuthedEnv, requireUser } from '../context.js';
import { HttpError } from '../services/errors.js';
import {
  MAX_IMPORT_BYTES,
  exportRecipes,
  importRecipes,
} from '../services/transfer.js';
import { version } from '../version.js';
import { imageFetcher, viewerOf } from './viewer.js';

const tooLarge = () =>
  new HttpError(413, 'That file is too large (200 MB at most).');

/** Download all your recipes as one file, and import files from other apps. */
export const transferRoutes = new Hono<AuthedEnv>()
  .use(requireUser)
  .get('/export', async (c) => {
    const zip = await exportRecipes(
      c.get('db'),
      viewerOf(c),
      c.get('config').dataDir,
      `openCook ${version}`,
    );
    const day = new Date().toISOString().slice(0, 10);
    c.header('Content-Type', 'application/zip');
    c.header(
      'Content-Disposition',
      `attachment; filename="opencook-recipes-${day}.zip"`,
    );
    c.header('Cache-Control', 'no-store');
    return c.body(zip as Uint8Array<ArrayBuffer>);
  })
  .post(
    '/import',
    bodyLimit({
      // A little more than the file, for the form around it.
      maxSize: MAX_IMPORT_BYTES + 64 * 1024,
      onError: () => {
        throw tooLarge();
      },
    }),
    async (c) => {
      const body = await c.req.parseBody();
      const file = body['file'];
      if (!(file instanceof File)) {
        throw new HttpError(422, 'Send the file as "file".');
      }
      if (file.size > MAX_IMPORT_BYTES) throw tooLarge();
      return c.json(
        await importRecipes(
          c.get('db'),
          viewerOf(c),
          c.get('config').dataDir,
          new Uint8Array(await file.arrayBuffer()),
          { fetchImage: imageFetcher(c) },
        ),
      );
    },
  );
