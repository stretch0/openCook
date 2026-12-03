import { zValidator } from '@hono/zod-validator';
import { and, count, desc, eq, isNotNull, ne } from 'drizzle-orm';
import { Hono } from 'hono';
import { suggestUsername } from '@opencook/domain';
import { type Db, schema } from '@opencook/db';
import {
  type FediverseSettings,
  updateFediverseSchema,
} from '@opencook/schemas';
import type { Config } from '../config.js';
import {
  type AppEnv,
  type AuthedEnv,
  requireAccount,
  requireUser,
} from '../context.js';
import { federatedUser } from '../federation/federation.js';
import { HttpError } from '../services/errors.js';
import { STYLE, esc, shareUrl } from '../services/public-page.js';

const host = (config: Config) => new URL(config.origin).host;

function usernameTaken(db: Db, username: string, except: string) {
  return !!db
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(and(eq(schema.user.username, username), ne(schema.user.id, except)))
    .get();
}

function remoteFollowerCount(db: Db, userId: string) {
  const [{ n }] = db
    .select({ n: count() })
    .from(schema.follow)
    .where(
      and(
        eq(schema.follow.followeeId, userId),
        isNotNull(schema.follow.followerActorUri),
        eq(schema.follow.status, 'accepted'),
      ),
    )
    .all();
  return n;
}

function settings(db: Db, config: Config, userId: string): FediverseSettings {
  const user = db
    .select({
      name: schema.user.name,
      username: schema.user.username,
      federated: schema.user.federated,
    })
    .from(schema.user)
    .where(eq(schema.user.id, userId))
    .get();
  if (!user) throw new HttpError(401, 'Sign in first.');
  return {
    enabled: user.federated && !!user.username,
    username: user.username,
    handle: user.username ? `@${user.username}@${host(config)}` : null,
    suggestedUsername:
      user.username ??
      suggestUsername(user.name, (c) => usernameTaken(db, c, userId)),
    followers: remoteFollowerCount(db, userId),
  };
}

/** Settings → Fediverse: turn following from other servers on or off. */
export const fediverseRoutes = new Hono<AuthedEnv>()
  .use(requireUser)
  .get('/', (c) =>
    c.json(settings(c.get('db'), c.get('config'), c.get('user').id)),
  )
  .put(
    '/',
    requireAccount('share your recipes on the fediverse'),
    zValidator('json', updateFediverseSchema),
    (c) => {
      const db = c.get('db');
      const userId = c.get('user').id;
      const { enabled, username } = c.req.valid('json');
      const current = settings(db, c.get('config'), userId);
      const wanted = username ?? current.username ?? current.suggestedUsername;
      if (enabled && current.username !== wanted) {
        if (usernameTaken(db, wanted, userId)) {
          throw new HttpError(409, `@${wanted} is taken. Try another name.`);
        }
        // A new name breaks links and follows made with the old one.
        if (current.username && current.followers > 0) {
          throw new HttpError(
            409,
            'People elsewhere follow your current name, so it can’t change.',
          );
        }
      }
      db.update(schema.user)
        .set(
          enabled
            ? { federated: true, username: wanted }
            : { federated: false },
        )
        .where(eq(schema.user.id, userId))
        .run();
      if (!enabled) {
        // Their followers elsewhere can't see them any more: let them go.
        db.delete(schema.follow)
          .where(
            and(
              eq(schema.follow.followeeId, userId),
              isNotNull(schema.follow.followerActorUri),
            ),
          )
          .run();
      }
      return c.json(settings(db, c.get('config'), userId));
    },
  );

/**
 * /@username: a cook's public page, which Mastodon links to; and the actor
 * URL opened in a browser goes there too.
 */
export const profilePageRoutes = new Hono<AppEnv>()
  .get('/:handle{@[a-z0-9_]{1,30}}', (c) => {
    const db = c.get('db');
    const config = c.get('config');
    const user = federatedUser(db, {
      username: (c.req.param('handle') ?? '').slice(1),
    });
    c.header('Cache-Control', 'no-cache');
    if (!user) return c.html(notFoundPage(config.instanceName), 404);
    const recipes = db
      .select({
        id: schema.recipe.id,
        title: schema.recipe.title,
        description: schema.recipe.description,
      })
      .from(schema.recipe)
      .where(
        and(
          eq(schema.recipe.ownerId, user.id),
          eq(schema.recipe.visibility, 'public'),
        ),
      )
      .orderBy(desc(schema.recipe.createdAt))
      .limit(100)
      .all();
    const handle = `@${user.username}@${host(config)}`;
    const actor = new URL(`/ap/users/${user.id}`, config.origin).href;
    return c.html(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(user.name)} (${esc(handle)}) · ${esc(config.instanceName)}</title>
<meta name="description" content="${esc(user.bio ?? `Recipes by ${user.name}`)}">
<link rel="alternate" type="application/activity+json" href="${esc(actor)}">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<meta name="theme-color" content="#3e6b4e">
<style>${STYLE}</style>
</head>
<body>
<header class="bar"><a href="/" class="brand"><img src="/favicon.svg" alt="" width="28" height="28"> ${esc(config.instanceName)}</a></header>
<main>
<h1>${esc(user.name)}</h1>
<p class="muted">${esc(handle)}</p>
${user.bio ? `<p class="description">${esc(user.bio)}</p>` : ''}
<p class="muted">To follow from Mastodon or another fediverse app, search for <b>${esc(handle)}</b> there.</p>
<section>
<h2>Recipes</h2>
${
  recipes.length
    ? `<ul class="ingredients">${recipes
        .map(
          (r) =>
            `<li><a href="${esc(shareUrl(config.origin, r.id))}"><b>${esc(r.title)}</b></a>${
              r.description
                ? `<br><span class="muted">${esc(r.description.slice(0, 140))}</span>`
                : ''
            }</li>`,
        )
        .join('')}</ul>`
    : '<p class="muted">No public recipes yet.</p>'
}
</section>
</main>
</body>
</html>`);
  })
  .get('/ap/users/:id', (c) => {
    // Fedify answers ActivityPub clients; a browser ends up here.
    const user = federatedUser(c.get('db'), { id: c.req.param('id') });
    return user
      ? c.redirect(`/@${user.username}`)
      : c.html(notFoundPage(c.get('config').instanceName), 404);
  });

function notFoundPage(instanceName: string) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>Not found · ${esc(instanceName)}</title>
<link rel="icon" type="image/svg+xml" href="/favicon.svg"><style>${STYLE}</style></head>
<body><header class="bar"><a href="/" class="brand"><img src="/favicon.svg" alt="" width="28" height="28"> ${esc(instanceName)}</a></header>
<main><h1>Not found</h1><p class="muted">There's no one by that name here, or they don't share their recipes beyond this server.</p></main></body></html>`;
}
