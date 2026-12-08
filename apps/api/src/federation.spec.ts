import { afterEach, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { schema } from '@opencook/db';
import { DbKvStore, DbMessageQueue } from './federation/store.js';
import { hashtagName } from './federation/notes.js';
import { type App, get, json, send, setup, signUp } from './test-utils.js';

const alice = {
  '@context': [
    'https://www.w3.org/ns/activitystreams',
    'https://w3id.org/security/v1',
  ],
  id: 'https://remote.example/users/alice',
  type: 'Person',
  preferredUsername: 'alice',
  name: 'Alice',
  url: 'https://remote.example/@alice',
  inbox: 'https://remote.example/users/alice/inbox',
  endpoints: { sharedInbox: 'https://remote.example/inbox' },
};

type Sent = { url: string; body: Record<string, any> };

/** Catches what openCook delivers to other servers. */
function catchDeliveries() {
  const sent: Sent[] = [];
  const real = globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const req = new Request(input as string | URL | Request, init);
    if (new URL(req.url).hostname !== 'remote.example') return real(req);
    if (req.method === 'GET' && req.url === alice.id) {
      return Response.json(alice, {
        headers: { 'content-type': 'application/activity+json' },
      });
    }
    if (req.method === 'POST') {
      sent.push({
        url: req.url,
        body: (await req.json()) as Record<string, any>,
      });
      return new Response(null, { status: 202 });
    }
    return new Response('Not found', { status: 404 });
  });
  return sent;
}

afterEach(() => vi.restoreAllMocks());

async function federatedCook(username = 'ada') {
  const { app, db } = setup(
    {},
    {
      federation: {
        skipSignatureVerification: true,
        allowPrivateAddress: true,
      },
    },
  );
  const { cookie } = await signUp(app, 'ada@example.com', { name: 'Ada Cook' });
  const res = await send(app, cookie, 'PUT', '/api/fediverse', {
    enabled: true,
    username,
  });
  expect(res.status).toBe(200);
  const me = await json(await get(app, '/api/me', cookie));
  return { app, db, cookie, userId: me.id as string };
}

const activityJson = { accept: 'application/activity+json' };

async function follow(app: App, userId: string) {
  return app.request(`/ap/users/${userId}/inbox`, {
    method: 'POST',
    headers: { 'content-type': 'application/activity+json' },
    body: JSON.stringify({
      '@context': 'https://www.w3.org/ns/activitystreams',
      id: 'https://remote.example/follows/1',
      type: 'Follow',
      actor: alice.id,
      object: `http://localhost:3000/ap/users/${userId}`,
    }),
  });
}

describe('federation', () => {
  it('is off until someone turns it on', async () => {
    const { app } = setup();
    const { cookie } = await signUp(app, 'ada@example.com', { name: 'Ada' });
    const settings = await json(await get(app, '/api/fediverse', cookie));
    expect(settings).toMatchObject({
      enabled: false,
      username: null,
      suggestedUsername: 'ada',
    });
    const finger = await app.request(
      '/.well-known/webfinger?resource=acct:ada@localhost:3000',
    );
    expect(finger.status).toBe(404);
  });

  it('finds the cook by handle and serves their actor', async () => {
    const { app, cookie, userId } = await federatedCook();
    const settings = await json(await get(app, '/api/fediverse', cookie));
    expect(settings).toMatchObject({
      enabled: true,
      username: 'ada',
      handle: '@ada@localhost:3000',
    });

    const finger = await app.request(
      '/.well-known/webfinger?resource=acct:ada@localhost:3000',
    );
    expect(finger.status).toBe(200);
    const links = (await finger.json()) as {
      links: { rel: string; href?: string }[];
    };
    expect(links.links).toContainEqual(
      expect.objectContaining({
        rel: 'self',
        href: `http://localhost:3000/ap/users/${userId}`,
      }),
    );

    const actor = await app.request(`/ap/users/${userId}`, {
      headers: activityJson,
    });
    expect(actor.status).toBe(200);
    const person = (await actor.json()) as Record<string, any>;
    expect(person).toMatchObject({
      type: 'Person',
      preferredUsername: 'ada',
      name: 'Ada Cook',
      inbox: `http://localhost:3000/ap/users/${userId}/inbox`,
      url: 'http://localhost:3000/@ada',
    });
    expect(person.publicKey.publicKeyPem).toContain('BEGIN PUBLIC KEY');

    // A browser goes to the profile page instead.
    const page = await app.request(`/ap/users/${userId}`, {
      headers: { accept: 'text/html' },
    });
    expect(page.status).toBe(302);
    expect(page.headers.get('location')).toBe('/@ada');
    const profile = await app.request('/@ada');
    expect(profile.status).toBe(200);
    expect(await profile.text()).toContain('@ada@localhost:3000');

    const nodeinfo = await app.request('/nodeinfo/2.1');
    expect(((await nodeinfo.json()) as any).software.name).toBe('opencook');
  });

  it('accepts a follow from another server and posts public recipes to it', async () => {
    const { app, db, cookie, userId } = await federatedCook();
    const sent = catchDeliveries();

    expect((await follow(app, userId)).status).toBeLessThan(300);
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({
      url: alice.inbox,
      body: { type: 'Accept', object: { type: 'Follow' } },
    });
    const settings = await json(await get(app, '/api/fediverse', cookie));
    expect(settings.followers).toBe(1);
    const followers = (await json(
      await get(app, '/api/cooks/me/followers', cookie),
    )) as unknown as Record<string, any>[];
    expect(followers).toEqual([
      expect.objectContaining({
        id: alice.id,
        name: 'Alice',
        remote: expect.objectContaining({ url: alice.url }),
      }),
    ]);

    // A private recipe stays put; making it public posts it.
    const recipe = await json(
      await send(app, cookie, 'POST', '/api/recipes', {
        title: 'Weeknight dal',
        visibility: 'private',
        description: 'Quick & cosy.',
        tags: ['vegan', 'one-pot'],
        ingredients: ['200 g red lentils'],
      }),
    );
    await send(app, cookie, 'PUT', `/api/recipes/${recipe.id}/visibility`, {
      visibility: 'public',
    });
    await vi.waitFor(() => expect(sent).toHaveLength(2));
    const create = sent[1];
    expect(create.url).toBe('https://remote.example/inbox');
    expect(create.body).toMatchObject({
      type: 'Create',
      object: {
        type: 'Note',
        id: `http://localhost:3000/ap/recipes/${recipe.id}`,
        url: `http://localhost:3000/recipes/${recipe.id}`,
      },
    });
    expect(create.body.object.content).toContain('Weeknight dal');
    expect(create.body.object.content).toContain('Quick &amp; cosy.');
    expect(JSON.stringify(create.body.object.tag)).toContain('#onePot');

    // The post can be fetched by its id.
    const note = await app.request(`/ap/recipes/${recipe.id}`, {
      headers: activityJson,
    });
    expect(note.status).toBe(200);

    // Made private again: the post is deleted.
    await send(app, cookie, 'PUT', `/api/recipes/${recipe.id}/visibility`, {
      visibility: 'private',
    });
    await vi.waitFor(() => expect(sent).toHaveLength(3));
    expect(sent[2].body).toMatchObject({
      type: 'Delete',
      object: { id: `http://localhost:3000/ap/recipes/${recipe.id}` },
    });
    expect(
      (await app.request(`/ap/recipes/${recipe.id}`, { headers: activityJson }))
        .status,
    ).toBe(404);

    // Unfollowing removes them.
    await app.request(`/ap/users/${userId}/inbox`, {
      method: 'POST',
      headers: { 'content-type': 'application/activity+json' },
      body: JSON.stringify({
        '@context': 'https://www.w3.org/ns/activitystreams',
        id: 'https://remote.example/undo/1',
        type: 'Undo',
        actor: alice.id,
        object: {
          id: 'https://remote.example/follows/1',
          type: 'Follow',
          actor: alice.id,
          object: `http://localhost:3000/ap/users/${userId}`,
        },
      }),
    });
    const remaining = db
      .select()
      .from(schema.follow)
      .where(eq(schema.follow.followeeId, userId))
      .all();
    expect(remaining).toHaveLength(0);
  });

  it('keeps followers private and lets the cook switch it all off', async () => {
    const { app, db, cookie, userId } = await federatedCook();
    catchDeliveries();
    await follow(app, userId);
    const list = await app.request(`/ap/users/${userId}/followers`, {
      headers: activityJson,
    });
    expect(list.status).toBe(401);

    // Can't change name while people elsewhere follow the old one.
    const rename = await send(app, cookie, 'PUT', '/api/fediverse', {
      enabled: true,
      username: 'ada2',
    });
    expect(rename.status).toBe(409);

    const off = await json(
      await send(app, cookie, 'PUT', '/api/fediverse', { enabled: false }),
    );
    expect(off).toMatchObject({ enabled: false, followers: 0 });
    expect(db.select().from(schema.follow).all()).toHaveLength(0);
    const actor = await app.request(`/ap/users/${userId}`, {
      headers: activityJson,
    });
    expect(actor.status).toBe(404);
    expect((await app.request('/@ada')).status).toBe(404);
  });

  it('refuses a username someone else has', async () => {
    const { app } = await federatedCook('ada');
    const other = await signUp(app, 'bo@example.com', { name: 'Bo' });
    const res = await send(app, other.cookie, 'PUT', '/api/fediverse', {
      enabled: true,
      username: 'ada',
    });
    expect(res.status).toBe(409);
    const bad = await send(app, other.cookie, 'PUT', '/api/fediverse', {
      enabled: true,
      username: 'Not OK!',
    });
    expect(bad.status).toBe(400);
  });
});

describe('federation storage', () => {
  it('keeps values with expiry and lists by prefix', async () => {
    const { db } = setup();
    let now = 1_000;
    const kv = new DbKvStore(db, () => now);
    await kv.set(['a', 'b'], { x: 1 });
    await kv.set(['a', 'c'], 2, {
      ttl: { total: () => 500 } as never,
    });
    await kv.set(['z'], 3);
    expect(await kv.get(['a', 'b'])).toEqual({ x: 1 });
    const listed: unknown[] = [];
    for await (const e of kv.list(['a'])) listed.push(e.key);
    expect(listed).toHaveLength(2);
    now = 2_000;
    expect(await kv.get(['a', 'c'])).toBeUndefined();
    expect(await kv.cas(['z'], 3, 4)).toBe(true);
    expect(await kv.cas(['z'], 3, 5)).toBe(false);
    expect(await kv.get(['z'])).toBe(4);
    await kv.delete(['z']);
    expect(await kv.get(['z'])).toBeUndefined();
  });

  it('queues work, in order, until it is due, and survives a restart', async () => {
    const { db } = setup();
    let now = 0;
    const queue = new DbMessageQueue(db, { now: () => now, pollMs: 5 });
    await queue.enqueue({ n: 1 });
    await queue.enqueue({ n: 2 }, { delay: { total: () => 1000 } as never });
    await queue.enqueue({ n: 3 });
    // A new queue on the same database sees the same work.
    const again = new DbMessageQueue(db, { now: () => now });
    expect(again.claim()).toEqual({ n: 1 });
    expect(again.claim()).toEqual({ n: 3 });
    expect(again.claim()).toBeUndefined();
    now = 1000;
    const seen: unknown[] = [];
    const stop = new AbortController();
    const listening = queue.listen(
      (m) => {
        seen.push(m);
        stop.abort();
      },
      { signal: stop.signal },
    );
    await listening;
    expect(seen).toEqual([{ n: 2 }]);
  });
});

describe('hashtagName', () => {
  it('makes tags into hashtags', () => {
    expect(hashtagName('vegan')).toBe('vegan');
    expect(hashtagName('one-pot')).toBe('onePot');
    expect(hashtagName('  ')).toBeNull();
  });
});
