import { type Page, expect } from '@playwright/test';
import { Then, When, type World } from './fixtures';
import { openList } from './list-pages';

const sam = (world: World) => world.notes.get('Sam') as Page;

/** The lists sheet, opened from the list's name at the top of the page. */
async function openLists(page: Page) {
  await page.goto('/list');
  await page.getByRole('heading', { level: 1 }).getByRole('button').click();
  return page.getByRole('dialog', { name: 'Lists' });
}

async function listOptions(page: Page) {
  await page.getByRole('button', { name: 'List options' }).click();
  return page.getByRole('dialog', { name: 'List options' });
}

When('I make a new list {string}', async ({ page }, name: string) => {
  const lists = await openLists(page);
  await lists.getByRole('button', { name: 'New list' }).click();
  const sheet = page.getByRole('dialog', { name: 'New list' });
  await sheet.getByLabel('List name').fill(name);
  await sheet.getByRole('button', { name: 'Create list' }).click();
  await expect(page.getByRole('heading', { name })).toBeVisible();
});

Then("Sam doesn't see the list {string}", async ({ world }, name: string) => {
  const lists = await openLists(sam(world));
  await expect(
    lists.getByRole('link', { name: /Shopping list/ }),
  ).toBeVisible();
  await expect(lists.getByRole('link', { name: new RegExp(name) })).toHaveCount(
    0,
  );
});

When(
  'I share the list {string} with my household',
  async ({ page }, name: string) => {
    const options = await listOptions(page);
    await options.getByRole('button', { name: 'Share with household' }).click();
    await expect(
      page.getByText(`Everyone in your household can see “${name}” now.`),
    ).toBeVisible();
  },
);

Then('Sam sees the list {string}', async ({ world }, name: string) => {
  const lists = await openLists(sam(world));
  await lists.getByRole('link', { name: new RegExp(name) }).click();
  await expect(sam(world).getByRole('heading', { name })).toBeVisible();
});

Then("the shopping list can't be made private", async ({ page }) => {
  await openList(page);
  const options = await listOptions(page);
  await expect(
    options.getByRole('button', { name: 'Make private' }),
  ).toHaveCount(0);
  await expect(
    options.getByRole('button', { name: 'Share with household' }),
  ).toHaveCount(0);
});
