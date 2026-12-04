import { zValidator } from '@hono/zod-validator';
import { and, desc, eq, isNotNull } from 'drizzle-orm';
import { Hono } from 'hono';
import { parseIngredientLine } from '@opencook/domain';
import { type Db, schema } from '@opencook/db';
import {
  type Ingredient,
  type RemoteCook,
  type RemoteRecipe,
  cookSearchQuerySchema,
  remoteCookRefSchema,
} from '@opencook/schemas';
import { type AuthedEnv, requireUser } from '../context.js';
import type { OpenCookFederation } from '../federation/federation.js';
import {
  followRemote,
  lookupCook,
  unfollowRemote,
} from '../federation/remote.js';
import { notFound } from '../services/errors.js';
import { createRecipe } from '../services/recipes.js';
import {
  searchKnownRemoteCooks,
  searchRemoteRecipes,
} from '../services/social.js';
import { imageFetcher, viewerOf } from './viewer.js';

type RemoteRecipeRow = typeof schema.remoteRecipe.$inferSelect;
type RemoteActorRow = typeof schema.remoteActor.$inferSelect;

/** Ingredient lines from their page, parsed so they scale here. */
function ingredients(lines: string[]): Ingredient[] {
  return lines.map((line, n) => ({
    id: `i${n + 1}`,
    section: null,
    itemId: null,
    ...parseIngredientLine(line),
  }));
}

export function remoteRecipe(
  r: RemoteRecipeRow,
  actor: RemoteActorRow,
): RemoteRecipe {
  return {
    id: r.id,
    title: r.title,
    description: r.description,
    imageUrl: r.imageUrl,
    servings: r.servings ?? 4,
    prepMinutes: r.prepMinutes,
    cookMinutes: r.cookMinutes,
    cuisine: r.cuisine,
    tags: r.tags,
    ingredients: ingredients(r.ingredients),
    steps: r.steps,
    url: r.url,
    owner: {
      uri: actor.uri,
      name: actor.name ?? actor.handle ?? new URL(actor.uri).host,
      handle: actor.handle,
      url: actor.url,
    },
    publishedAt: r.publishedAt.toISOString(),
  };
}

function loadRemoteRecipe(db: Db, id: string) {
  const row = db
    .select({ recipe: schema.remoteRecipe, actor: schema.remoteActor })
    .from(schema.remoteRecipe)
    .innerJoin(
      schema.remoteActor,
      eq(schema.remoteActor.uri, schema.remoteRecipe.actorUri),
    )
    .where(eq(schema.remoteRecipe.id, id))
    .get();
  if (!row) throw notFound('Recipe not found');
  return row;
}

/** Cooks on other servers: find, follow, read their recipes, copy them. */
export const remoteRoutes = (fed: OpenCookFederation) =>
  new Hono<AuthedEnv>()
    .use(requireUser)
    .post('/lookup', zValidator('json', remoteCookRefSchema), async (c) => {
      const ctx = fed.createContext(new URL(c.get('config').origin));
      return c.json(
        await lookupCook(
          ctx,
          c.get('db'),
          c.get('user').id,
          c.req.valid('json').ref,
        ),
      );
    })
    .put('/follow', zValidator('json', remoteCookRefSchema), async (c) => {
      const ctx = fed.createContext(new URL(c.get('config').origin));
      return c.json(
        await followRemote(
          ctx,
          c.get('db'),
          c.get('user').id,
          c.req.valid('json').ref,
        ),
      );
    })
    .delete('/follow', zValidator('json', remoteCookRefSchema), async (c) => {
      const ctx = fed.createContext(new URL(c.get('config').origin));
      return c.json(
        await unfollowRemote(
          ctx,
          c.get('db'),
          c.get('user').id,
          c.req.valid('json').ref,
        ),
      );
    })
    .get('/following', (c) => {
      const rows = c
        .get('db')
        .select({ actor: schema.remoteActor, status: schema.follow.status })
        .from(schema.follow)
        .innerJoin(
          schema.remoteActor,
          eq(schema.remoteActor.uri, schema.follow.followeeActorUri),
        )
        .where(
          and(
            eq(schema.follow.followerId, c.get('user').id),
            isNotNull(schema.follow.followeeActorUri),
          ),
        )
        .orderBy(desc(schema.follow.createdAt))
        .all();
      return c.json(
        rows.map(({ actor, status }): RemoteCook => ({
          uri: actor.uri,
          name: actor.name ?? actor.handle ?? new URL(actor.uri).host,
          handle: actor.handle,
          url: actor.url,
          summary: null,
          status,
        })),
      );
    })
    // Search what this server knows of other servers: there's no shared
    // search across the fediverse.
    .get('/cooks', zValidator('query', cookSearchQuerySchema), (c) =>
      c.json(
        searchKnownRemoteCooks(
          c.get('db'),
          viewerOf(c),
          c.req.valid('query').q,
        ),
      ),
    )
    .get('/recipes', zValidator('query', cookSearchQuerySchema), (c) =>
      c.json(searchRemoteRecipes(c.get('db'), c.req.valid('query').q)),
    )
    .get('/recipes/:id', (c) => {
      const { recipe, actor } = loadRemoteRecipe(
        c.get('db'),
        c.req.param('id'),
      );
      return c.json(remoteRecipe(recipe, actor));
    })
    .post('/recipes/:id/copy', async (c) => {
      const { recipe: r, actor } = loadRemoteRecipe(
        c.get('db'),
        c.req.param('id'),
      );
      const owner = actor.handle ?? actor.name ?? new URL(actor.uri).host;
      const copy = await createRecipe(
        c.get('db'),
        viewerOf(c),
        {
          title: r.title,
          description: r.description ?? undefined,
          servings: r.servings ?? 4,
          prepMinutes: r.prepMinutes ?? undefined,
          cookMinutes: r.cookMinutes ?? undefined,
          cuisine: r.cuisine ?? undefined,
          tags: r.tags,
          ingredients: r.ingredients,
          steps: r.steps,
          sourceUrl: r.url,
          sourceName: owner,
          imageUrl: r.imageUrl ?? undefined,
          visibility: 'private',
        },
        { fetchImage: imageFetcher(c) },
      );
      return c.json(copy, 201);
    });
