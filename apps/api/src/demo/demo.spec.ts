import { schema } from '@opencook/db';
import { afterEach, beforeEach, vi } from 'vitest';
import {
  type App,
  get,
  json,
  origin,
  send,
  setup,
  signUp,
} from '../test-utils.js';
import { resetDemo, untilNextReset } from './reset.js';
import { DEMO_LOGIN } from './seed.js';

const NOW = new Date('2026-12-02T12:00:00Z');

async function signInAsSam(app: App) {
  const res = await app.request('/api/auth/sign-in/email', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin },
    body: JSON.stringify(DEMO_LOGIN),
  });
  expect(res.status).toBe(200);
  return res.headers.get('set-cookie')?.split(';')[0] ?? '';
}

const list = async (app: App, cookie: string, path: string) =>
  (await json(await get(app, path, cookie))) as unknown as Record<
    string,
    unknown
  >[];

describe('demo mode', () => {
  // "This week" is the server's week: pin the clock to the week these
  // dates were written for.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('seeds a household with recipes, a plan and a list, and resets to the same', async () => {
    const { app, db, config } = setup({ DEMO_MODE: 'true' });
    await resetDemo(db, config, NOW);
    expect(db.select().from(schema.session).all()).toEqual([]);

    const cookie = await signInAsSam(app);
    const recipes = await list(app, cookie, '/api/recipes');
    expect(recipes).toHaveLength(10);
    const beans = recipes.find(
      (r) => r.title === 'Chorizo butter beans on toast',
    );
    const full = await json(
      await get(app, `/api/recipes/${beans?.id}`, cookie),
    );
    expect(
      (full.ingredients as { section: string | null }[]).map((i) => i.section),
    ).toContain('To serve');

    const household = await json(await get(app, '/api/household', cookie));
    expect(household.members).toHaveLength(2);
    const plan = await json(
      await get(app, '/api/plan?week=2026-11-30', cookie),
    );
    expect(plan.entries).toHaveLength(6);
    const shopping = await json(await get(app, '/api/lists/ongoing', cookie));
    expect((shopping.items as unknown[]).length).toBeGreaterThan(8);
    expect(await list(app, cookie, '/api/collections')).toHaveLength(2);
    const feed = await json(await get(app, '/api/cooks/feed', cookie));
    expect((feed.recipes as unknown[]).length).toBe(3);

    // Visitors' changes go at the next reset.
    await send(app, cookie, 'PATCH', '/api/me', { name: 'Someone else' });
    await send(app, cookie, 'DELETE', `/api/recipes/${beans?.id}`);
    await resetDemo(db, config, NOW);
    const again = await signInAsSam(app);
    expect(await json(await get(app, '/api/me', again))).toMatchObject({
      name: 'Sam Rivera',
    });
    expect(await list(app, again, '/api/recipes')).toHaveLength(10);
  }, 60_000);

  it('shares the login but keeps visitors away from accounts, tokens and uploads', async () => {
    const { app, db, config } = setup({ DEMO_MODE: 'true' });
    await resetDemo(db, config, NOW);
    expect(await json(await get(app, '/api/instance'))).toMatchObject({
      demo: DEMO_LOGIN,
    });

    const { res } = await signUp(app, 'visitor@example.com');
    expect(res.status).toBe(403);
    const cookie = await signInAsSam(app);
    for (const [method, path, body] of [
      [
        'POST',
        '/api/auth/change-password',
        {
          currentPassword: DEMO_LOGIN.password,
          newPassword: 'mine now, all mine',
        },
      ],
      ['POST', '/api/auth/change-email', { newEmail: 'me@example.com' }],
      ['POST', '/api/auth/delete-user', {}],
      ['POST', '/api/tokens', { name: 'x', scopes: ['recipes:read'] }],
      ['POST', '/oauth/register', { redirect_uris: ['https://x.test/cb'] }],
      ['POST', '/api/images', undefined],
      ['POST', '/api/transfer/import', undefined],
      ['PUT', '/api/fediverse', { enabled: true }],
      ['POST', '/api/remote/lookup', { ref: '@a@b.test' }],
      ['POST', '/api/admin/invites', {}],
      ['POST', '/api/household/leave', {}],
    ] as const) {
      expect((await send(app, cookie, method, path, body)).status, path).toBe(
        403,
      );
    }
    // Everything else works as normal.
    expect(
      (
        await send(app, cookie, 'POST', '/api/recipes', {
          title: 'Toast',
          ingredients: ['2 slices bread'],
        })
      ).status,
    ).toBe(201);
    expect(
      (
        await send(app, cookie, 'POST', '/api/lists/ongoing/items', {
          items: ['milk'],
        })
      ).status,
    ).toBe(201);
    expect(
      (await send(app, cookie, 'POST', '/api/auth/sign-out', {})).status,
    ).toBe(200);
  }, 60_000);

  it('is off by default', async () => {
    const { app } = setup();
    expect(await json(await get(app, '/api/instance'))).toMatchObject({
      demo: null,
    });
    expect((await signUp(app, 'ann@example.com')).res.status).toBe(200);
  });

  it('resets at four in the morning, UTC', () => {
    expect(untilNextReset(new Date('2026-12-02T03:00:00Z'))).toBe(3_600_000);
    expect(untilNextReset(new Date('2026-12-02T04:00:00Z'))).toBe(86_400_000);
  });
});
