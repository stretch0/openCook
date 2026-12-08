import { existsSync } from 'node:fs';
import { and, eq } from 'drizzle-orm';
import sharp from 'sharp';
import { type Db, schema } from '@opencook/db';
import { createApp } from './app.js';
import { GUESTS_PER_HOUR, createAuth } from './auth.js';
import { loadConfig } from './config.js';
import {
  EMPTY_GUEST_TTL_MS,
  GUEST_EMAIL_DOMAIN,
  IDLE_GUEST_TTL_MS,
  cleanUpGuests,
} from './services/guests.js';
import { householdOf } from './services/households.js';
import { imagePath } from './services/images.js';
import {
  type App,
  get,
  json,
  origin,
  send,
  setup,
  signUp,
} from './test-utils.js';

const PASSWORD = 'correct horse battery';

/** Signs in as a new guest, as the web app does on someone's first save. */
async function guest(app: App, headers: Record<string, string> = {}) {
  const res = await app.request('/api/auth/sign-in/anonymous', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin, ...headers },
    body: '{}',
  });
  const cookie = res.headers.get('set-cookie')?.split(';')[0] ?? '';
  return { res, cookie };
}

/** The guest signs in to an existing account, with the guest's cookie. */
async function signInAs(app: App, guestCookie: string, email: string) {
  const res = await app.request('/api/auth/sign-in/email', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin,
      cookie: guestCookie,
    },
    body: JSON.stringify({ email, password: PASSWORD }),
  });
  expect(res.status).toBe(200);
  return res.headers.get('set-cookie')?.split(';')[0] ?? '';
}

async function idOf(app: App, cookie: string) {
  return (await json(await get(app, '/api/me', cookie))).id as string;
}

async function ok(res: Response | Promise<Response>) {
  const r = await res;
  expect(r.status, await r.clone().text()).toBeLessThan(300);
  return r.status === 204 ? null : ((await r.json()) as Record<string, any>);
}

/** An instance with its admin, an account "Ada" and a fresh guest. */
async function world(env: Record<string, string> = {}) {
  const { app, db, config } = setup(env);
  await signUp(app, 'admin@example.com');
  const ada = await signUp(app, 'ada@example.com');
  const g = await guest(app);
  expect(g.res.status).toBe(200);
  return {
    app,
    db,
    config,
    ada: { cookie: ada.cookie, id: await idOf(app, ada.cookie) },
    guest: { cookie: g.cookie, id: await idOf(app, g.cookie) },
  };
}

const userExists = (db: Db, id: string) =>
  !!db.select().from(schema.user).where(eq(schema.user.id, id)).get();

describe('guests', () => {
  it('are real users with a household, a placeholder email and no admin role', async () => {
    const { app, db, guest: g } = await world();
    const me = await json(await get(app, '/api/me', g.cookie));
    expect(me).toMatchObject({
      name: 'Guest',
      role: 'member',
      isAnonymous: true,
    });
    expect(String(me.email)).toMatch(new RegExp(`@${GUEST_EMAIL_DOMAIN}$`));
    expect(householdOf(db, g.id)).toBeTruthy();
    // Guests don't count as accounts.
    const instance = await json(await get(app, '/api/instance'));
    expect(instance).toMatchObject({ needsSetup: false, guestAccess: true });
  });

  it('stay signed in for 90 days, as long as an idle guest is kept', async () => {
    const { db, guest: g } = await world();
    const session = db
      .select()
      .from(schema.session)
      .where(eq(schema.session.userId, g.id))
      .get()!;
    const days = (session.expiresAt.getTime() - Date.now()) / 86_400_000;
    expect(Math.round(days)).toBe(IDLE_GUEST_TTL_MS / 86_400_000);
  });

  it("can't be made before the admin's account exists", async () => {
    const { app } = setup();
    expect((await guest(app)).res.status).toBe(403);
    expect(await json(await get(app, '/api/instance'))).toMatchObject({
      needsSetup: true,
      guestAccess: false,
    });
  });

  it('are off when INVITE_ONLY is on, or GUEST_ACCESS is false', async () => {
    for (const env of [
      { INVITE_ONLY: 'true' },
      { GUEST_ACCESS: 'false' },
    ] as Record<string, string>[]) {
      const { app } = setup(env);
      await signUp(app, 'admin@example.com');
      expect((await guest(app)).res.status).toBe(403);
      expect(await json(await get(app, '/api/instance'))).toMatchObject({
        guestAccess: false,
      });
    }
    // On again when asked for, invite-only or not.
    const { app } = setup({ INVITE_ONLY: 'true', GUEST_ACCESS: 'true' });
    await signUp(app, 'admin@example.com');
    expect((await guest(app)).res.status).toBe(200);
  });

  it('are never on in demo mode', () => {
    expect(
      loadConfig({ DEMO_MODE: 'true', GUEST_ACCESS: 'true' }).guestAccess,
    ).toBe(false);
    expect(loadConfig({}).guestAccess).toBe(true);
    expect(loadConfig({ INVITE_ONLY: 'true' }).guestAccess).toBe(false);
  });

  it('are limited per address', async () => {
    const config = loadConfig({
      DATABASE_URL: ':memory:',
      MIGRATIONS_DIR: 'libs/db-migrations/migrations',
      LOG_REQUESTS: 'false',
      TRUST_PROXY: 'true',
    });
    const { db } = setup();
    const app = createApp({
      db,
      auth: createAuth(db, config, { forceRateLimit: true }),
      config,
      federation: { queue: false },
    });
    await signUp(app, 'admin@example.com');
    const from = (ip: string) => guest(app, { 'x-forwarded-for': ip });
    for (let i = 0; i < GUESTS_PER_HOUR; i++) {
      expect((await from('203.0.113.7')).res.status).toBe(200);
    }
    expect((await from('203.0.113.7')).res.status).toBe(429);
    // Someone else is fine.
    expect((await from('203.0.113.8')).res.status).toBe(200);
  });
});

describe('what needs an account', () => {
  it('answers guests with 403 and a reason to sign up', async () => {
    const { app, guest: g } = await world();
    const recipe = await ok(
      send(app, g.cookie, 'POST', '/api/recipes', {
        title: 'Soup',
        ingredients: ['1 onion'],
      }),
    );
    const refused: [string, string, unknown?][] = [
      ['GET', '/api/tokens'],
      ['POST', '/api/tokens', { name: 'x', scopes: ['recipes:read'] }],
      ['GET', '/api/oauth/grants'],
      ['GET', '/api/oauth/request?client_id=x'],
      ['PUT', '/api/fediverse', { enabled: true }],
      ['POST', '/api/household/invites'],
      [
        'PUT',
        `/api/recipes/${recipe?.id}/visibility`,
        { visibility: 'public' },
      ],
      [
        'PUT',
        `/api/recipes/${recipe?.id}/visibility`,
        { visibility: 'unlisted' },
      ],
      [
        'POST',
        '/api/recipes',
        { title: 'Shared', ingredients: [], visibility: 'public' },
      ],
      ['PATCH', '/api/me', { bio: 'I cook' }],
    ];
    for (const [method, path, body] of refused) {
      const res = await send(app, g.cookie, method, path, body);
      expect(res.status, `${method} ${path}`).toBe(403);
      expect((await json(res)).error).toMatch(/^Sign up to /);
    }
    // Private things are fine.
    await ok(send(app, g.cookie, 'PATCH', '/api/me', { units: 'imperial' }));
  });

  it("hides a guest's profile from others", async () => {
    const { app, ada, guest: g } = await world();
    expect((await get(app, `/api/cooks/${g.id}`, ada.cookie)).status).toBe(404);
    expect((await get(app, `/api/cooks/${g.id}`, g.cookie)).status).toBe(200);
  });
});

describe('signing up as a guest', () => {
  it('keeps the same user, and everything with it', async () => {
    const { app, db, guest: g } = await world();
    const recipe = await ok(
      send(app, g.cookie, 'POST', '/api/recipes', {
        title: 'Guest soup',
        ingredients: ['1 onion'],
      }),
    );
    await ok(
      send(app, g.cookie, 'POST', '/api/lists/ongoing/items', {
        items: ['2 x milk'],
      }),
    );
    const me = await ok(
      send(app, g.cookie, 'POST', '/api/me/upgrade', {
        name: 'Gus',
        email: 'Gus@Example.com',
        password: PASSWORD,
      }),
    );
    expect(me).toMatchObject({
      id: g.id,
      name: 'Gus',
      email: 'gus@example.com',
      isAnonymous: false,
    });
    // The same session still works, and so does signing in afresh.
    expect((await json(await get(app, '/api/me', g.cookie))).id).toBe(g.id);
    const fresh = await signInAs(app, '', 'gus@example.com');
    expect(await idOf(app, fresh)).toBe(g.id);
    const recipes = (await ok(get(app, '/api/recipes', fresh))) as unknown as {
      id: string;
    }[];
    expect(recipes.map((r) => r.id)).toEqual([recipe?.id]);
    const list = await ok(get(app, '/api/lists/ongoing', fresh));
    expect(list?.items.map((i: { name: string }) => i.name)).toEqual(['Milk']);
    const household = db
      .select()
      .from(schema.household)
      .where(eq(schema.household.id, householdOf(db, g.id)))
      .get();
    expect(household?.name).toBe('Gus’s kitchen');
    // Now an account, they can do what accounts do.
    await ok(
      send(app, fresh, 'POST', '/api/tokens', {
        name: 'x',
        scopes: ['recipes:read'],
      }),
    );
  });

  it('refuses an email someone already has, and accounts', async () => {
    const { app, ada, guest: g } = await world();
    const taken = await send(app, g.cookie, 'POST', '/api/me/upgrade', {
      name: 'Gus',
      email: 'ada@example.com',
      password: PASSWORD,
    });
    expect(taken.status).toBe(409);
    expect((await json(taken)).error).toMatch(/Sign in to it instead/);
    const again = await send(app, ada.cookie, 'POST', '/api/me/upgrade', {
      name: 'Ada',
      email: 'ada2@example.com',
      password: PASSWORD,
    });
    expect(again.status).toBe(409);
    expect(
      (await send(app, '', 'POST', '/api/me/upgrade', { name: 'x' })).status,
    ).toBe(401);
  });

  it('without a password needs a passkey, then flips the guest to an account', async () => {
    const { app, db, guest: g } = await world();
    const body = { name: 'Pat', email: 'pat@example.com' };
    expect(
      (await send(app, g.cookie, 'POST', '/api/me/upgrade', body)).status,
    ).toBe(422);
    db.insert(schema.passkey)
      .values({
        userId: g.id,
        publicKey: 'key',
        credentialID: 'cred',
        counter: 0,
        deviceType: 'singleDevice',
        backedUp: false,
      })
      .run();
    expect(
      await ok(send(app, g.cookie, 'POST', '/api/me/upgrade', body)),
    ).toMatchObject({ id: g.id, isAnonymous: false });
    expect(
      db
        .select()
        .from(schema.account)
        .where(eq(schema.account.userId, g.id))
        .all(),
    ).toEqual([]);
  });

  it('needs an invite on an invite-only instance', async () => {
    const { app, db } = setup({ INVITE_ONLY: 'true', GUEST_ACCESS: 'true' });
    const admin = await signUp(app, 'admin@example.com');
    const g = await guest(app);
    const body = { name: 'Gus', email: 'gus@example.com', password: PASSWORD };
    expect(
      (await send(app, g.cookie, 'POST', '/api/me/upgrade', body)).status,
    ).toBe(403);
    const invite = await ok(
      send(app, admin.cookie, 'POST', '/api/admin/invites', {}),
    );
    await ok(
      send(app, g.cookie, 'POST', '/api/me/upgrade', {
        ...body,
        inviteCode: invite?.code,
      }),
    );
    const used = db
      .select()
      .from(schema.invite)
      .where(eq(schema.invite.code, invite?.code))
      .get();
    expect(used?.usedBy).toBe(await idOf(app, g.cookie));
  });
});

/**
 * A guest signs in to an account they already had: what they made moves
 * there (services/guests.ts, mergeGuestInto). One area per test.
 */
describe('signing in to an account as a guest', () => {
  async function merged(
    prepare: (w: Awaited<ReturnType<typeof world>>) => Promise<void> | void,
  ) {
    const w = await world();
    await prepare(w);
    const cookie = await signInAs(w.app, w.guest.cookie, 'ada@example.com');
    expect(await idOf(w.app, cookie)).toBe(w.ada.id);
    return { ...w, cookie };
  }

  it('deletes the guest, their sessions and their empty household', async () => {
    let guestHousehold = '';
    const {
      db,
      guest: g,
      ada,
    } = await merged(({ db, guest: g }) => {
      guestHousehold = householdOf(db, g.id);
    });
    expect(userExists(db, g.id)).toBe(false);
    expect(userExists(db, ada.id)).toBe(true);
    expect(
      db
        .select()
        .from(schema.session)
        .where(eq(schema.session.userId, g.id))
        .all(),
    ).toEqual([]);
    expect(
      db
        .select()
        .from(schema.household)
        .where(eq(schema.household.id, guestHousehold))
        .get(),
    ).toBeUndefined();
  });

  it('moves recipes, photos and cooking history', async () => {
    let recipeId = '';
    const { app, db, cookie, ada } = await merged(
      async ({ app, db, guest: g }) => {
        recipeId = (
          await ok(
            send(app, g.cookie, 'POST', '/api/recipes', {
              title: 'Guest dal',
              ingredients: ['200 g red lentils'],
            }),
          )
        )?.id;
        await ok(
          send(app, g.cookie, 'POST', `/api/recipes/${recipeId}/cooked`, {}),
        );
        db.insert(schema.image)
          .values({ ownerId: g.id, hash: 'abc', width: 1, height: 1 })
          .run();
      },
    );
    const recipes = (await ok(get(app, '/api/recipes', cookie))) as unknown as {
      id: string;
      owner: { id: string };
    }[];
    expect(recipes.map((r) => [r.id, r.owner.id])).toEqual([
      [recipeId, ada.id],
    ]);
    expect(
      db
        .select()
        .from(schema.cookLog)
        .all()
        .map((l) => l.userId),
    ).toEqual([ada.id]);
    expect(
      db
        .select()
        .from(schema.image)
        .all()
        .map((i) => i.ownerId),
    ).toEqual([ada.id]);
  });

  it("moves notes, keeping the account's on the same recipe", async () => {
    let shared = '';
    let own = '';
    const { db, ada } = await merged(async ({ app, ada, guest: g }) => {
      shared = (
        await ok(
          send(app, ada.cookie, 'POST', '/api/recipes', {
            title: 'Public pie',
            ingredients: [],
            visibility: 'public',
          }),
        )
      )?.id;
      own = (
        await ok(
          send(app, g.cookie, 'POST', '/api/recipes', {
            title: 'Guest pie',
            ingredients: [],
          }),
        )
      )?.id;
      await ok(
        send(app, ada.cookie, 'PUT', `/api/recipes/${shared}/note`, {
          text: 'Ada’s',
        }),
      );
      await ok(
        send(app, g.cookie, 'PUT', `/api/recipes/${shared}/note`, {
          text: 'Guest’s',
        }),
      );
      await ok(
        send(app, g.cookie, 'PUT', `/api/recipes/${own}/note`, {
          text: 'Mine',
        }),
      );
    });
    const notes = db
      .select()
      .from(schema.recipeNote)
      .all()
      .map((n) => [n.recipeId === shared ? 'shared' : 'own', n.userId, n.text])
      .sort();
    expect(notes).toEqual([
      ['own', ada.id, 'Mine'],
      ['shared', ada.id, 'Ada’s'],
    ]);
  });

  it('moves collections, joining one with the same name', async () => {
    const ids: Record<string, string> = {};
    const { app, cookie } = await merged(async ({ app, ada, guest: g }) => {
      for (const [who, title] of [
        [ada, 'Ada soup'],
        [g, 'Guest soup'],
        [g, 'Guest cake'],
      ] as const) {
        ids[title] = (
          await ok(
            send(app, who.cookie, 'POST', '/api/recipes', {
              title,
              ingredients: [],
            }),
          )
        )?.id;
      }
      await ok(
        send(app, ada.cookie, 'POST', '/api/collections', {
          name: 'Weeknight',
          recipeIds: [ids['Ada soup']],
        }),
      );
      await ok(
        send(app, g.cookie, 'POST', '/api/collections', {
          name: 'weeknight',
          recipeIds: [ids['Guest soup']],
        }),
      );
      await ok(
        send(app, g.cookie, 'POST', '/api/collections', {
          name: 'Baking',
          recipeIds: [ids['Guest cake']],
        }),
      );
    });
    const collections = (await ok(
      get(app, '/api/collections', cookie),
    )) as unknown as {
      id: string;
      name: string;
      count: number;
    }[];
    expect(collections.map((c) => c.name)).toEqual(['Baking', 'Weeknight']);
    const weeknight = await ok(
      get(app, `/api/collections/${collections[1].id}`, cookie),
    );
    expect(weeknight?.recipes.map((r: { id: string }) => r.id)).toEqual([
      ids['Ada soup'],
      ids['Guest soup'],
    ]);
  });

  it('moves follows, dropping repeats and following yourself', async () => {
    let ben = '';
    let cy = '';
    const { db, ada } = await merged(async ({ app, ada, guest: g }) => {
      const b = await signUp(app, 'ben@example.com');
      const c = await signUp(app, 'cy@example.com');
      ben = await idOf(app, b.cookie);
      cy = await idOf(app, c.cookie);
      await ok(send(app, ada.cookie, 'PUT', `/api/cooks/${ben}/follow`));
      await ok(send(app, g.cookie, 'PUT', `/api/cooks/${ben}/follow`));
      await ok(send(app, g.cookie, 'PUT', `/api/cooks/${cy}/follow`));
      await ok(send(app, g.cookie, 'PUT', `/api/cooks/${ada.id}/follow`));
    });
    const follows = db
      .select()
      .from(schema.follow)
      .all()
      .map((f) => [f.followerId, f.followeeId]);
    expect(follows.sort()).toEqual(
      [
        [ada.id, ben],
        [ada.id, cy],
      ].sort(),
    );
  });

  it('moves list lines and purchase history to the account’s household', async () => {
    const { app, db, cookie, ada } = await merged(
      async ({ app, ada, guest: g }) => {
        await ok(
          send(app, ada.cookie, 'POST', '/api/lists/ongoing/items', {
            items: ['bread'],
          }),
        );
        const added = (await ok(
          send(app, g.cookie, 'POST', '/api/lists/ongoing/items', {
            items: ['2 x milk', 'mouthwash'],
          }),
        )) as unknown as { listItem: { id: string } }[];
        await ok(
          send(app, g.cookie, 'POST', '/api/lists/ongoing/check', {
            ids: [added[1].listItem.id],
          }),
        );
        await ok(send(app, g.cookie, 'POST', '/api/lists', { name: 'BBQ' }));
      },
    );
    const list = await ok(get(app, '/api/lists/ongoing', cookie));
    expect(list?.items.map((i: { name: string }) => i.name).sort()).toEqual([
      'Bread',
      'Milk',
    ]);
    expect(list?.recentlyBought.map((i: { name: string }) => i.name)).toEqual([
      'Mouthwash',
    ]);
    const lines = db.select().from(schema.shoppingListItem).all();
    expect(new Set(lines.map((l) => l.addedBy))).toEqual(new Set([ada.id]));
    expect(lines.find((l) => l.checkedAt)?.checkedBy).toBe(ada.id);
    const purchases = db.select().from(schema.purchaseEvent).all();
    expect(purchases.map((p) => [p.householdId, p.userId])).toEqual([
      [householdOf(db, ada.id), ada.id],
    ]);
    const lists = (await ok(get(app, '/api/lists', cookie))) as unknown as {
      name: string;
    }[];
    expect(lists.map((l) => l.name)).toEqual(['Shopping list', 'BBQ']);
  });

  it('moves the meal plan', async () => {
    const { app, cookie, db, ada } = await merged(async ({ app, guest: g }) => {
      await ok(
        send(app, g.cookie, 'POST', '/api/plan', { title: 'Leftovers' }),
      );
    });
    const plan = await ok(get(app, '/api/plan', cookie));
    expect(plan?.entries.map((e: { title: string }) => e.title)).toEqual([
      'Leftovers',
    ]);
    expect(db.select().from(schema.mealPlanEntry).get()?.addedBy).toBe(ada.id);
  });

  it("moves the pantry and section choices, keeping the account's for the same item", async () => {
    const { app, db, cookie, ada } = await merged(
      async ({ app, db, ada, guest: g }) => {
        await ok(
          send(app, ada.cookie, 'PATCH', '/api/pantry', {
            status: [{ item: 'olive oil', status: 'low' }],
          }),
        );
        await ok(
          send(app, g.cookie, 'PATCH', '/api/pantry', {
            addStaples: ['olive oil', 'salt'],
          }),
        );
        const salt = db
          .select()
          .from(schema.pantryItem)
          .where(eq(schema.pantryItem.householdId, householdOf(db, g.id)))
          .all();
        for (const [who, category] of [
          [ada.id, 'bakery'],
          [g.id, 'frozen'],
        ] as const) {
          db.insert(schema.householdItemPreference)
            .values({
              householdId: householdOf(db, who),
              itemId: salt[0].itemId,
              category,
            })
            .run();
        }
      },
    );
    const pantry = await ok(get(app, '/api/pantry', cookie));
    expect(
      pantry?.items
        .map((i: { name: string; staple: boolean; status: string }) => [
          i.name.toLowerCase(),
          i.staple,
          i.status,
        ])
        .sort(),
    ).toEqual([
      ['olive oil', false, 'low'],
      ['salt', true, 'have'],
    ]);
    const prefs = db.select().from(schema.householdItemPreference).all();
    expect(prefs.map((p) => [p.householdId, p.category])).toEqual([
      [householdOf(db, ada.id), 'bakery'],
    ]);
  });

  it('moves shops, sections and the shop picked', async () => {
    const { app, cookie, db, ada } = await merged(async ({ app, guest: g }) => {
      await ok(
        send(app, g.cookie, 'POST', '/api/sections', { name: 'Deli counter' }),
      );
      await ok(
        send(app, g.cookie, 'POST', '/api/shops', { name: 'Corner shop' }),
      );
    });
    const shops = await ok(get(app, '/api/shops', cookie));
    expect(shops?.shops.map((s: { name: string }) => s.name)).toEqual([
      'Corner shop',
    ]);
    expect(shops?.currentShopId).toBe(shops?.shops[0].id);
    const sections = (await ok(
      get(app, '/api/sections', cookie),
    )) as unknown as {
      name: string;
    }[];
    expect(sections.map((s) => s.name)).toEqual(['Deli counter']);
    expect(
      db
        .select()
        .from(schema.shopChoice)
        .all()
        .map((c) => c.userId),
    ).toEqual([ada.id]);
  });

  it("keeps the account's pick of shop over the guest's", async () => {
    let adaShop = '';
    const { db } = await merged(async ({ app, ada, guest: g }) => {
      adaShop = (
        await ok(
          send(app, ada.cookie, 'POST', '/api/shops', { name: 'Big shop' }),
        )
      )?.id;
      await ok(
        send(app, g.cookie, 'POST', '/api/shops', { name: 'Corner shop' }),
      );
    });
    expect(db.select().from(schema.shopChoice).all()).toMatchObject([
      { shopId: adaShop },
    ]);
  });

  it("joins the guest's own items to the account's, by name", async () => {
    const { db, ada } = await merged(async ({ app, ada, guest: g }) => {
      // Not in the catalogue, so each household makes its own.
      await ok(
        send(app, ada.cookie, 'POST', '/api/lists/ongoing/items', {
          items: ['zorblax sauce'],
        }),
      );
      await ok(
        send(app, g.cookie, 'POST', '/api/lists/ongoing/items', {
          items: ['zorblax sauce', 'quibble paste'],
        }),
      );
      await ok(
        send(app, g.cookie, 'POST', '/api/recipes', {
          title: 'Zorblax',
          ingredients: ['1 tbsp zorblax sauce'],
        }),
      );
    });
    const own = db
      .select()
      .from(schema.item)
      .where(eq(schema.item.householdId, householdOf(db, ada.id)))
      .all();
    expect(own.map((i) => i.normalKey).sort()).toEqual([
      'quibblepaste',
      'zorblaxsauce',
    ]);
    const zorblax = own.find((i) => i.normalKey === 'zorblaxsauce')?.id;
    const lines = db.select().from(schema.shoppingListItem).all();
    expect(
      lines
        .filter((l) => l.name.toLowerCase().startsWith('zorblax'))
        .map((l) => l.itemId),
    ).toEqual([zorblax, zorblax]);
    expect(
      db
        .select()
        .from(schema.recipeIngredient)
        .all()
        .map((i) => i.itemId),
    ).toEqual([zorblax]);
  });

  it('moves idempotency keys, keeping the account’s', async () => {
    const { db, ada } = await merged(async ({ app, ada, guest: g }) => {
      for (const [who, key] of [
        [ada, 'same-key'],
        [g, 'same-key'],
        [g, 'only-guest'],
      ] as const) {
        const res = await app.request('/api/lists/ongoing/items', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            origin,
            cookie: who.cookie,
            'idempotency-key': key,
          },
          body: JSON.stringify({ items: ['eggs'] }),
        });
        expect(res.status).toBe(201);
      }
    });
    const keys = db.select().from(schema.idempotencyKey).all();
    expect(keys.map((k) => [k.userId, k.key]).sort()).toEqual(
      [
        [ada.id, 'only-guest'],
        [ada.id, 'same-key'],
      ].sort(),
    );
  });

  it('moves passkeys and invites the guest made or used', async () => {
    const { db, ada } = await merged(({ db, guest: g }) => {
      db.insert(schema.passkey)
        .values({
          userId: g.id,
          publicKey: 'key',
          credentialID: 'cred',
          counter: 0,
          deviceType: 'singleDevice',
          backedUp: false,
        })
        .run();
      db.insert(schema.invite)
        .values({ code: 'admin-invite', usedBy: g.id, usedAt: new Date() })
        .run();
      db.insert(schema.householdInvite)
        .values({
          householdId: householdOf(db, g.id),
          code: 'h-invite',
          createdBy: g.id,
          expiresAt: new Date(Date.now() + 60_000),
        })
        .run();
    });
    expect(
      db
        .select()
        .from(schema.passkey)
        .all()
        .map((p) => p.userId),
    ).toEqual([ada.id]);
    expect(db.select().from(schema.invite).get()?.usedBy).toBe(ada.id);
    // The guest's household went, and its invite with it.
    expect(db.select().from(schema.householdInvite).all()).toEqual([]);
  });

  it('leaves a household the guest shared with someone else', async () => {
    let ben = '';
    let benHousehold = '';
    const {
      app,
      db,
      cookie,
      ada,
      guest: g,
    } = await merged(async ({ app, db, guest: g }) => {
      const b = await signUp(app, 'ben@example.com');
      ben = b.cookie;
      const invite = await ok(
        send(app, b.cookie, 'POST', '/api/household/invites'),
      );
      await ok(
        send(app, g.cookie, 'POST', '/api/household/join', {
          code: invite?.code,
        }),
      );
      await ok(
        send(app, g.cookie, 'POST', '/api/lists/ongoing/items', {
          items: ['tea'],
        }),
      );
      await ok(
        send(app, g.cookie, 'POST', '/api/recipes', {
          title: 'Guest toast',
          ingredients: ['1 slice bread'],
        }),
      );
      benHousehold = householdOf(db, await idOf(app, b.cookie));
    });
    // Ben keeps his list; the guest is no longer in his household.
    const bens = await ok(get(app, '/api/lists/ongoing', ben));
    expect(bens?.items.map((i: { name: string }) => i.name)).toEqual(['Tea']);
    expect(
      db
        .select()
        .from(schema.householdMember)
        .where(eq(schema.householdMember.householdId, benHousehold))
        .all()
        .map((m) => m.userId),
    ).not.toContain(g.id);
    const adas = await ok(get(app, '/api/lists/ongoing', cookie));
    expect(adas?.items).toEqual([]);
    // The recipe came along, its ingredients pointing at items Ada sees.
    const recipes = (await ok(get(app, '/api/recipes', cookie))) as unknown as {
      id: string;
    }[];
    expect(recipes).toHaveLength(1);
    const ingredient = db.select().from(schema.recipeIngredient).get();
    const item = db
      .select()
      .from(schema.item)
      .where(eq(schema.item.id, ingredient?.itemId as string))
      .get();
    expect([null, householdOf(db, ada.id)]).toContain(item?.householdId);
  });
});

describe('cleaning up guests', () => {
  const age = (db: Db, id: string, ms: number) =>
    db
      .update(schema.user)
      .set({
        createdAt: new Date(Date.now() - ms),
        updatedAt: new Date(Date.now() - ms),
      })
      .where(eq(schema.user.id, id))
      .run();

  it('deletes guests who saved nothing after a day', async () => {
    const { db, guest: g, ada } = await world();
    expect(cleanUpGuests(db)).toBe(0);
    age(db, g.id, EMPTY_GUEST_TTL_MS + 60_000);
    expect(cleanUpGuests(db)).toBe(1);
    expect(userExists(db, g.id)).toBe(false);
    expect(userExists(db, ada.id)).toBe(true);
  });

  it('keeps guests with something saved, until 90 days without a visit', async () => {
    const { app, db, guest: g } = await world();
    await ok(
      send(app, g.cookie, 'POST', '/api/lists/ongoing/items', {
        items: ['milk'],
      }),
    );
    const household = householdOf(db, g.id);
    age(db, g.id, EMPTY_GUEST_TTL_MS + 60_000);
    expect(cleanUpGuests(db)).toBe(0);
    const now = new Date(Date.now() + IDLE_GUEST_TTL_MS + 60_000);
    expect(cleanUpGuests(db, now)).toBe(1);
    expect(userExists(db, g.id)).toBe(false);
    expect(
      db
        .select()
        .from(schema.household)
        .where(eq(schema.household.id, household))
        .get(),
    ).toBeUndefined();
  });

  it("deletes a guest's photos, but not one an account also saved", async () => {
    const { app, db, config, guest: g, ada } = await world();
    const upload = async (cookie: string, colour: string) => {
      const png = await sharp({
        create: { width: 40, height: 40, channels: 3, background: colour },
      })
        .png()
        .toBuffer();
      const form = new FormData();
      form.append(
        'file',
        new File([new Uint8Array(png)], 'dish.png', { type: 'image/png' }),
      );
      const res = await app.request('/api/images', {
        method: 'POST',
        headers: { cookie, origin },
        body: form,
      });
      expect(res.status).toBe(201);
      const { id } = (await res.json()) as { id: string };
      return db
        .select({ hash: schema.image.hash })
        .from(schema.image)
        .where(eq(schema.image.id, id))
        .get()!.hash;
    };
    const own = await upload(g.cookie, '#c33');
    const shared = await upload(g.cookie, '#3c3');
    await upload(ada.cookie, '#3c3');
    const file = (hash: string) => imagePath(config.dataDir, hash);
    expect(existsSync(file(own))).toBe(true);
    const later = new Date(Date.now() + IDLE_GUEST_TTL_MS + 60_000);
    expect(cleanUpGuests(db, later, config.dataDir)).toBe(1);
    expect(existsSync(file(own))).toBe(false);
    expect(existsSync(file(shared))).toBe(true);
  });

  it('never deletes accounts', async () => {
    const { db, ada } = await world();
    age(db, ada.id, IDLE_GUEST_TTL_MS * 2);
    db.delete(schema.session)
      .where(and(eq(schema.session.userId, ada.id)))
      .run();
    cleanUpGuests(db, new Date(Date.now() + IDLE_GUEST_TTL_MS * 2));
    expect(userExists(db, ada.id)).toBe(true);
  });
});
