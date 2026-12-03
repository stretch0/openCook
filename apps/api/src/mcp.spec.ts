import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import sharp from 'sharp';
import { type App, send, setup, signUp } from './test-utils.js';

async function tokenFor(app: App, cookie: string, scopes: string[]) {
  const res = await send(app, cookie, 'POST', '/api/tokens', {
    name: 'Claude',
    scopes,
  });
  expect(res.status).toBe(201);
  return ((await res.json()) as { token: string }).token;
}

async function connect(app: App, token: string) {
  const client = new Client({ name: 'test', version: '1.0.0' });
  const transport = new StreamableHTTPClientTransport(
    new URL('http://localhost:3000/mcp'),
    {
      fetch: ((url: string | URL, init?: RequestInit) =>
        app.request(String(url), init)) as typeof fetch,
      requestInit: { headers: { authorization: `Bearer ${token}` } },
    },
  );
  await client.connect(transport);
  return client;
}

function data(result: unknown) {
  const r = result as { content: { text: string }[]; isError?: boolean };
  if (r.isError) throw new Error(r.content[0].text);
  return JSON.parse(r.content[0].text);
}

describe('mcp', () => {
  it('needs a valid token', async () => {
    const { app } = setup();
    const res = await app.request('/mcp', { method: 'POST', body: '{}' });
    expect(res.status).toBe(401);
    expect(res.headers.get('www-authenticate')).toContain('Bearer');
    const bad = await app.request('/mcp', {
      method: 'POST',
      headers: { authorization: 'Bearer ock_nope' },
      body: '{}',
    });
    expect(bad.status).toBe(401);
  });

  it('only offers the tools a token allows', async () => {
    const { app } = setup();
    const { cookie } = await signUp(app, 'cook@example.com');
    const client = await connect(
      app,
      await tokenFor(app, cookie, ['recipes:read']),
    );
    const { tools } = await client.listTools();
    const names = tools.map((t) => t.name);
    expect(names).toContain('search_recipes');
    expect(names).not.toContain('create_recipe');
    expect(client.getInstructions()).toContain('Search before creating');
  });

  it('says what each ingredient shops as and asks about new names', async () => {
    const { app } = setup();
    const { cookie } = await signUp(app, 'cook@example.com');
    const client = await connect(
      app,
      await tokenFor(app, cookie, ['recipes:read', 'recipes:write']),
    );
    const created = data(
      await client.callTool({
        name: 'create_recipe',
        arguments: {
          title: 'Ginger rice',
          servings: 2,
          ingredients: [
            { quantity: 1, unit: 'piece', name: 'ginger', note: 'thumb-size' },
            'Scallions, sliced',
            'mouthwsh',
          ],
        },
      }),
    );
    expect(
      created.ingredients.map((i: { shops_as: string }) => i.shops_as),
    ).toEqual(['ginger', 'spring onion', 'mouthwsh']);
    expect(created.new_items).toMatchObject([
      { name: 'mouthwsh', did_you_mean: [{ name: 'mouthwash' }] },
    ]);
    expect(created.new_items[0].item_id).toEqual(expect.any(String));

    const updated = data(
      await client.callTool({
        name: 'update_recipe',
        arguments: { id: created.id, ingredients: ['2 tbsp mouthwsh'] },
      }),
    );
    // Known now, so nothing to ask about.
    expect(updated.new_items).toEqual([]);
    const renamed = data(
      await client.callTool({
        name: 'update_recipe',
        arguments: { id: created.id, title: 'Rice' },
      }),
    );
    expect(renamed.new_items).toBeUndefined();
  });

  it("saves amounts in the user's measures, rounded", async () => {
    const { app } = setup();
    const { cookie } = await signUp(app, 'cook@example.com');
    const client = await connect(
      app,
      await tokenFor(app, cookie, ['recipes:read', 'recipes:write']),
    );
    expect(client.getInstructions()).toContain('measures in metric');

    const created = data(
      await client.callTool({
        name: 'create_recipe',
        arguments: {
          title: 'Mac and cheese',
          ingredients: [
            '1 cup milk',
            { quantity: 1.375, unit: 'oz', name: 'parmesan' },
            '2 tbsp butter',
          ],
          steps: ['Warm 1 cup (240 ml) milk with 2 tbsp butter.'],
        },
      }),
    );
    expect(
      created.ingredients.map((i: { amount: string }) => i.amount),
    ).toEqual(['235 ml', '40 g', '2 tbsp']);
    expect(created.steps[0].text).toBe('Warm 240 ml milk with 2 tbsp butter.');

    const kept = data(
      await client.callTool({
        name: 'update_recipe',
        arguments: {
          id: created.id,
          ingredients: ['1 cup milk'],
          keep_units: true,
        },
      }),
    );
    const res = await app.request(`/api/recipes/${created.id}`, {
      headers: { cookie },
    });
    const saved = (await res.json()) as {
      ingredients: { quantity: number; unit: string }[];
    };
    expect(saved.ingredients[0]).toMatchObject({ quantity: 1, unit: 'cup' });
    expect(kept.ingredients[0].amount).toBe('235 ml');
  });

  it('asks US cooks for US measures', async () => {
    const { app } = setup();
    const { cookie } = await signUp(app, 'cook@example.com');
    await send(app, cookie, 'PATCH', '/api/me', { units: 'imperial' });
    const client = await connect(
      app,
      await tokenFor(app, cookie, ['recipes:read', 'recipes:write']),
    );
    expect(client.getInstructions()).toContain('measures in US measures');
    const created = data(
      await client.callTool({
        name: 'create_recipe',
        arguments: { title: 'Rice', ingredients: ['200 g rice'] },
      }),
    );
    expect(created.ingredients[0].amount).toBe('7 oz');
  });

  it('saves, scales, edits and finds recipes like the app does', async () => {
    const { app } = setup();
    const { cookie } = await signUp(app, 'cook@example.com');
    const client = await connect(
      app,
      await tokenFor(app, cookie, ['recipes:read', 'recipes:write']),
    );

    const created = data(
      await client.callTool({
        name: 'create_recipe',
        arguments: {
          title: 'Pancakes',
          servings: 4,
          tags: ['breakfast'],
          ingredients: [
            '200 g plain flour',
            '2 eggs',
            '300 ml milk',
            'pinch of salt',
          ],
          steps: [
            'Whisk 200 g flour with 300 ml milk and the eggs.',
            'Fry in batches.',
          ],
        },
      }),
    );
    expect(created).toMatchObject({
      title: 'Pancakes',
      servings: 4,
      yours: true,
    });

    const scaled = data(
      await client.callTool({
        name: 'get_recipe',
        arguments: { id: created.id, servings: 2 },
      }),
    );
    expect(scaled.ingredients.map((i: { amount: string }) => i.amount)).toEqual(
      ['100 g', '1', '150 ml', null],
    );
    expect(scaled.steps[0].text).toBe(
      'Whisk 100 g flour with 150 ml milk and the eggs.',
    );

    const found = data(
      await client.callTool({
        name: 'search_recipes',
        arguments: { query: 'flour' },
      }),
    );
    expect(found.map((r: { id: string }) => r.id)).toEqual([created.id]);

    // A partial update keeps everything not passed.
    const updated = data(
      await client.callTool({
        name: 'update_recipe',
        arguments: {
          id: created.id,
          title: 'Fluffy pancakes',
          expected_revision: 1,
        },
      }),
    );
    expect(updated).toMatchObject({ title: 'Fluffy pancakes', revision: 2 });
    expect(updated.ingredients).toHaveLength(4);

    const stale = (await client.callTool({
      name: 'update_recipe',
      arguments: { id: created.id, title: 'Again', expected_revision: 1 },
    })) as { isError?: boolean; content: { text: string }[] };
    expect(stale.isError).toBe(true);
    expect(stale.content[0].text).toMatch(/changed since/);

    data(
      await client.callTool({
        name: 'add_recipe_note',
        arguments: { id: created.id, text: 'Rest the batter' },
      }),
    );
    data(
      await client.callTool({
        name: 'log_cooked',
        arguments: { id: created.id, rating: 4 },
      }),
    );
    const after = data(
      await client.callTool({
        name: 'get_recipe',
        arguments: { id: created.id },
      }),
    );
    expect(after).toMatchObject({
      your_note: 'Rest the batter',
      times_cooked: 1,
    });

    // Deleting needs confirmation.
    const unconfirmed = (await client.callTool({
      name: 'delete_recipe',
      arguments: { id: created.id },
    })) as { isError?: boolean };
    expect(unconfirmed.isError).toBe(true);
    data(
      await client.callTool({
        name: 'delete_recipe',
        arguments: { id: created.id, confirm: true },
      }),
    );
    expect(
      data(await client.callTool({ name: 'search_recipes', arguments: {} })),
    ).toEqual([]);
  });

  it('names a token after the day when it has no name', async () => {
    const { app } = setup();
    const { cookie } = await signUp(app, 'cook@example.com');
    const res = await send(app, cookie, 'POST', '/api/tokens', {
      scopes: ['recipes:read'],
    });
    expect(res.status).toBe(201);
    expect(((await res.json()) as { name: string }).name).toMatch(
      /^Token from \d{1,2} \w{3} \d{4}$/,
    );
  });

  it('lists and revokes tokens', async () => {
    const { app } = setup();
    const { cookie } = await signUp(app, 'cook@example.com');
    const token = await tokenFor(app, cookie, ['recipes:read']);
    const list = (await (
      await app.request('/api/tokens', { headers: { cookie } })
    ).json()) as {
      id: string;
      prefix: string;
    }[];
    expect(list).toHaveLength(1);
    expect(token.startsWith(list[0].prefix)).toBe(true);
    await send(app, cookie, 'DELETE', `/api/tokens/${list[0].id}`);
    const res = await app.request('/mcp', {
      method: 'POST',
      headers: { authorization: `Bearer ${token}` },
      body: '{}',
    });
    expect(res.status).toBe(401);
  });

  it('reads and changes the shared shopping list', async () => {
    const { app } = setup();
    const { cookie } = await signUp(app, 'cook@example.com');
    const client = await connect(
      app,
      await tokenFor(app, cookie, [
        'recipes:read',
        'recipes:write',
        'lists:read',
        'lists:write',
      ]),
    );
    const recipe = data(
      await client.callTool({
        name: 'create_recipe',
        arguments: {
          title: 'Pancakes',
          servings: 4,
          ingredients: ['200 g plain flour', '2 eggs', '300 ml milk'],
        },
      }),
    );

    const addedItems = data(
      await client.callTool({
        name: 'add_shopping_items',
        arguments: { items: ['1 l milk', 'mouthwsh'] },
      }),
    );
    expect(addedItems[0]).toMatchObject({
      match: 'exact',
      line: { name: 'Milk', amount: '1 l', aisle: 'Dairy & eggs' },
    });
    expect(addedItems[1]).toMatchObject({
      match: 'new',
      did_you_mean: [{ name: 'mouthwash' }],
    });

    const fromRecipe = data(
      await client.callTool({
        name: 'add_recipe_to_shopping_list',
        arguments: { recipe_id: recipe.id, servings: 8 },
      }),
    );
    // The milk adds to the line already there: 1 l + 600 ml.
    expect(
      fromRecipe.find(
        (a: { line: { name: string } }) => a.line.name === 'Milk',
      ),
    ).toMatchObject({
      added_to_existing_line: true,
      line: { amount: '1.6 l', for_recipes: ['Pancakes'] },
    });

    data(
      await client.callTool({
        name: 'merge_items',
        arguments: {
          from_item_id: addedItems[1].line.item_id,
          into_item_id: addedItems[1].did_you_mean[0].item_id,
        },
      }),
    );

    const list = data(
      await client.callTool({ name: 'get_shopping_list', arguments: {} }),
    );
    // Section by section: dairy & eggs, the cupboard, then toiletries.
    expect(list.to_buy.map((l: { name: string }) => l.name)).toEqual([
      'Milk',
      'Eggs',
      'Plain flour',
      'Mouthwsh',
    ]);
    const milk = list.to_buy[0];
    data(
      await client.callTool({
        name: 'check_off_items',
        arguments: { ids: [milk.id] },
      }),
    );
    const history = data(
      await client.callTool({
        name: 'get_purchase_history',
        arguments: { item_id: milk.item_id },
      }),
    );
    expect(history).toEqual([
      expect.objectContaining({
        name: 'Milk',
        quantity: 1.6,
        unit: 'l',
        source: 'mcp',
      }),
    ]);
  });

  it('keeps list tools behind the list scopes', async () => {
    const { app } = setup();
    const { cookie } = await signUp(app, 'cook@example.com');
    const client = await connect(
      app,
      await tokenFor(app, cookie, ['lists:read']),
    );
    const names = (await client.listTools()).tools.map((t) => t.name);
    expect(names).toContain('get_shopping_list');
    expect(names).not.toContain('add_shopping_items');
    expect(names).not.toContain('search_recipes');
  });

  it('finds a photo for a recipe and sets it, when photo search is on', async () => {
    const off = setup();
    const offCookie = (await signUp(off.app, 'a@example.com')).cookie;
    const offClient = await connect(
      off.app,
      await tokenFor(off.app, offCookie, ['recipes:read', 'recipes:write']),
    );
    const offNames = (await offClient.listTools()).tools.map((t) => t.name);
    expect(offNames).not.toContain('find_recipe_photos');

    const photo = {
      id: 7,
      width: 1200,
      height: 800,
      url: 'https://www.pexels.com/photo/soup-7/',
      photographer: 'Sam',
      alt: 'Tomato soup in a bowl',
      src: {
        medium: 'https://images.pexels.com/7/m.jpeg',
        large: 'https://images.pexels.com/7/l.jpeg',
        large2x: 'https://images.pexels.com/7/l2.jpeg',
      },
    };
    const photoFetch = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('/v1/search')) return Response.json({ photos: [photo] });
      if (url.endsWith('/v1/photos/7')) return Response.json(photo);
      const png = await sharp({
        create: { width: 8, height: 8, channels: 3, background: '#c33' },
      })
        .png()
        .toBuffer();
      return new Response(new Uint8Array(png));
    }) as typeof fetch;
    const { app } = setup(
      { PEXELS_API_KEY: 'k', ALLOW_PRIVATE_IMPORTS: 'true' },
      { photoFetch },
    );
    const { cookie } = await signUp(app, 'cook@example.com');
    const client = await connect(
      app,
      await tokenFor(app, cookie, ['recipes:read', 'recipes:write']),
    );
    const saved = data(
      await client.callTool({
        name: 'create_recipe',
        arguments: { title: 'Tomato soup' },
      }),
    );
    const [found] = data(
      await client.callTool({
        name: 'search_recipes',
        arguments: { query: 'soup' },
      }),
    );
    expect(found.has_photo).toBe(false);
    const results = data(
      await client.callTool({
        name: 'find_recipe_photos',
        arguments: { query: 'tomato soup' },
      }),
    );
    expect(results.photos[0]).toMatchObject({
      photo_id: '7',
      description: 'Tomato soup in a bowl',
    });
    const set = data(
      await client.callTool({
        name: 'set_recipe_photo',
        arguments: { recipe_id: saved.id, photo_id: '7' },
      }),
    );
    expect(set.credit.name).toBe('Sam');
    expect(set.image_url).toMatch(/^\/api\/images\//);
  });

  it('plans meals and shops for them, asking about what you probably have', async () => {
    const { app } = setup();
    const { cookie } = await signUp(app, 'cook@example.com');
    const client = await connect(
      app,
      await tokenFor(app, cookie, [
        'recipes:write',
        'plan:read',
        'plan:write',
        'lists:write',
        'pantry:read',
        'pantry:write',
      ]),
    );
    const curry = data(
      await client.callTool({
        name: 'create_recipe',
        arguments: {
          title: 'Curry',
          servings: 2,
          ingredients: ['1 onion', '1 tsp cumin', '400 ml coconut milk'],
        },
      }),
    );

    data(
      await client.callTool({
        name: 'update_pantry',
        arguments: { add_staples: ['cumin', 'salt'] },
      }),
    );
    const pantry = data(
      await client.callTool({ name: 'get_pantry', arguments: {} }),
    );
    expect(pantry.staples).toEqual(['cumin', 'salt']);

    const planned = data(
      await client.callTool({
        name: 'add_to_meal_plan',
        arguments: { day: '2026-11-18', recipe_id: curry.id, servings: 4 },
      }),
    );
    expect(planned).toMatchObject({
      title: 'Curry',
      meal: 'dinner',
      servings: 4,
      cooked: false,
    });

    const preview = data(
      await client.callTool({
        name: 'preview_shopping',
        arguments: { from: '2026-11-16', to: '2026-11-22' },
      }),
    );
    expect(
      preview.map((n: { name: string; status: string; amount: string }) => [
        n.name,
        n.status,
        n.amount,
      ]),
    ).toEqual([
      ['Onion', 'need', '2'],
      ['Cumin', 'probably_have', '2 tsp'],
      ['Coconut milk', 'need', '800 ml'],
    ]);

    // The user says they're out of cumin too.
    const added = data(
      await client.callTool({
        name: 'add_needed_to_shopping_list',
        arguments: {
          from: '2026-11-16',
          to: '2026-11-22',
          include: preview.map((n: { key: string }) => n.key),
        },
      }),
    );
    expect(added.map((a: { name: string }) => a.name)).toEqual([
      'Onion',
      'Cumin',
      'Coconut milk',
    ]);

    const done = data(
      await client.callTool({
        name: 'update_meal_plan_entry',
        arguments: { id: planned.id, cooked: true },
      }),
    );
    expect(done.cooked).toBe(true);
    expect(
      data(
        await client.callTool({
          name: 'get_restock_suggestions',
          arguments: {},
        }),
      ),
    ).toEqual([]);
  });
});
