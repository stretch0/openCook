import { expect, test } from '@playwright/test';
import { signUpRequest } from './support';

test('lets people on Mastodon follow a cook and see public recipes', async ({
  page,
}) => {
  await page.goto('/login');
  const origin = new URL(page.url()).origin;
  const res = await signUpRequest(page.request, {
    headers: { origin },
    data: {
      name: 'Fern Ivy',
      email: `fern-${Date.now()}@example.com`,
      password: 'correct horse battery',
    },
  });
  expect(res.ok()).toBe(true);
  const recipe = await page.request.post('/api/recipes', {
    data: {
      title: 'Wild garlic pesto',
      visibility: 'public',
      ingredients: ['100 g wild garlic'],
    },
  });
  expect(recipe.status()).toBe(201);

  await page.goto('/settings');
  const card = page.locator('section', {
    has: page.getByRole('heading', { name: 'Fediverse' }),
  });
  const name = card.getByLabel('Fediverse username');
  await expect(name).toHaveValue(/^fern_ivy/);
  const username = await name.inputValue();
  await card.getByRole('button', { name: 'Turn on' }).click();
  const host = new URL(origin).host;
  await expect(card.getByText(`@${username}@${host}`)).toBeVisible();

  // Mastodon finds the handle with WebFinger, then reads the actor.
  const finger = await page.request.get(
    `/.well-known/webfinger?resource=acct:${username}@${host}`,
  );
  expect(finger.ok()).toBe(true);
  const self = (
    (await finger.json()) as { links: { rel: string; href: string }[] }
  ).links.find((l) => l.rel === 'self');
  const actor = await page.request.get(new URL(self!.href).pathname, {
    headers: { accept: 'application/activity+json' },
  });
  expect(
    ((await actor.json()) as { preferredUsername: string }).preferredUsername,
  ).toBe(username);

  // The public profile lists public recipes, signed out too.
  const stranger = await page.context().browser()!.newContext();
  const profile = await stranger.newPage();
  await profile.goto(`${origin}/@${username}`);
  await expect(
    profile.getByRole('heading', { name: 'Fern Ivy' }),
  ).toBeVisible();
  await expect(
    profile.getByRole('link', { name: 'Wild garlic pesto' }),
  ).toBeVisible();
  await stranger.close();

  // Following someone elsewhere starts from their handle.
  await page.goto('/discover?tab=following');
  const elsewhere = page.locator('section', {
    has: page.getByRole('heading', { name: 'Cooks on other servers' }),
  });
  await elsewhere.getByLabel('Their handle').fill('@nobody@example.invalid');
  await elsewhere.getByRole('button', { name: 'Find' }).click();
  await expect(elsewhere.getByText(/No one found by that name/)).toBeVisible();

  await page.goto('/settings');
  // Turning it off takes it all down.
  page.once('dialog', (d) => void d.accept());
  await card.getByRole('button', { name: 'Turn off' }).click();
  await expect(card.getByRole('button', { name: 'Turn on' })).toBeVisible();
  const gone = await page.request.get(`/@${username}`);
  expect(gone.status()).toBe(404);
});
