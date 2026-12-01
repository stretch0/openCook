import { expect, test } from '@playwright/test';
import { signUpRequest } from './support';

test('opens on what was there last time, then catches up', async ({
  page,
  baseURL,
}) => {
  const res = await signUpRequest(page.request, {
    headers: { origin: baseURL as string },
    data: {
      name: 'Cass',
      email: `cass-${Date.now()}@example.com`,
      password: 'correct horse battery',
    },
  });
  expect(res.ok()).toBe(true);
  const create = (title: string) =>
    page.request.post('/api/recipes', {
      headers: { origin: baseURL as string },
      data: { title, ingredients: ['1 onion'] },
    });
  expect((await create('Weeknight dal')).ok()).toBe(true);

  await page.goto('/');
  await expect(page.getByRole('link', { name: /Weeknight dal/ })).toBeVisible();

  // A slow server: the app opens on what it saved, not a loading screen…
  await expect(async () => {
    // (Saving is throttled by a second.)
    expect(
      await page.evaluate(() => localStorage.getItem('opencook:cache')),
    ).toContain('Weeknight dal');
  }).toPass();
  expect((await create('Pea soup')).ok()).toBe(true);
  let release: () => void = () => undefined;
  const held = new Promise<void>((r) => (release = r));
  await page.route('**/api/**', async (route) => {
    await held;
    await route.continue();
  });
  await page.reload();
  await expect(page.getByRole('link', { name: /Weeknight dal/ })).toBeVisible();
  await expect(page.getByText('Loading…')).toHaveCount(0);
  await expect(page.getByRole('link', { name: /Pea soup/ })).toHaveCount(0);

  // …and shows what changed once the server answers.
  release();
  await expect(page.getByRole('link', { name: /Pea soup/ })).toBeVisible();
});

test('forgets everything on signing out', async ({ page, baseURL }) => {
  const res = await signUpRequest(page.request, {
    headers: { origin: baseURL as string },
    data: {
      name: 'Dev',
      email: `dev-${Date.now()}@example.com`,
      password: 'correct horse battery',
    },
  });
  expect(res.ok()).toBe(true);
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login/);
  expect(
    await page.evaluate(() => [
      localStorage.getItem('opencook:cache-owner'),
      localStorage.getItem('opencook:cache') ?? '',
    ]),
  ).toEqual([null, expect.not.stringContaining('"me"')]);
});
