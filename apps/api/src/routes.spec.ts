import type { Db } from '@opencook/db';
import {
  shoppingListSchema,
  shoppingListSummarySchema,
} from '@opencook/schemas';
import { z } from 'zod';
import { type App, origin, send, setup, signUp } from './test-utils.js';

/**
 * A safety net for guests and signed-out visitors: every route the app
 * has, called without a session, either answers 401 or does nothing, and
 * never fails with a 500. New routes are covered without listing them.
 */

/** Every row in every table, counted, so a stray write shows up. */
function rowCounts(db: Db) {
  const sqlite = db.$client;
  const tables = sqlite
    .prepare(
      "select name from sqlite_master where type = 'table' and name not like 'sqlite_%' and name != '__drizzle_migrations'",
    )
    .all() as { name: string }[];
  return Object.fromEntries(
    tables.map(({ name }) => [
      name,
      (
        sqlite.prepare(`select count(*) as n from "${name}"`).get() as {
          n: number;
        }
      ).n,
    ]),
  );
}

/** The app's routes, with a made-up value for each path parameter. */
function routes(app: App) {
  const seen = new Set<string>();
  return app.routes
    .filter((r) => r.method !== 'ALL' && !r.path.includes('*'))
    .map((r) => ({
      method: r.method,
      path: r.path.replace(/:(\w+)(\{[^}]*\})?/g, (_, name: string) =>
        name === 'handle' ? '@nobody' : 'x',
      ),
    }))
    .filter((r) => {
      const key = `${r.method} ${r.path}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** No session needed, by design. */
const PUBLIC = [
  /^\/api\/auth\//,
  /^\/api\/health$/,
  /^\/api\/instance$/,
  /^\/api\/images\/x$/,
  /^\/oauth\//,
  /^\/\.well-known\//,
  /^\/r\//,
  /^\/@/,
  /^\/ap\//,
  /^\/mcp/,
];
/** Reads sent as a POST, answered without a session (routes/signed-out.ts). */
const SIGNED_OUT_POSTS = ['/api/items/preview', '/api/plan/shopping/preview'];

/** What the main screens load: empty, never an error, without a session. */
const MAIN_SCREENS = [
  '/api/recipes',
  '/api/recipes?scope=all',
  '/api/recipes/facets',
  '/api/recipes/tags',
  '/api/collections',
  '/api/cooks/feed',
  '/api/remote/following',
  '/api/lists',
  '/api/lists/ongoing',
  '/api/plan',
  '/api/plan?from=2026-11-30&days=7',
  '/api/pantry',
  '/api/pantry/regulars',
  '/api/pantry/restock',
  '/api/shops',
  '/api/sections',
  '/api/household/aisles',
  '/api/items?q=milk',
  '/api/instance',
];

describe('every route, without a session', () => {
  it('finds the routes to check', () => {
    const { app } = setup();
    const all = routes(app);
    // A sanity check that the list is real, not that it's this long.
    expect(all.length).toBeGreaterThan(80);
    expect(all).toContainEqual({ method: 'POST', path: '/api/recipes' });
    expect(all).toContainEqual({ method: 'GET', path: '/api/lists/x' });
  });

  it('refuses every change with a 401, writing nothing and never failing', async () => {
    const { app, db } = setup();
    // An account exists, so guests could be made: none must be, here.
    await signUp(app, 'admin@example.com');
    const failures: string[] = [];
    for (const { method, path } of routes(app)) {
      if (!MUTATING.has(method)) continue;
      // Signing up, in, out and as a guest are what auth routes are for.
      if (path.startsWith('/api/auth/')) continue;
      const before = rowCounts(db);
      const res = await send(app, '', method, path, {});
      const after = rowCounts(db);
      const label = `${method} ${path} → ${res.status}`;
      if (res.status >= 500) failures.push(`${label}: server error`);
      const changed = Object.keys(after).filter((t) => after[t] !== before[t]);
      if (changed.length) failures.push(`${label}: wrote ${changed}`);
      const open =
        PUBLIC.some((p) => p.test(path)) || SIGNED_OUT_POSTS.includes(path);
      if (!open && res.status !== 401) failures.push(`${label}: not 401`);
    }
    expect(failures).toEqual([]);
  });

  it('answers every read with 200 or 401 (or a 4xx for made-up ids), never a 500', async () => {
    const { app, db } = setup();
    await signUp(app, 'admin@example.com');
    const failures: string[] = [];
    for (const { method, path } of routes(app)) {
      if (method !== 'GET') continue;
      // Server-Sent Events never end; they need a session (checked below).
      if (path.endsWith('/events')) continue;
      const before = rowCounts(db);
      const res = await app.request(path, { headers: { origin } });
      const after = rowCounts(db);
      const changed = Object.keys(after).filter((t) => after[t] !== before[t]);
      if (res.status >= 500) failures.push(`GET ${path} → ${res.status}`);
      if (changed.length) failures.push(`GET ${path} wrote ${changed}`);
    }
    expect(failures).toEqual([]);
    expect((await app.request('/api/lists/ongoing/events')).status).toBe(401);
  });

  it('shows the main screens empty', async () => {
    const { app, db } = setup();
    await signUp(app, 'admin@example.com');
    await send(app, '', 'GET', '/api/recipes');
    const before = rowCounts(db);
    for (const path of MAIN_SCREENS) {
      const res = await app.request(path);
      expect(res.status, path).toBe(200);
    }
    // In the shapes the app reads them with, so they can't drift.
    const list = shoppingListSchema.parse(
      await (await app.request('/api/lists/ongoing')).json(),
    );
    z.array(shoppingListSummarySchema).parse(
      await (await app.request('/api/lists')).json(),
    );
    expect(list).toMatchObject({
      id: 'ongoing',
      items: [],
      recentlyBought: [],
    });
    expect(list.aisleOrder.length).toBeGreaterThan(5);
    expect(rowCounts(db)).toEqual(before);
  });

  it("shows Discover's public recipes, and nobody's private ones", async () => {
    const { app } = setup();
    const ada = await signUp(app, 'ada@example.com');
    for (const [title, visibility] of [
      ['Open soup', 'public'],
      ['Secret soup', 'private'],
    ]) {
      await send(app, ada.cookie, 'POST', '/api/recipes', {
        title,
        ingredients: [],
        visibility,
      });
    }
    const mine = await (await app.request('/api/recipes')).json();
    expect(mine).toEqual([]);
    const all = (await (
      await app.request('/api/recipes?scope=all')
    ).json()) as {
      title: string;
    }[];
    expect(all.map((r) => r.title)).toEqual(['Open soup']);
  });
});

describe('every route, as a guest', () => {
  it('loads the main screens', async () => {
    const { app } = setup();
    await signUp(app, 'admin@example.com');
    const res = await app.request('/api/auth/sign-in/anonymous', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin },
      body: '{}',
    });
    const cookie = res.headers.get('set-cookie')?.split(';')[0] ?? '';
    for (const path of [...MAIN_SCREENS, '/api/household', '/api/me']) {
      const r = await app.request(path, { headers: { cookie } });
      expect(r.status, path).toBe(200);
    }
  });
});
