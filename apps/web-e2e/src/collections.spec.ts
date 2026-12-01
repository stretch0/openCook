import { type Page, expect, test } from '@playwright/test';
import { signUpRequest } from './support';

// One cook of its own, so it doesn't depend on the smoke test's account.
test.describe.configure({ mode: 'serial' });

async function signUp(page: Page) {
  const email = `collections-${Date.now()}@example.com`;
  const res = await signUpRequest(page.request, {
    headers: { origin: new URL(page.url()).origin },
    data: { name: 'Col Lector', email, password: 'correct horse battery' },
  });
  expect(res.ok()).toBe(true);
}

async function recipe(page: Page, title: string) {
  const res = await page.request.post('/api/recipes', {
    data: { title, ingredients: ['1 onion'] },
  });
  expect(res.status()).toBe(201);
  return ((await res.json()) as { id: string }).id;
}

const titlesIn = (page: Page) =>
  page.locator('main ol li, main a.oc-card').locator('h3, span.truncate');

test('collects recipes on shelves, in an order you choose', async ({
  page,
}) => {
  await page.goto('/login');
  await signUp(page);
  const pie = await recipe(page, 'Fish pie');
  const soup = await recipe(page, 'Lentil soup');
  const chilli = await recipe(page, 'Chilli');

  // No collections yet: no shelves.
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Recipes' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Collections' })).toHaveCount(
    0,
  );

  // Start one from a recipe.
  await page.goto(`/recipes/${pie}`);
  await page.getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('button', { name: 'Add to collection' }).click();
  const sheet = page.getByRole('dialog', { name: 'Add to collection' });
  await sheet.getByRole('button', { name: 'New collection…' }).click();
  await sheet.getByLabel('Collection name').fill('Weeknight');
  await sheet.getByRole('button', { name: 'Create' }).click();
  await expect(
    sheet.getByRole('checkbox', { name: /Weeknight/ }),
  ).toBeChecked();
  await sheet.getByRole('button', { name: 'Done' }).click();

  // Tick the others into it.
  for (const id of [soup, chilli]) {
    await page.goto(`/recipes/${id}`);
    await page.getByRole('button', { name: 'More actions' }).click();
    await page.getByRole('button', { name: 'Add to collection' }).click();
    const box = page
      .getByRole('dialog', { name: 'Add to collection' })
      .getByRole('checkbox', { name: /Weeknight/ });
    const saved = page.waitForResponse(
      (r) =>
        r.request().method() === 'POST' &&
        /\/api\/collections\/[^/]+\/recipes$/.test(r.url()),
    );
    await box.check();
    await expect(box).toBeChecked();
    expect((await saved).ok()).toBe(true);
    await page.getByRole('button', { name: 'Done' }).click();
  }

  // A shelf on the recipes page, with a drawing for a cover.
  await page.goto('/');
  const shelves = page.getByRole('region', { name: 'Collections' });
  await expect(shelves.getByRole('link', { name: /Weeknight/ })).toContainText(
    '3 recipes',
  );
  await expect(shelves.locator('[data-kind]')).toHaveCount(1);
  await shelves.getByRole('link', { name: /Weeknight/ }).click();

  await expect(page.getByRole('heading', { name: 'Weeknight' })).toBeVisible();
  await expect(titlesIn(page)).toHaveText([
    'Fish pie',
    'Lentil soup',
    'Chilli',
  ]);

  // Reorder, and it sticks.
  await page.getByRole('button', { name: 'Change order' }).click();
  await page.getByRole('button', { name: 'Move Chilli up' }).click();
  await expect(titlesIn(page)).toHaveText([
    'Fish pie',
    'Chilli',
    'Lentil soup',
  ]);
  await page.getByRole('button', { name: 'Take Lentil soup out' }).click();
  await expect(titlesIn(page)).toHaveText(['Fish pie', 'Chilli']);
  await page.reload();
  await expect(titlesIn(page)).toHaveText(['Fish pie', 'Chilli']);
  await expect(page.getByText('2 recipes')).toBeVisible();

  // Rename.
  await page.getByRole('button', { name: 'Rename' }).click();
  const rename = page.getByRole('dialog', { name: 'Rename collection' });
  await rename.getByLabel('Collection name').fill('Quick suppers');
  await rename.getByRole('button', { name: 'Save' }).click();
  await expect(
    page.getByRole('heading', { name: 'Quick suppers' }),
  ).toBeVisible();

  // Picking the week's meals keeps the page to the list of recipes.
  await page.goto('/?plan=1');
  await expect(page.getByText("Pick this week's meals")).toBeVisible();
  await expect(page.getByRole('region', { name: 'Collections' })).toHaveCount(
    0,
  );
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(
    page
      .getByRole('region', { name: 'Collections' })
      .getByRole('link', { name: /Quick suppers/ }),
  ).toBeVisible();

  // Deleting the collection keeps the recipes.
  await page
    .getByRole('region', { name: 'Collections' })
    .getByRole('link', { name: /Quick suppers/ })
    .click();
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByRole('heading', { name: 'Recipes' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Collections' })).toHaveCount(
    0,
  );
  await expect(page.getByRole('link', { name: /Fish pie/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Lentil soup/ })).toBeVisible();
});
