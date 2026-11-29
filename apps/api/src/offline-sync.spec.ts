import { schema } from '@opencook/db';
import { IDEMPOTENCY_TTL_MS } from './services/idempotency.js';
import { type App, get, origin, send, setup, signUp } from './test-utils.js';

type Line = { id: string; name: string; quantity: number | null };
type List = { items: Line[]; recentlyBought: Line[] };

/** What the app's offline queue sends: an add with its own key. */
function addOnce(
  app: App,
  cookie: string,
  key: string,
  items: unknown[],
  list = 'ongoing',
) {
  return app.request(`/api/lists/${list}/items`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'idempotency-key': key,
      cookie,
      origin,
    },
    body: JSON.stringify({ items }),
  });
}

async function list(app: App, cookie: string) {
  return (await (await get(app, '/api/lists/ongoing', cookie)).json()) as List;
}

describe('replaying changes made offline', () => {
  it('adds once however many times the same request is sent', async () => {
    const { app } = setup();
    const { cookie } = await signUp(app, 'cook@example.com');

    const first = await addOnce(app, cookie, 'key-0001', ['2 x milk']);
    expect(first.status).toBe(201);
    expect(first.headers.get('idempotent-replayed')).toBeNull();
    const body = await first.json();

    // The reply was lost; the queue sends it again, twice for luck.
    for (let i = 0; i < 2; i++) {
      const again = await addOnce(app, cookie, 'key-0001', ['2 x milk']);
      expect(again.status).toBe(201);
      expect(again.headers.get('idempotent-replayed')).toBe('true');
      expect(await again.json()).toEqual(body);
    }
    const { items } = await list(app, cookie);
    expect(items).toEqual([
      expect.objectContaining({ name: 'Milk', quantity: 2 }),
    ]);

    // A new key is a new request: that one adds up as usual.
    await addOnce(app, cookie, 'key-0002', ['2 x milk']);
    expect((await list(app, cookie)).items[0].quantity).toBe(4);
  });

  it('does not add twice to a line that was already on the list', async () => {
    const { app } = setup();
    const { cookie } = await signUp(app, 'cook@example.com');
    await addOnce(app, cookie, 'key-0001', ['500 g flour']);
    await addOnce(app, cookie, 'key-0002', ['1 kg flour']);
    await addOnce(app, cookie, 'key-0002', ['1 kg flour']);
    expect((await list(app, cookie)).items).toEqual([
      expect.objectContaining({ name: 'Flour', quantity: 1.5 }),
    ]);
  });

  it('keeps each person’s keys apart', async () => {
    const { app } = setup();
    const a = await signUp(app, 'a@example.com');
    const b = await signUp(app, 'b@example.com');
    await addOnce(app, a.cookie, 'same-key-1', ['eggs']);
    const res = await addOnce(app, b.cookie, 'same-key-1', ['eggs']);
    expect(res.headers.get('idempotent-replayed')).toBeNull();
    expect((await list(app, b.cookie)).items).toHaveLength(1);
  });

  it('refuses a key reused for another list, and a malformed key', async () => {
    const { app } = setup();
    const { cookie } = await signUp(app, 'cook@example.com');
    const named = (await (
      await send(app, cookie, 'POST', '/api/lists', { name: 'BBQ' })
    ).json()) as { id: string };
    await addOnce(app, cookie, 'key-0001', ['eggs']);
    const reused = await addOnce(app, cookie, 'key-0001', ['eggs'], named.id);
    expect(reused.status).toBe(422);
    expect((await addOnce(app, cookie, 'no', ['eggs'])).status).toBe(400);
    expect((await addOnce(app, cookie, 'bad key!!', ['eggs'])).status).toBe(
      400,
    );
  });

  it('only remembers keys for requests that worked', async () => {
    const { app } = setup();
    const { cookie } = await signUp(app, 'cook@example.com');
    const failed = await addOnce(app, cookie, 'key-0001', [
      { name: 'milk', unit: 'furlongs' },
    ]);
    expect(failed.status).toBe(422);
    // Nothing half-done was kept, and the key is still free.
    expect((await list(app, cookie)).items).toEqual([]);
    const ok = await addOnce(app, cookie, 'key-0001', ['milk']);
    expect(ok.headers.get('idempotent-replayed')).toBeNull();
    expect((await list(app, cookie)).items).toHaveLength(1);
  });

  it('forgets keys after a while', async () => {
    const { app, db } = setup();
    const { cookie } = await signUp(app, 'cook@example.com');
    await addOnce(app, cookie, 'key-0001', ['milk']);
    const old = new Date(Date.now() - IDEMPOTENCY_TTL_MS - 1000);
    db.update(schema.idempotencyKey).set({ createdAt: old }).run();
    await addOnce(app, cookie, 'key-0002', ['eggs']);
    expect(
      db
        .select({ key: schema.idempotencyKey.key })
        .from(schema.idempotencyKey)
        .all(),
    ).toEqual([{ key: 'key-0002' }]);
  });

  it('ticks safely twice, and says 404 for a line someone removed', async () => {
    const { app } = setup();
    const { cookie } = await signUp(app, 'cook@example.com');
    const [{ listItem: milk }, { listItem: eggs }] = (await (
      await addOnce(app, cookie, 'key-0001', ['milk', 'eggs'])
    ).json()) as { listItem: Line }[];

    // Ticking twice (a replay) records one purchase.
    for (let i = 0; i < 2; i++) {
      const res = await send(app, cookie, 'POST', '/api/lists/ongoing/check', {
        ids: [milk.id],
      });
      expect(res.status).toBe(200);
    }
    const bought = (await (
      await get(app, '/api/purchases', cookie)
    ).json()) as unknown[];
    expect(bought).toHaveLength(1);

    // A partner removed the eggs: every change to them is a 404, which the
    // app takes as "nothing to do".
    await send(app, cookie, 'DELETE', `/api/lists/ongoing/items/${eggs.id}`);
    const changes = [
      send(app, cookie, 'POST', '/api/lists/ongoing/check', { ids: [eggs.id] }),
      send(app, cookie, 'PATCH', `/api/lists/ongoing/items/${eggs.id}`, {
        quantity: 6,
      }),
      send(app, cookie, 'DELETE', `/api/lists/ongoing/items/${eggs.id}`),
    ];
    for (const res of await Promise.all(changes)) expect(res.status).toBe(404);
  });
});
