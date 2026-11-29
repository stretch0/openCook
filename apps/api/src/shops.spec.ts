import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { eq } from 'drizzle-orm';
import { schema } from '@opencook/db';
import { AISLE_ORDER } from '@opencook/domain';
import { type App, get, json, send, setup, signUp } from './test-utils.js';

type Line = { id: string; name: string; category: string; itemId: string };
type Section = { key: string; name: string; custom: boolean };
type List = {
  id: string;
  aisleOrder: string[];
  sections: Section[];
  shop: { id: string; name: string } | null;
  shops: { id: string; name: string }[];
  items: Line[];
};
type Shop = { id: string; name: string; order: string[] };

async function list(app: App, cookie: string) {
  const res = await get(app, '/api/lists/ongoing', cookie);
  expect(res.status).toBe(200);
  return (await res.json()) as List;
}

async function add(app: App, cookie: string, items: string[]) {
  const res = await send(app, cookie, 'POST', '/api/lists/ongoing/items', {
    items,
  });
  expect(res.status).toBe(201);
  return ((await res.json()) as { listItem: Line }[]).map((a) => a.listItem);
}

async function addSection(app: App, cookie: string, name: string) {
  const res = await send(app, cookie, 'POST', '/api/sections', { name });
  expect(res.status).toBe(201);
  return (await res.json()) as Section;
}

async function addShop(app: App, cookie: string, name: string) {
  const res = await send(app, cookie, 'POST', '/api/shops', { name });
  expect(res.status).toBe(201);
  return (await res.json()) as Shop;
}

const moveTo = (app: App, cookie: string, line: Line, category: string) =>
  send(app, cookie, 'PATCH', `/api/lists/ongoing/items/${line.id}`, {
    category,
  });

async function joinedCouple(app: App) {
  const andrew = await signUp(app, 'andrew@example.com');
  const sam = await signUp(app, 'sam@example.com');
  const invite = (await (
    await send(app, andrew.cookie, 'POST', '/api/household/invites')
  ).json()) as { code: string };
  await send(app, sam.cookie, 'POST', '/api/household/join', {
    code: invite.code,
  });
  return { andrew, sam };
}

describe('your own sections', () => {
  it('adds, renames and removes them, and remembers moves into them', async () => {
    const { app } = setup();
    const { cookie } = await signUp(app, 'cook@example.com');
    const deli = await addSection(app, cookie, '  Deli   counter ');
    expect(deli).toMatchObject({ name: 'Deli counter', custom: true });

    // A new section goes just before Other.
    const before = await list(app, cookie);
    expect(before.aisleOrder.slice(-2)).toEqual([deli.key, 'other']);
    expect(before.sections.at(-2)).toEqual(deli);

    const [tahini, starter] = await add(app, cookie, [
      'tahini',
      'kombucha starter',
    ]);
    expect(tahini.category).toBe('pantry');
    expect(starter.category).toBe('other');
    for (const line of [tahini, starter]) {
      const moved = await moveTo(app, cookie, line, deli.key);
      expect(await json(moved)).toMatchObject({ category: deli.key });
    }

    // Remembered next time, for shared and household items alike.
    await send(app, cookie, 'POST', '/api/lists/ongoing/check', {
      ids: [tahini.id, starter.id],
    });
    const again = await add(app, cookie, ['tahini', 'kombucha starter']);
    expect(again.map((l) => l.category)).toEqual([deli.key, deli.key]);

    const renamed = await send(
      app,
      cookie,
      'PATCH',
      `/api/sections/${deli.key}`,
      {
        name: 'Deli',
      },
    );
    expect(await json(renamed)).toMatchObject({ key: deli.key, name: 'Deli' });
    expect((await list(app, cookie)).sections.at(-2)?.name).toBe('Deli');

    // Removing it puts things back in their usual section.
    const removed = await send(
      app,
      cookie,
      'DELETE',
      `/api/sections/${deli.key}`,
    );
    expect(removed.status).toBe(204);
    const after = await list(app, cookie);
    expect(after.items.map((l) => l.category)).toEqual(['pantry', 'other']);
    expect(after.sections.some((s) => s.custom)).toBe(false);
    expect(after.aisleOrder).toEqual(AISLE_ORDER);
  });

  it('refuses names in use and sections it does not know', async () => {
    const { app } = setup();
    const { cookie } = await signUp(app, 'cook@example.com');
    await addSection(app, cookie, 'Deli counter');
    for (const name of ['deli counter', 'Fruit and veg']) {
      const res = await send(app, cookie, 'POST', '/api/sections', { name });
      expect(res.status).toBe(422);
    }
    const [milk] = await add(app, cookie, ['milk']);
    const res = await moveTo(app, cookie, milk, 'nowhere');
    expect(res.status).toBe(422);
    expect((await list(app, cookie)).items[0].category).toBe('dairy');
  });

  it('keeps them to the household', async () => {
    const { app } = setup();
    const { cookie } = await signUp(app, 'cook@example.com');
    const other = await signUp(app, 'other@example.com');
    const deli = await addSection(app, cookie, 'Deli counter');
    const [milk] = await add(app, other.cookie, ['milk']);
    expect((await moveTo(app, other.cookie, milk, deli.key)).status).toBe(422);
    const rename = await send(
      app,
      other.cookie,
      'PATCH',
      `/api/sections/${deli.key}`,
      {
        name: 'Mine now',
      },
    );
    expect(rename.status).toBe(404);
    expect(
      (await send(app, other.cookie, 'DELETE', `/api/sections/${deli.key}`))
        .status,
    ).toBe(404);
    expect((await list(app, other.cookie)).sections.some((s) => s.custom)).toBe(
      false,
    );
  });

  it('keeps them in the usual order when it is saved', async () => {
    const { app } = setup();
    const { cookie } = await signUp(app, 'cook@example.com');
    const deli = await addSection(app, cookie, 'Deli counter');
    const saved = await json(
      await send(app, cookie, 'PUT', '/api/household/aisles', {
        order: [deli.key, 'bakery'],
      }),
    );
    expect((saved.order as string[]).slice(0, 2)).toEqual([deli.key, 'bakery']);
    expect((await list(app, cookie)).aisleOrder[0]).toBe(deli.key);
  });
});

describe('shops', () => {
  it('behaves as before with no shops', async () => {
    const { app } = setup();
    const { cookie } = await signUp(app, 'cook@example.com');
    const l = await list(app, cookie);
    expect(l).toMatchObject({ shop: null, shops: [] });
    expect(l.aisleOrder).toEqual(AISLE_ORDER);
    expect(l.sections.map((s) => s.key)).toEqual(AISLE_ORDER);
    expect(await json(await get(app, '/api/shops', cookie))).toEqual({
      shops: [],
      currentShopId: null,
    });
  });

  it('starts each shop from the order the household already had', async () => {
    const { app, db } = setup();
    const { cookie } = await signUp(app, 'cook@example.com');
    await list(app, cookie);
    // An order saved before shops existed, as an upgraded instance has it.
    const [h] = db.select().from(schema.household).all();
    db.update(schema.household)
      .set({ aisleOrder: ['frozen', 'bakery'] })
      .where(eq(schema.household.id, h.id))
      .run();
    expect((await list(app, cookie)).aisleOrder.slice(0, 2)).toEqual([
      'frozen',
      'bakery',
    ]);

    const tesco = await addShop(app, cookie, 'Big Tesco');
    expect(tesco.order.slice(0, 2)).toEqual(['frozen', 'bakery']);
    expect(tesco.order).toHaveLength(AISLE_ORDER.length);
    // Adding a shop picks it.
    const l = await list(app, cookie);
    expect(l.shop).toEqual({ id: tesco.id, name: 'Big Tesco' });
    expect(l.shops).toEqual([{ id: tesco.id, name: 'Big Tesco' }]);
  });

  it('keeps an order per shop, and each person picks their own', async () => {
    const { app } = setup();
    const { andrew, sam } = await joinedCouple(app);
    const tesco = await addShop(app, andrew.cookie, 'Big Tesco');
    const corner = await addShop(app, andrew.cookie, 'Corner shop');
    const reordered = await json(
      await send(app, andrew.cookie, 'PATCH', `/api/shops/${corner.id}`, {
        order: ['drinks', 'bakery', 'nonsense'],
      }),
    );
    expect((reordered.order as string[]).slice(0, 2)).toEqual([
      'drinks',
      'bakery',
    ]);
    expect(reordered.order as string[]).not.toContain('nonsense');

    // Andrew is at the corner shop (the last one he added).
    expect((await list(app, andrew.cookie)).aisleOrder[0]).toBe('drinks');
    // Sam hasn't picked a shop, so has the usual order.
    const forSam = await list(app, sam.cookie);
    expect(forSam.shop).toBeNull();
    expect(forSam.shops.map((s) => s.name)).toEqual([
      'Big Tesco',
      'Corner shop',
    ]);
    expect(forSam.aisleOrder).toEqual(AISLE_ORDER);

    const picked = await json(
      await send(app, sam.cookie, 'PUT', '/api/shops/current', {
        shopId: tesco.id,
      }),
    );
    expect(picked.currentShopId).toBe(tesco.id);
    expect((await list(app, sam.cookie)).shop?.name).toBe('Big Tesco');
    expect((await list(app, andrew.cookie)).shop?.name).toBe('Corner shop');

    // Renaming, and names must differ.
    const renamed = await send(
      app,
      sam.cookie,
      'PATCH',
      `/api/shops/${tesco.id}`,
      {
        name: 'Tesco Extra',
      },
    );
    expect(await json(renamed)).toMatchObject({ name: 'Tesco Extra' });
    const clash = await send(
      app,
      sam.cookie,
      'PATCH',
      `/api/shops/${tesco.id}`,
      {
        name: 'corner shop',
      },
    );
    expect(clash.status).toBe(422);

    // Removing a shop sends whoever was there back to the usual order.
    await send(app, andrew.cookie, 'DELETE', `/api/shops/${tesco.id}`);
    const after = await list(app, sam.cookie);
    expect(after.shop).toBeNull();
    expect(after.shops.map((s) => s.name)).toEqual(['Corner shop']);

    // Back to the usual order on purpose.
    await send(app, andrew.cookie, 'PUT', '/api/shops/current', {
      shopId: null,
    });
    expect((await list(app, andrew.cookie)).shop).toBeNull();
  });

  it('sorts your own sections into each shop', async () => {
    const { app } = setup();
    const { cookie } = await signUp(app, 'cook@example.com');
    const tesco = await addShop(app, cookie, 'Big Tesco');
    const deli = await addSection(app, cookie, 'Deli counter');
    const shops = (await json(await get(app, '/api/shops', cookie))) as {
      shops: Shop[];
    };
    expect(shops.shops[0].order.slice(-2)).toEqual([deli.key, 'other']);
    await send(app, cookie, 'PATCH', `/api/shops/${tesco.id}`, {
      order: [deli.key],
    });
    expect((await list(app, cookie)).sections[0]).toMatchObject({
      key: deli.key,
      name: 'Deli counter',
    });
  });

  it('keeps shops to the household', async () => {
    const { app } = setup();
    const { cookie } = await signUp(app, 'cook@example.com');
    const other = await signUp(app, 'other@example.com');
    const tesco = await addShop(app, cookie, 'Big Tesco');
    for (const res of [
      await send(app, other.cookie, 'PUT', '/api/shops/current', {
        shopId: tesco.id,
      }),
      await send(app, other.cookie, 'PATCH', `/api/shops/${tesco.id}`, {
        name: 'Mine',
      }),
      await send(app, other.cookie, 'DELETE', `/api/shops/${tesco.id}`),
    ])
      expect(res.status).toBe(404);
    expect((await list(app, other.cookie)).shops).toEqual([]);
  });

  it('tells open lists when sections or shops change', async () => {
    const { app } = setup();
    const { cookie } = await signUp(app, 'cook@example.com');
    const res = await get(app, '/api/lists/ongoing/events', cookie);
    const reader = (res.body as ReadableStream<Uint8Array>).getReader();
    const decoder = new TextDecoder();
    const readUntil = async (marker: string) => {
      let text = '';
      while (!text.includes(marker)) {
        const { value, done } = await reader.read();
        if (done) break;
        text += decoder.decode(value);
      }
      return text;
    };
    expect(await readUntil('event: ready')).toContain('event: ready');
    await addSection(app, cookie, 'Deli counter');
    expect(await readUntil('event: changed')).toContain('event: changed');
    await addShop(app, cookie, 'Big Tesco');
    expect(await readUntil('event: changed')).toContain('event: changed');
    await reader.cancel();
  });
});

describe('sections over MCP', () => {
  it('names your own sections and the shop you are at', async () => {
    const { app } = setup();
    const { cookie } = await signUp(app, 'cook@example.com');
    const deli = await addSection(app, cookie, 'Deli counter');
    await addShop(app, cookie, 'Big Tesco');
    const [tahini] = await add(app, cookie, ['tahini']);

    const token = (
      (await json(
        await send(app, cookie, 'POST', '/api/tokens', {
          name: 'Claude',
          scopes: ['lists:read', 'lists:write'],
        }),
      )) as { token: string }
    ).token;
    const client = new Client({ name: 'test', version: '1.0.0' });
    await client.connect(
      new StreamableHTTPClientTransport(new URL('http://localhost:3000/mcp'), {
        fetch: ((url: string | URL, init?: RequestInit) =>
          app.request(String(url), init)) as typeof fetch,
        requestInit: { headers: { authorization: `Bearer ${token}` } },
      }),
    );
    const data = (r: unknown) =>
      JSON.parse((r as { content: { text: string }[] }).content[0].text);

    const moved = data(
      await client.callTool({
        name: 'update_shopping_item',
        arguments: { id: tahini.id, aisle: deli.key },
      }),
    );
    expect(moved).toMatchObject({ name: 'Tahini', aisle: 'Deli counter' });

    const l = data(
      await client.callTool({ name: 'get_shopping_list', arguments: {} }),
    );
    expect(l.shop).toBe('Big Tesco');
    expect(l.to_buy[0]).toMatchObject({ aisle: 'Deli counter' });
    expect(l.sections).toContainEqual({ key: deli.key, name: 'Deli counter' });
  });
});
