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
    ).toEqual([{ id: ada.id, name: 'Ada', bio: 'Bakes.' }]);
    // There's no way to list someone else's followers.
    const theirs = await get(app, `/api/cooks/${ada.id}/followers`, ben.cookie);
    expect(theirs.status).toBe(404);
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
});
