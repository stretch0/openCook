import { type APIRequestContext, expect, test } from '@playwright/test';
import { signUpRequest } from './support';

type Line = {
  id: string;
  name: string;
  quantity: number | null;
  note: string | null;
};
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
  // The same account from elsewhere: a partner's phone, and our view of
  // what the server has.
  const server = await playwright.request.newContext({
    baseURL,
    storageState: await context.storageState(),
  });

  // Things already on the list, to tick off, edit and remove later.
  await page.request.post('/api/lists/ongoing/items', {
    data: { items: ['bread', 'eggs', 'butter', 'jam'] },
  });
  const eggsId = (await serverList(server)).items.find(
    (i) => i.name === 'Eggs',
  )?.id;

  // Load the app once so the service worker takes over and keeps a copy.
  await page.goto('/list');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  const bread = page.getByRole('checkbox', { name: 'Bought Bread' });
  const eggs = page.getByRole('checkbox', { name: 'Bought Eggs' });
  const jam = page.getByRole('checkbox', { name: 'Bought Jam' });
  await expect(bread).toBeVisible();

  // No signal: add milk, tick the bread off, edit the butter, remove the jam.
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
  await page.getByRole('button', { name: /^Butter/ }).click();
  await page.getByLabel('Note').fill('salted');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('· salted')).toBeVisible();
  await page.getByRole('button', { name: /^Jam/ }).click();
  await page.getByRole('button', { name: 'Remove from list' }).click();
  await expect(jam).toHaveCount(0);

  // Ticked and put back again: nothing to send. Meanwhile a partner buys
  // the eggs, and that must stick.
  await eggs.click();
  await page.getByRole('button', { name: /Recently bought/ }).click();
  await page
    .getByRole('listitem')
    .filter({ hasText: 'Eggs' })
    .getByRole('button', { name: 'Put back' })
    .click();
  await expect(eggs).toBeVisible();
  await server.post('/api/lists/ongoing/check', {
    data: { ids: [eggsId], checked: true },
  });
  await expect(status).toHaveText('Offline · 4 changes waiting to sync');

  // Closing and opening the app keeps every change.
  await page.reload();
  await expect(milk).toBeVisible();
  await expect(bread).toHaveCount(0);
  await expect(jam).toHaveCount(0);
  await expect(page.getByText('· salted')).toBeVisible();
  await expect(status).toHaveText('Offline · 4 changes waiting to sync');
  // Nothing has reached the server yet.
  expect((await serverList(server)).items.map((i) => i.name).sort()).toEqual([
    'Bread',
    'Butter',
    'Jam',
  ]);

  // Signal again: everything is sent, once.
  await context.setOffline(false);
  await expect(page.getByText(/waiting to sync|Offline/)).toHaveCount(0);
  await expect
    .poll(async () => {
      const list = await serverList(server);
      return {
        items: list.items
          .map((i) => [i.name, i.quantity, i.note])
          .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
        bought: list.recentlyBought.map((i) => i.name).sort(),
      };
    })
    .toEqual({
      items: [
        ['Butter', null, 'salted'],
        ['Milk', 2, null],
      ],
      bought: ['Bread', 'Eggs'],
    });
  await expect(milk).toBeVisible();

  // A reload online shows the server's list, no duplicates.
  await page.reload();
  await expect(milk).toHaveCount(1);
  await expect(bread).toHaveCount(0);
  await expect(eggs).toHaveCount(0);

  await server.dispose();
  await context.close();
});
