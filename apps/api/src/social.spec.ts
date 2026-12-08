import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { eq } from 'drizzle-orm';
import { type Db, schema } from '@opencook/db';
import { type App, get, json, send, setup, signUp } from './test-utils.js';

type Body = Record<string, any>;

async function person(app: App, email: string, name: string) {
  const { cookie } = await signUp(app, email, { name });
  const me = await json(await get(app, '/api/me', cookie));
  return { cookie, id: me.id as string };
}

async function recipe(
  app: App,
  cookie: string,
  title: string,
  visibility: 'private' | 'unlisted' | 'public',
) {
  const res = await send(app, cookie, 'POST', '/api/recipes', {
    title,
    visibility,
    ingredients: ['1 onion'],
  });
  expect(res.status).toBe(201);
  return (await res.json()) as Body;
}

/** Recipes made in one test can share a millisecond; spread them out. */
function madeAt(db: Db, id: string, minutesAgo: number) {
  db.update(schema.recipe)
    .set({ createdAt: new Date(Date.now() - minutesAgo * 60_000) })
    .where(eq(schema.recipe.id, id))
    .run();
}

async function cooks() {
  const ctx = setup();
  const ada = await person(ctx.app, 'ada@example.com', 'Ada');
  const ben = await person(ctx.app, 'ben@example.com', 'Ben');
  return { ...ctx, ada, ben };
}

const titles = (recipes: Body[]) => recipes.map((r) => r.title);

describe('profiles', () => {
  it('have a bio, edited from your own settings', async () => {
    const { app, ada, ben } = await cooks();
    const res = await send(app, ada.cookie, 'PATCH', '/api/me', {
      bio: '  Bread, mostly.  ',
    });
    expect(await json(res)).toMatchObject({
      name: 'Ada',
      bio: 'Bread, mostly.',
    });

    const profile = await json(
      await get(app, `/api/cooks/${ada.id}`, ben.cookie),
    );
    expect(profile).toMatchObject({
      id: ada.id,
      name: 'Ada',
      bio: 'Bread, mostly.',
      followers: 0,
      following: 0,
      isMe: false,
      followedByMe: false,
    });

    // An empty bio clears it.
    await send(app, ada.cookie, 'PATCH', '/api/me', { bio: '' });
    expect((await json(await get(app, '/api/me', ada.cookie))).bio).toBeNull();
    const tooLong = await send(app, ada.cookie, 'PATCH', '/api/me', {
      bio: 'x'.repeat(201),
    });
    expect(tooLong.status).toBe(400);
  });

  it('only show public recipes, even to their owner', async () => {
    const { app, ada, ben } = await cooks();
    await recipe(app, ada.cookie, 'Public loaf', 'public');
    await recipe(app, ada.cookie, 'Link-only scones', 'unlisted');
    await recipe(app, ada.cookie, 'Secret soup', 'private');

    for (const viewer of [ben, ada]) {
      const profile = await json(
        await get(app, `/api/cooks/${ada.id}`, viewer.cookie),
      );
      expect(titles(profile.recipes as Body[])).toEqual(['Public loaf']);
    }
    const mine = await json(await get(app, '/api/cooks/me', ada.cookie));
    expect(mine).toMatchObject({ id: ada.id, isMe: true });
  });

  it('need signing in, and unknown cooks are not found', async () => {
    const { app, ada } = await cooks();
    expect((await get(app, `/api/cooks/${ada.id}`)).status).toBe(401);
    // Signed out, Discover's feed is empty rather than an error.
    const feed = await get(app, '/api/cooks/feed');
    expect(feed.status).toBe(200);
    expect(await feed.json()).toEqual({ recipes: [], next: null });
    expect((await get(app, '/api/cooks/nobody', ada.cookie)).status).toBe(404);
  });
});

describe('following', () => {
  it('counts followers and following, and can be undone', async () => {
    const { app, ada, ben } = await cooks();
    const followed = await send(
      app,
      ben.cookie,
      'PUT',
      `/api/cooks/${ada.id}/follow`,
    );
    expect(await json(followed)).toEqual({ followedByMe: true, followers: 1 });
    // Following twice changes nothing.
    await send(app, ben.cookie, 'PUT', `/api/cooks/${ada.id}/follow`);

    expect(
      await json(await get(app, `/api/cooks/${ada.id}`, ben.cookie)),
    ).toMatchObject({ followers: 1, following: 0, followedByMe: true });
    expect(
      await json(await get(app, `/api/cooks/${ben.id}`, ada.cookie)),
    ).toMatchObject({ followers: 0, following: 1, followsMe: true });

    const undone = await send(
      app,
      ben.cookie,
      'DELETE',
      `/api/cooks/${ada.id}/follow`,
    );
    expect(await json(undone)).toEqual({ followedByMe: false, followers: 0 });
  });

  it("can't follow yourself", async () => {
    const { app, db, ada } = await cooks();
    for (const path of [
      `/api/cooks/${ada.id}/follow`,
      '/api/cooks/me/follow',
    ]) {
      const res = await send(app, ada.cookie, 'PUT', path);
      expect(res.status).toBe(422);
      expect((await json(res)).error).toBe("You can't follow yourself.");
    }
    // The database refuses it too.
    expect(() =>
      db
        .insert(schema.follow)
        .values({ followerId: ada.id, followeeId: ada.id })
        .run(),
    ).toThrow();
  });

  it('leaves room for cooks on other servers', async () => {
    const { app, db, ada, ben } = await cooks();
    const res = await send(
      app,
      ada.cookie,
      'PUT',
      `/api/cooks/${encodeURIComponent('@sam@cook.example')}/follow`,
    );
    expect(res.status).toBe(422);

    // A remote actor following Ada fits the same table, waiting for Accept.
    db.insert(schema.follow)
      .values({
        followerActorUri: 'https://cook.example/users/sam',
        followeeId: ada.id,
        status: 'pending',
        activityUri: 'https://cook.example/activities/1',
      })
      .run();
    // Each side needs exactly one of a local id or an actor URI.
    expect(() =>
      db
        .insert(schema.follow)
        .values({
          followerId: ben.id,
          followerActorUri: 'https://cook.example/users/sam',
          followeeId: ada.id,
        })
        .run(),
    ).toThrow();
    expect(() =>
      db.insert(schema.follow).values({ followerId: ben.id }).run(),
    ).toThrow();
    // Pending follows aren't counted yet.
    expect(
      (await json(await get(app, `/api/cooks/${ada.id}`, ben.cookie)))
        .followers,
    ).toBe(0);
  });

  it('shows you who follows you, and nobody else', async () => {
    const { app, ada, ben } = await cooks();
    await send(app, ada.cookie, 'PATCH', '/api/me', { bio: 'Bakes.' });
    await send(app, ben.cookie, 'PUT', `/api/cooks/${ada.id}/follow`);

    expect(
      await json(await get(app, '/api/cooks/me/followers', ada.cookie)),
    ).toEqual([{ id: ben.id, name: 'Ben', bio: null }]);
    expect(
      await json(await get(app, '/api/cooks/me/following', ben.cookie)),
    ).toEqual([
      {
        id: ada.id,
        name: 'Ada',
        bio: 'Bakes.',
        username: null,
        // How many public recipes they have, for the list of who you follow.
        publicRecipes: 0,
        followedByMe: true,
      },
    ]);
    // There's no way to list someone else's followers.
    const theirs = await get(app, `/api/cooks/${ada.id}/followers`, ben.cookie);
    expect(theirs.status).toBe(404);
  });
});

describe('finding cooks here', () => {
  async function find(app: App, cookie: string, q: string) {
    const res = await get(app, `/api/cooks?q=${encodeURIComponent(q)}`, cookie);
    expect(res.status).toBe(200);
    return (await res.json()) as Body[];
  }

  it('finds people by any part of their name, and not yourself', async () => {
    const { app, db, ada, ben } = await cooks();
    const danica = await person(app, 'dan@example.com', 'Danica Lopez');
    await person(app, 'dani@example.com', 'Daniel Okafor');
    await recipe(app, danica.cookie, 'Mole', 'public');
    await recipe(app, danica.cookie, 'Family stew', 'private');
    await send(app, ada.cookie, 'PUT', `/api/cooks/${danica.id}/follow`);
    db.update(schema.user)
      .set({ username: 'danica' })
      .where(eq(schema.user.id, danica.id))
      .run();

    expect((await find(app, ada.cookie, 'dan')).map((c) => c.name)).toEqual([
      'Danica Lopez',
      'Daniel Okafor',
    ]);
    // Every word has to match, in any order and case.
    const [found, ...rest] = await find(app, ada.cookie, 'LOPEZ dan');
    expect(rest).toEqual([]);
    expect(found).toEqual({
      id: danica.id,
      name: 'Danica Lopez',
      bio: null,
      username: 'danica',
      publicRecipes: 1,
      followedByMe: true,
    });
    expect((await find(app, ben.cookie, 'lopez'))[0].followedByMe).toBe(false);
    // By username, with or without this server's name.
    for (const q of ['@danica', '@danica@localhost:3000'])
      expect((await find(app, ben.cookie, q)).map((c) => c.id)).toEqual([
        danica.id,
      ]);
    // Not yourself, and wildcards are just characters.
    expect(await find(app, danica.cookie, 'danica')).toEqual([]);
    expect(await find(app, ada.cookie, '%')).toEqual([]);
    expect(await find(app, ada.cookie, '_')).toEqual([]);
  });

  it("doesn't find someone who turned it off, though their profile still opens", async () => {
    const { app, ada, ben } = await cooks();
    expect((await json(await get(app, '/api/me', ada.cookie))).findable).toBe(
      true,
    );
    const off = await json(
      await send(app, ada.cookie, 'PATCH', '/api/me', { findable: false }),
    );
    expect(off.findable).toBe(false);
    expect(await find(app, ben.cookie, 'ada')).toEqual([]);
    expect((await get(app, `/api/cooks/${ada.id}`, ben.cookie)).status).toBe(
      200,
    );
    await send(app, ada.cookie, 'PATCH', '/api/me', { findable: true });
    expect((await find(app, ben.cookie, 'ada')).map((c) => c.id)).toEqual([
      ada.id,
    ]);
  });

  it('needs something to search for, and a signed-in cook', async () => {
    const { app, ada } = await cooks();
    expect((await get(app, '/api/cooks?q=', ada.cookie)).status).toBe(400);
    expect((await get(app, '/api/cooks?q=ada', '')).status).toBe(401);
  });
});

describe('the feed', () => {
  it("has followed cooks' public recipes, newest first, and nothing else", async () => {
    const { app, db, ada, ben } = await cooks();
    const cy = await person(app, 'cy@example.com', 'Cy');
    await send(app, ben.cookie, 'PUT', `/api/cooks/${ada.id}/follow`);

    const older = await recipe(app, ada.cookie, 'Older loaf', 'public');
    madeAt(db, older.id, 10);
    await recipe(app, ada.cookie, 'Scones', 'unlisted');
    await recipe(app, ada.cookie, 'Soup', 'private');
    await recipe(app, cy.cookie, 'Not followed', 'public');
    await recipe(app, ben.cookie, 'My own', 'public');
    const newest = await recipe(app, ada.cookie, 'Newer loaf', 'public');

    const feed = await json(await get(app, '/api/cooks/feed', ben.cookie));
    expect(titles(feed.recipes as Body[])).toEqual([
      'Newer loaf',
      'Older loaf',
    ]);
    expect((feed.recipes as Body[])[0].owner).toEqual({
      id: ada.id,
      name: 'Ada',
    });
    expect(feed.next).toBeNull();

    // A recipe made private leaves the feed.
    await send(app, ada.cookie, 'PUT', `/api/recipes/${newest.id}/visibility`, {
      visibility: 'private',
    });
    const after = await json(await get(app, '/api/cooks/feed', ben.cookie));
    expect(titles(after.recipes as Body[])).toEqual(['Older loaf']);

    // Unfollowing empties it.
    await send(app, ben.cookie, 'DELETE', `/api/cooks/${ada.id}/follow`);
    const empty = await json(await get(app, '/api/cooks/feed', ben.cookie));
    expect(empty.recipes).toEqual([]);
  });

  it('comes in pages', async () => {
    const { app, db, ada, ben } = await cooks();
    await send(app, ben.cookie, 'PUT', `/api/cooks/${ada.id}/follow`);
    const ids: string[] = [];
    for (const n of [1, 2, 3, 4, 5]) {
      const r = await recipe(app, ada.cookie, `Loaf ${n}`, 'public');
      madeAt(db, r.id, 10 - n);
      ids.push(r.id);
    }
    // Two made in the same millisecond still each come once.
    const twin = await recipe(app, ada.cookie, 'Loaf 0', 'public');
    const [first] = db
      .select({ at: schema.recipe.createdAt })
      .from(schema.recipe)
      .where(eq(schema.recipe.id, ids[0]))
      .all();
    db.update(schema.recipe)
      .set({ createdAt: first.at })
      .where(eq(schema.recipe.id, twin.id))
      .run();
    const seen: string[] = [];
    let before: string | null = '';
    while (before !== null) {
      const query: string = before ? `&before=${before}` : '';
      const page = await json(
        await get(app, `/api/cooks/feed?limit=2${query}`, ben.cookie),
      );
      seen.push(...titles(page.recipes as Body[]));
      before = page.next as string | null;
    }
    expect(seen.slice(0, 3)).toEqual(['Loaf 5', 'Loaf 4', 'Loaf 3']);
    expect(seen[3]).toBe('Loaf 2');
    expect(seen.slice(4).sort()).toEqual(['Loaf 0', 'Loaf 1']);
    const bad = await get(app, '/api/cooks/feed?before=nonsense', ben.cookie);
    expect(bad.status).toBe(422);
  });
});

describe('social MCP tools', () => {
  async function connect(app: App, cookie: string, scopes: string[]) {
    const created = await json(
      await send(app, cookie, 'POST', '/api/tokens', { name: 'AI', scopes }),
    );
    const client = new Client({ name: 'test', version: '1.0.0' });
    await client.connect(
      new StreamableHTTPClientTransport(new URL('http://localhost:3000/mcp'), {
        fetch: ((url: string | URL, init?: RequestInit) =>
          app.request(String(url), init)) as typeof fetch,
        requestInit: {
          headers: { authorization: `Bearer ${created.token as string}` },
        },
      }),
    );
    return client;
  }

  const data = (result: unknown) => {
    const r = result as { content: { text: string }[]; isError?: boolean };
    if (r.isError) throw new Error(r.content[0].text);
    return JSON.parse(r.content[0].text);
  };

  it('read the feed with recipes:read, and follow with recipes:write', async () => {
    const { app, ada, ben } = await cooks();
    const loaf = await recipe(app, ada.cookie, 'Loaf', 'public');

    const reader = await connect(app, ben.cookie, ['recipes:read']);
    const names = (await reader.listTools()).tools.map((t) => t.name);
    expect(names).toContain('get_feed');
    expect(names).toContain('get_cook');
    expect(names).toContain('find_cooks');
    expect(names).not.toContain('follow_cook');

    const writer = await connect(app, ben.cookie, [
      'recipes:read',
      'recipes:write',
    ]);
    // Follow whoever wrote a recipe the assistant found.
    expect(
      data(
        await writer.callTool({
          name: 'follow_cook',
          arguments: { recipe_id: loaf.id },
        }),
      ),
    ).toEqual({ following: true, followers: 1 });

    const feed = data(
      await reader.callTool({ name: 'get_feed', arguments: {} }),
    );
    expect(feed.recipes).toHaveLength(1);
    expect(feed.recipes[0]).toMatchObject({
      title: 'Loaf',
      cook: { id: ada.id, name: 'Ada' },
      url: `http://localhost:3000/recipes/${loaf.id}`,
    });

    expect(
      data(
        await reader.callTool({
          name: 'find_cooks',
          arguments: { name: 'ad' },
        }),
      ),
    ).toEqual([
      {
        id: ada.id,
        url: `http://localhost:3000/cooks/${ada.id}`,
        name: 'Ada',
        username: null,
        bio: null,
        public_recipes: 1,
        following: true,
      },
    ]);

    const cook = data(
      await reader.callTool({
        name: 'get_cook',
        arguments: { cook_id: ada.id },
      }),
    );
    expect(cook).toMatchObject({
      name: 'Ada',
      followers: 1,
      user_follows_them: true,
    });

    const self = (await writer.callTool({
      name: 'follow_cook',
      arguments: { cook_id: ben.id },
    })) as { isError?: boolean };
    expect(self.isError).toBe(true);

    expect(
      data(
        await writer.callTool({
          name: 'unfollow_cook',
          arguments: { cook_id: ada.id },
        }),
      ),
    ).toEqual({ following: false, followers: 0 });
  });

  it('searches cooks and recipes on other servers that someone here follows', async () => {
    const { app, db, ada, ben } = await cooks();
    const sam = 'https://cook.example/users/sam';
    const kim = 'https://cook.example/users/kim';
    for (const [uri, name, handle] of [
      [sam, 'Sam Ortiz', '@sam@cook.example'],
      [kim, 'Kim Park', '@kim@cook.example'],
    ]) {
      db.insert(schema.remoteActor)
        .values({ uri, inbox: `${uri}/inbox`, name, handle })
        .run();
    }
    // Ben follows Sam; Kim only follows Ada, which stays private.
    db.insert(schema.follow)
      .values({ followerId: ben.id, followeeActorUri: sam, status: 'accepted' })
      .run();
    db.insert(schema.follow)
      .values({ followerActorUri: kim, followeeId: ada.id, status: 'accepted' })
      .run();
    db.insert(schema.remoteRecipe)
      .values({
        uri: 'https://cook.example/notes/1',
        actorUri: sam,
        url: 'https://cook.example/r/1',
        title: 'Green mole',
        description: 'Pumpkin seeds and tomatillos.',
        tags: ['mexican'],
        ingredients: ['100 g pumpkin seeds'],
        steps: ['Toast the seeds.'],
        publishedAt: new Date(),
      })
      .run();

    const found = await json(
      await get(app, '/api/remote/cooks?q=ortiz', ada.cookie),
    );
    expect(found).toEqual([
      {
        uri: sam,
        name: 'Sam Ortiz',
        handle: '@sam@cook.example',
        url: null,
        summary: null,
        status: null,
      },
    ]);
    const forBen = (await (
      await get(app, '/api/remote/cooks?q=sam', ben.cookie)
    ).json()) as Body[];
    expect(forBen[0].status).toBe('accepted');
    expect(
      await json(await get(app, '/api/remote/cooks?q=kim', ada.cookie)),
    ).toEqual([]);

    const recipes = await json(
      await get(app, '/api/remote/recipes?q=mole%20mexican', ada.cookie),
    );
    expect(recipes).toMatchObject([
      {
        title: 'Green mole',
        owner: { id: sam, name: 'Sam Ortiz' },
        remote: {
          handle: '@sam@cook.example',
          url: 'https://cook.example/r/1',
        },
      },
    ]);
    expect(
      await json(await get(app, '/api/remote/recipes?q=tamales', ada.cookie)),
    ).toEqual([]);
  });
});
