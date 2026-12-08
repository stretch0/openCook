import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { eq } from 'drizzle-orm';
import { schema } from '@opencook/db';
import { type App, get, json, send, setup, signUp } from './test-utils.js';

type Summary = {
  id: string;
  name: string;
  recipeCount: number;
  cover: { recipeId: string; imageUrl: string | null } | null;
  hasRecipe?: boolean;
};
type Detail = { id: string; name: string; recipes: { id: string }[] };

async function recipe(app: App, cookie: string, body: object) {
  const res = await send(app, cookie, 'POST', '/api/recipes', {
    visibility: 'private',
    ...body,
  });
  expect(res.status).toBe(201);
  return (await res.json()) as { id: string };
}

async function collection(app: App, cookie: string, body: object) {
  const res = await send(app, cookie, 'POST', '/api/collections', body);
  expect(res.status).toBe(201);
  return (await res.json()) as Detail;
}

const ids = (c: Detail) => c.recipes.map((r) => r.id);

async function list(app: App, cookie: string, query = '') {
  return (await (
    await get(app, `/api/collections${query}`, cookie)
  ).json()) as Summary[];
}

describe('collections', () => {
  it('makes, fills, orders, renames and deletes a collection', async () => {
    const { app } = setup();
    const { cookie } = await signUp(app, 'cook@example.com');
    const dal = await recipe(app, cookie, { title: 'Dal' });
    const curry = await recipe(app, cookie, { title: 'Curry' });
    const soup = await recipe(app, cookie, { title: 'Soup' });

    const weeknight = await collection(app, cookie, {
      name: 'Weeknight',
      recipeIds: [dal.id],
    });
    expect(ids(weeknight)).toEqual([dal.id]);

    // New recipes go at the end; adding one twice doesn't move it.
    for (const r of [curry, soup, dal]) {
      const res = await send(
        app,
        cookie,
        'POST',
        `/api/collections/${weeknight.id}/recipes`,
        { recipeId: r.id },
      );
      expect(res.status).toBe(200);
    }
    let detail = (await json(
      await get(app, `/api/collections/${weeknight.id}`, cookie),
    )) as unknown as Detail;
    expect(ids(detail)).toEqual([dal.id, curry.id, soup.id]);

    detail = (await json(
      await send(app, cookie, 'PUT', `/api/collections/${weeknight.id}/order`, {
        recipeIds: [soup.id, dal.id],
      }),
    )) as unknown as Detail;
    // Anything left out keeps its place after the ones given.
    expect(ids(detail)).toEqual([soup.id, dal.id, curry.id]);

    const renamed = await send(
      app,
      cookie,
      'PATCH',
      `/api/collections/${weeknight.id}`,
      { name: 'Quick suppers' },
    );
    expect(((await renamed.json()) as Detail).name).toBe('Quick suppers');

    // Names are unique per person, ignoring case.
    const clash = await send(app, cookie, 'POST', '/api/collections', {
      name: 'quick  SUPPERS',
    });
    expect(clash.status).toBe(409);

    detail = (await json(
      await send(
        app,
        cookie,
        'DELETE',
        `/api/collections/${weeknight.id}/recipes/${dal.id}`,
      ),
    )) as unknown as Detail;
    expect(ids(detail)).toEqual([soup.id, curry.id]);
    // Taking it out doesn't delete it.
    expect((await get(app, `/api/recipes/${dal.id}`, cookie)).status).toBe(200);

    // Deleting the collection keeps its recipes.
    expect(
      (await send(app, cookie, 'DELETE', `/api/collections/${weeknight.id}`))
        .status,
    ).toBe(204);
    expect((await get(app, `/api/recipes/${soup.id}`, cookie)).status).toBe(
      200,
    );
    expect(await list(app, cookie)).toEqual([]);
  });

  it('lists collections by name with a cover and whether they hold a recipe', async () => {
    const { app } = setup();
    const { cookie } = await signUp(app, 'cook@example.com');
    const plain = await recipe(app, cookie, { title: 'Stew' });
    const pictured = await recipe(app, cookie, { title: 'Pie' });
    const christmas = await collection(app, cookie, {
      name: 'christmas',
      recipeIds: [plain.id, pictured.id],
    });
    await collection(app, cookie, { name: 'Batch cook' });

    const all = await list(app, cookie, `?recipe=${pictured.id}`);
    expect(all.map((c) => c.name)).toEqual(['Batch cook', 'christmas']);
    expect(all[0]).toMatchObject({
      recipeCount: 0,
      cover: null,
      hasRecipe: false,
    });
    expect(all[1]).toMatchObject({
      id: christmas.id,
      recipeCount: 2,
      // No photos: the first recipe's drawing.
      cover: { recipeId: plain.id, imageUrl: null },
      hasRecipe: true,
    });
    expect((await list(app, cookie))[0].hasRecipe).toBeUndefined();
  });

  it('uses the first recipe with a photo as the cover', async () => {
    const { app, db } = setup();
    const { cookie } = await signUp(app, 'cook@example.com');
    const plain = await recipe(app, cookie, { title: 'Stew' });
    const pictured = await recipe(app, cookie, { title: 'Pie' });
    const owner = db.select().from(schema.user).get();
    const [image] = db
      .insert(schema.image)
      .values({ ownerId: owner?.id ?? '', hash: 'abc', width: 1, height: 1 })
      .returning()
      .all();
    db.update(schema.recipe)
      .set({ imageId: image.id })
      .where(eq(schema.recipe.id, pictured.id))
      .run();
    await collection(app, cookie, {
      name: 'Winter',
      recipeIds: [plain.id, pictured.id],
    });
    const [winter] = await list(app, cookie);
    expect(winter.cover).toEqual(
      expect.objectContaining({
        recipeId: pictured.id,
        imageUrl: `/api/images/${image.id}`,
      }),
    );
  });

  it("holds the household's and public recipes, and only the owner's collections are theirs", async () => {
    const { app } = setup();
    const andrew = await signUp(app, 'andrew@example.com');
    const sam = await signUp(app, 'sam@example.com');
    const other = await signUp(app, 'other@example.com');
    const { code } = (await (
      await send(app, andrew.cookie, 'POST', '/api/household/invites')
    ).json()) as { code: string };
    await send(app, sam.cookie, 'POST', '/api/household/join', { code });

    const samsDal = await recipe(app, sam.cookie, { title: "Sam's dal" });
    const publicPie = await recipe(app, other.cookie, {
      title: 'Pie',
      visibility: 'public',
    });
    const secret = await recipe(app, other.cookie, { title: 'Secret' });

    const faves = await collection(app, andrew.cookie, {
      name: 'Favourites',
      recipeIds: [samsDal.id, publicPie.id],
    });
    expect(ids(faves)).toEqual([samsDal.id, publicPie.id]);

    // Not a recipe Andrew can see.
    expect(
      (
        await send(
          app,
          andrew.cookie,
          'POST',
          `/api/collections/${faves.id}/recipes`,
          { recipeId: secret.id },
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await send(app, andrew.cookie, 'POST', '/api/collections', {
          name: 'Nope',
          recipeIds: [secret.id],
        })
      ).status,
    ).toBe(404);
    expect((await list(app, andrew.cookie)).map((c) => c.name)).toEqual([
      'Favourites',
    ]);

    // Collections are personal, even within a household.
    expect(await list(app, sam.cookie)).toEqual([]);
    expect(
      (await get(app, `/api/collections/${faves.id}`, sam.cookie)).status,
    ).toBe(404);
    for (const [method, path, body] of [
      ['PATCH', `/api/collections/${faves.id}`, { name: 'Mine' }],
      ['DELETE', `/api/collections/${faves.id}`, undefined],
      [
        'POST',
        `/api/collections/${faves.id}/recipes`,
        { recipeId: samsDal.id },
      ],
    ] as const) {
      expect((await send(app, sam.cookie, method, path, body)).status).toBe(
        404,
      );
    }

    // When Sam leaves, their private recipe drops out of Andrew's view…
    await send(app, sam.cookie, 'POST', '/api/household/leave');
    let detail = (await json(
      await get(app, `/api/collections/${faves.id}`, andrew.cookie),
    )) as unknown as Detail;
    expect(ids(detail)).toEqual([publicPie.id]);
    expect((await list(app, andrew.cookie))[0].recipeCount).toBe(1);

    // …and deleting a recipe takes it out of every collection.
    await send(app, other.cookie, 'DELETE', `/api/recipes/${publicPie.id}`);
    detail = (await json(
      await get(app, `/api/collections/${faves.id}`, andrew.cookie),
    )) as unknown as Detail;
    expect(ids(detail)).toEqual([]);
  });

  it('needs a name and a signed-in user', async () => {
    const { app } = setup();
    // Signed out, the screen shows none; making one needs a session.
    const none = await get(app, '/api/collections');
    expect(none.status).toBe(200);
    expect(await none.json()).toEqual([]);
    expect(
      (await send(app, '', 'POST', '/api/collections', { name: 'Soups' }))
        .status,
    ).toBe(401);
    const { cookie } = await signUp(app, 'cook@example.com');
    expect(
      (await send(app, cookie, 'POST', '/api/collections', { name: '  ' }))
        .status,
    ).toBe(400);
  });
});

async function connect(app: App, cookie: string, scopes: string[]) {
  const res = await send(app, cookie, 'POST', '/api/tokens', {
    name: 'Claude',
    scopes,
  });
  const { token } = (await res.json()) as { token: string };
  const client = new Client({ name: 'test', version: '1.0.0' });
  await client.connect(
    new StreamableHTTPClientTransport(new URL('http://localhost:3000/mcp'), {
      fetch: ((url: string | URL, init?: RequestInit) =>
        app.request(String(url), init)) as typeof fetch,
      requestInit: { headers: { authorization: `Bearer ${token}` } },
    }),
  );
  return client;
}

function data(result: unknown) {
  const r = result as { content: { text: string }[]; isError?: boolean };
  if (r.isError) throw new Error(r.content[0].text);
  return JSON.parse(r.content[0].text);
}

describe('collection tools (mcp)', () => {
  it('offers reading with recipes:read and changes with recipes:write', async () => {
    const { app } = setup();
    const { cookie } = await signUp(app, 'cook@example.com');
    const reader = await connect(app, cookie, ['recipes:read']);
    const names = (await reader.listTools()).tools.map((t) => t.name);
    expect(names).toEqual(
      expect.arrayContaining(['list_collections', 'get_collection']),
    );
    expect(names).not.toContain('create_collection');
    expect(names).not.toContain('add_to_collection');

    const lists = await connect(app, cookie, ['lists:read']);
    expect((await lists.listTools()).tools.map((t) => t.name)).not.toContain(
      'list_collections',
    );
  });

  it('makes and fills collections like the app does', async () => {
    const { app } = setup();
    const { cookie } = await signUp(app, 'cook@example.com');
    const dal = await recipe(app, cookie, { title: 'Dal' });
    const soup = await recipe(app, cookie, { title: 'Soup' });
    const client = await connect(app, cookie, [
      'recipes:read',
      'recipes:write',
    ]);

    const made = data(
      await client.callTool({
        name: 'create_collection',
        arguments: { name: 'Batch cook', recipe_ids: [dal.id] },
      }),
    );
    expect(made).toMatchObject({
      name: 'Batch cook',
      url: `http://localhost:3000/collections/${made.id}`,
      recipes: [{ id: dal.id, title: 'Dal' }],
    });

    const added = data(
      await client.callTool({
        name: 'add_to_collection',
        arguments: { collection_id: made.id, recipe_ids: [soup.id, dal.id] },
      }),
    );
    expect(added.recipes.map((r: { id: string }) => r.id)).toEqual([
      dal.id,
      soup.id,
    ]);

    expect(
      data(await client.callTool({ name: 'list_collections', arguments: {} })),
    ).toEqual([{ id: made.id, name: 'Batch cook', recipe_count: 2 }]);

    const removed = data(
      await client.callTool({
        name: 'remove_from_collection',
        arguments: { collection_id: made.id, recipe_ids: [dal.id] },
      }),
    );
    expect(removed.recipes.map((r: { id: string }) => r.id)).toEqual([soup.id]);
    expect(
      data(
        await client.callTool({
          name: 'get_collection',
          arguments: { id: made.id },
        }),
      ).recipes,
    ).toHaveLength(1);

    // The same rules as the app: names must differ.
    const clash = (await client.callTool({
      name: 'create_collection',
      arguments: { name: 'batch cook' },
    })) as { isError?: boolean; content: { text: string }[] };
    expect(clash.isError).toBe(true);
    expect(clash.content[0].text).toContain('already have a collection');

    // The recipe itself is still there.
    expect((await get(app, `/api/recipes/${dal.id}`, cookie)).status).toBe(200);
  });
});
