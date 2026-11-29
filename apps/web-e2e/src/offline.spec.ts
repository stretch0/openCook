import { type APIRequestContext, expect, test } from '@playwright/test';
import { signUpRequest } from './support';

type Line = { name: string; quantity: number | null };
type List = { items: Line[]; recentlyBought: Line[] };

/** The list as the server has it, asked from outside the (offline) browser. */
async function serverList(request: APIRequestContext) {
  const res = await request.get('/api/lists/ongoing');
  expect(res.ok()).toBe(true);
  return (await res.json()) as List;
}

test('changes made offline survive a reload and reach the server once', async ({
  browser,
  baseURL,
  playwright,
}) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  const signUp = await signUpRequest(page.request, {
    headers: { origin: baseURL as string },
    data: {
      name: 'Olive',
      email: `olive-${Date.now()}@example.com`,
      password: 'correct horse battery',
    },
  });
  expect(signUp.ok()).toBe(true);
  const server = await playwright.request.newContext({
    baseURL,
    storageState: await context.storageState(),
  });

  // Something already on the list, to tick off later.
  await page.request.post('/api/lists/ongoing/items', {
    data: { items: ['bread'] },
  });

  // Load the app once so the service worker takes over and keeps a copy.
  await page.goto('/list');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  const bread = page.getByRole('checkbox', { name: 'Bought Bread' });
  await expect(bread).toBeVisible();

  // No signal: add milk and tick the bread off.
  await context.setOffline(true);
  const status = page.getByRole('status').filter({ hasText: /Offline/ });
  await expect(status).toHaveText('Offline');
  await page.getByLabel('Add to list').fill('2 x milk');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  const milk = page.getByRole('checkbox', { name: 'Bought Milk' });
  await expect(milk).toBeVisible();
  // A ticked line leaves the list at once, so click rather than check().
  await bread.click();
  await expect(bread).toHaveCount(0);
  await expect(status).toHaveText('Offline · 2 changes waiting to sync');

  // Closing and opening the app keeps both changes.
  await page.reload();
  await expect(milk).toBeVisible();
  await expect(bread).toHaveCount(0);
  await expect(status).toHaveText('Offline · 2 changes waiting to sync');
  // Nothing has reached the server yet.
  expect((await serverList(server)).items.map((i) => i.name)).toEqual([
    'Bread',
  ]);

  // Signal again: everything is sent, once.
  await context.setOffline(false);
  await expect(page.getByText(/waiting to sync|Offline/)).toHaveCount(0);
  await expect
    .poll(async () => {
      const list = await serverList(server);
      return {
        items: list.items.map((i) => [i.name, i.quantity]),
        bought: list.recentlyBought.map((i) => i.name),
      };
    })
    .toEqual({ items: [['Milk', 2]], bought: ['Bread'] });
  await expect(milk).toBeVisible();

  // A reload online shows the server's list, no duplicates.
  await page.reload();
  await expect(milk).toHaveCount(1);
  await expect(bread).toHaveCount(0);

  await server.dispose();
  await context.close();
});
