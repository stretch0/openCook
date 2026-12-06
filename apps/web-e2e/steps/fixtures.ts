import { randomBytes } from 'node:crypto';
import {
  type APIRequestContext,
  type Browser,
  type BrowserContext,
  type Page,
  expect,
} from '@playwright/test';
import { test as base, createBdd } from 'playwright-bdd';

/**
 * Step definitions: how today's screens do what the feature files say. They
 * may change as freely as the app does; the feature files may not (see
 * features/README.md).
 */

export type Cook = {
  name: string;
  id: string;
  context: BrowserContext;
  page: Page;
};

/** What a scenario's steps share. Every scenario starts with a fresh one. */
export type World = {
  /** The signed-in cook ("I"). */
  me?: { name: string; id: string };
  /** Other people in the scenario, by name. */
  others: Map<string, Cook>;
  /** Recipes by the title the feature file uses: their id and servings. */
  recipes: Map<string, { id: string; servings: number; title: string }>;
  /** Anything else a step leaves for a later one. */
  notes: Map<string, unknown>;
  /** Run when the scenario ends (closing browsers it opened). */
  cleanup: (() => Promise<unknown>)[];
};

const run = randomBytes(3).toString('hex');
let count = 0;
/** A name nothing else in this run has. */
export const unique = (name: string) => `${name} ${run}${++count}`;

/**
 * A made-up client address for each sign-up. The test server trusts
 * X-Forwarded-For (TRUST_PROXY), so sign-ups aren't held back by the
 * per-address limit real sign-ups have.
 */
const someAddress = () =>
  `10.${[...randomBytes(3)].map((b) => b % 250).join('.')}`;

/** Signs up through the API; the request's cookies are the session. */
export async function signUp(
  request: APIRequestContext,
  origin: string,
  name: string,
) {
  const email = `${name.toLowerCase().replace(/\W+/g, '-')}-${randomBytes(4).toString('hex')}@example.com`;
  const res = await request.post('/api/auth/sign-up/email', {
    headers: { origin, 'x-forwarded-for': someAddress() },
    data: { name, email, password: 'correct horse battery' },
  });
  expect(res.ok(), await res.text()).toBe(true);
  const me = (await (await request.get('/api/me')).json()) as { id: string };
  return { id: me.id, email };
}

/** A JSON call to the API as whoever `request` is signed in as. */
export async function api<T = Record<string, unknown>>(
  request: APIRequestContext,
  origin: string,
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  data?: unknown,
): Promise<T> {
  const res = await request.fetch(path, {
    method,
    headers: { origin },
    data,
  });
  expect(res.ok(), `${method} ${path}: ${await res.text()}`).toBe(true);
  return (await res.json()) as T;
}

/** Another person, in a browser of their own. */
export async function newCook(
  browser: Browser,
  origin: string,
  name: string,
): Promise<Cook> {
  const context = await browser.newContext({ baseURL: origin });
  const page = await context.newPage();
  const { id } = await signUp(context.request, origin, name);
  return { name, id, context, page };
}

/** Creates a recipe from ingredient lines (and steps) through the API. */
export async function createRecipe(
  request: APIRequestContext,
  origin: string,
  recipe: {
    title: string;
    servings?: number;
    ingredients: string[];
    steps?: string[];
    tags?: string[];
    visibility?: 'private' | 'unlisted' | 'public';
  },
) {
  const created = await api<{ id: string; servings: number }>(
    request,
    origin,
    'POST',
    '/api/recipes',
    // A cook's own test recipe: private unless a scenario says otherwise.
    { servings: 4, visibility: 'private', ...recipe },
  );
  return created;
}

/** All the "quoted" values in a phrase: "a", "b" and "c" → [a, b, c]. */
export const quoted = (phrase: string) =>
  [...phrase.matchAll(/"([^"]+)"/g)].map((m) => m[1]);

export const test = base.extend<{ world: World; origin: string }>({
  origin: async ({ baseURL }, use) => use(new URL(baseURL as string).origin),
  // eslint-disable-next-line no-empty-pattern -- Playwright reads fixtures from it
  world: async ({}, use) => {
    const world: World = {
      others: new Map(),
      recipes: new Map(),
      notes: new Map(),
      cleanup: [],
    };
    await use(world);
    for (const cook of world.others.values()) await cook.context.close();
    for (const done of world.cleanup) await done();
  },
});

export const { Given, When, Then } = createBdd(test);
