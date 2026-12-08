import { afterEach, vi } from 'vitest';
import { type App, get, json, send, setup, signUp } from './test-utils.js';

/**
 * Two openCook servers in one process, talking ActivityPub to each other
 * with real HTTP signatures: requests to a.test go to one app, b.test to the
 * other.
 */
function twoServers() {
  const server = (host: string) =>
    setup(
      {
        ORIGIN: `http://${host}`,
        TRUSTED_ORIGINS: 'http://localhost:3000',
        ALLOW_PRIVATE_IMPORTS: 'true',
      },
      { federation: { allowPrivateAddress: true } },
    );
  const a = server('a.test');
  const b = server('b.test');
  const apps: Record<string, App> = { 'a.test': a.app, 'b.test': b.app };
  const real = globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const req = new Request(input as string | URL | Request, init);
    const url = new URL(req.url);
    const app = apps[url.hostname];
    if (!app) return real(req);
    // Fedify looks people up over https; both apps answer either.
    url.protocol = 'http:';
    return app.request(new Request(url, req));
  });
  return { a, b };
}

afterEach(() => vi.restoreAllMocks());

async function cook(app: App, email: string, name: string, username: string) {
  const { cookie } = await signUp(app, email, { name });
  const res = await send(app, cookie, 'PUT', '/api/fediverse', {
    enabled: true,
    username,
  });
  expect(res.status).toBe(200);
  return cookie;
}

// Two servers, signing and checking every request: slower than most tests,
// and slower again when CI is busy building.
vi.setConfig({ testTimeout: 20_000 });

describe('openCook to openCook', () => {
  it('follows a cook on another server and gets their recipes in full', async () => {
    const { a, b } = twoServers();
    const ada = await cook(a.app, 'ada@example.com', 'Ada Cook', 'ada');
    const dal = await json(
      await send(a.app, ada, 'POST', '/api/recipes', {
        title: 'Weeknight dal',
        servings: 2,
        visibility: 'public',
        tags: ['vegan'],
        ingredients: ['200 g red lentils', '2 cloves garlic, crushed'],
        steps: ['Rinse 200 g lentils.', 'Simmer for 20 minutes.'],
      }),
    );
    const bo = await cook(b.app, 'bo@example.com', 'Bo', 'bo');

    // Bo finds Ada by her handle…
    const found = await json(
      await send(b.app, bo, 'POST', '/api/remote/lookup', {
        ref: '@ada@a.test',
      }),
    );
    expect(found).toMatchObject({
      name: 'Ada Cook',
      handle: '@ada@a.test',
      status: null,
    });

    // …and follows her: her server accepts, and her recipes arrive.
    const followed = await json(
      await send(b.app, bo, 'PUT', '/api/remote/follow', {
        ref: found.uri as string,
      }),
    );
    expect(followed.status).toBe('accepted');
    const adaFollowers = (await json(
      await get(a.app, '/api/cooks/me/followers', ada),
    )) as unknown as { name: string; remote?: { handle: string | null } }[];
    expect(adaFollowers).toEqual([
      expect.objectContaining({
        name: 'Bo',
        remote: expect.objectContaining({ handle: '@bo@b.test' }),
      }),
    ]);

    type Feed = { recipes: Record<string, any>[] };
    const feed = async () =>
      (await json(await get(b.app, '/api/cooks/feed', bo))) as unknown as Feed;
    const first = await feed();
    expect(first.recipes).toHaveLength(1);
    expect(first.recipes[0]).toMatchObject({
      title: 'Weeknight dal',
      owner: { name: 'Ada Cook' },
      remote: { handle: '@ada@a.test', url: `http://a.test/recipes/${dal.id}` },
    });

    // The whole recipe, parsed so it scales on Bo's server.
    const remoteId = first.recipes[0].id as string;
    const full = await json(
      await get(b.app, `/api/remote/recipes/${remoteId}`, bo),
    );
    expect(full).toMatchObject({
      title: 'Weeknight dal',
      servings: 2,
      tags: ['vegan'],
      steps: ['Rinse 200 g lentils.', 'Simmer for 20 minutes.'],
    });
    expect((full.ingredients as any[])[0]).toMatchObject({
      quantity: 200,
      unit: 'g',
      name: 'red lentils',
    });

    // A new public recipe reaches Bo; making it private takes it away.
    const soup = await json(
      await send(a.app, ada, 'POST', '/api/recipes', {
        title: 'Pea soup',
        visibility: 'public',
        ingredients: ['500 g frozen peas'],
      }),
    );
    await vi.waitFor(async () =>
      expect((await feed()).recipes).toHaveLength(2),
    );
    expect((await feed()).recipes[0].title).toBe('Pea soup');

    await send(a.app, ada, 'PUT', `/api/recipes/${soup.id}`, {
      title: 'Minted pea soup',
      visibility: 'public',
      ingredients: ['500 g frozen peas', 'A handful of mint'],
    });
    await vi.waitFor(async () =>
      expect((await feed()).recipes[0].title).toBe('Minted pea soup'),
    );

    await send(a.app, ada, 'PUT', `/api/recipes/${soup.id}/visibility`, {
      visibility: 'private',
    });
    await vi.waitFor(async () =>
      expect((await feed()).recipes).toHaveLength(1),
    );

    // Bo copies the dal into his own book, with a link to where it came from.
    const copy = await send(
      b.app,
      bo,
      'POST',
      `/api/remote/recipes/${remoteId}/copy`,
    );
    expect(copy.status).toBe(201);
    expect(await copy.json()).toMatchObject({
      title: 'Weeknight dal',
      visibility: 'private',
      sourceUrl: `http://a.test/recipes/${dal.id}`,
      sourceName: '@ada@a.test',
      mine: true,
    });

    // Unfollowing tells her server, and her recipes leave his feed.
    const unfollowed = await json(
      await send(b.app, bo, 'DELETE', '/api/remote/follow', {
        ref: found.uri as string,
      }),
    );
    expect(unfollowed.status).toBeNull();
    expect((await feed()).recipes).toHaveLength(0);
    const after = (await json(
      await get(a.app, '/api/cooks/me/followers', ada),
    )) as unknown as unknown[];
    expect(after).toHaveLength(0);
  });

  it('needs the follower to have turned federation on', async () => {
    const { a, b } = twoServers();
    await cook(a.app, 'ada@example.com', 'Ada Cook', 'ada');
    const { cookie } = await signUp(b.app, 'cy@example.com', { name: 'Cy' });
    const found = await json(
      await send(b.app, cookie, 'POST', '/api/remote/lookup', {
        ref: '@ada@a.test',
      }),
    );
    const res = await send(b.app, cookie, 'PUT', '/api/remote/follow', {
      ref: found.uri as string,
    });
    expect(res.status).toBe(409);
  });

  it('says when no one has that handle', async () => {
    const { b } = twoServers();
    const bo = await cook(b.app, 'bo@example.com', 'Bo', 'bo');
    const res = await send(b.app, bo, 'POST', '/api/remote/lookup', {
      ref: '@nobody@a.test',
    });
    expect(res.status).toBe(404);
  });
});
