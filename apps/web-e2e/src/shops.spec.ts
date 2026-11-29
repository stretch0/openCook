import { randomBytes } from 'node:crypto';
import { signUpRequest } from './support';
import { type Locator, expect, test } from '@playwright/test';

/** Clicks a move button until it can't go any further. */
async function moveAllTheWay(button: Locator) {
  for (let i = 0; i < 30 && (await button.isEnabled()); i++) {
    await button.click();
  }
}

test('your own sections, and a section order per shop', async ({ page }) => {
  await page.goto('/');
  const origin = new URL(page.url()).origin;
  const signedUp = await signUpRequest(page.request, {
    headers: { origin },
    data: {
      name: 'Sam Shopper',
      email: `shops-${randomBytes(4).toString('hex')}@example.com`,
      password: 'correct horse battery',
    },
  });
  expect(signedUp.ok()).toBe(true);
  await page.request.post('/api/lists/ongoing/items', {
    headers: { origin },
    data: { items: ['tahini', '2 x milk', 'sourdough'] },
  });

  await page.goto('/list');
  const regions = page.getByRole('region');
  await expect(regions.first()).toHaveAccessibleName('Dairy & eggs');

  // A section of our own, first in the shop.
  await page.getByRole('button', { name: 'Section order' }).click();
  const order = page.getByRole('dialog', { name: 'Section order' });
  await order.getByLabel('New section').fill('Deli counter');
  await order.getByRole('button', { name: 'Add' }).click();
  await moveAllTheWay(
    order.getByRole('button', { name: 'Move Deli counter up' }),
  );
  await order.getByRole('button', { name: 'Save order' }).click();
  await expect(order).toBeHidden();

  // Tahini lives at the deli counter in our shop.
  await page.getByRole('button', { name: /Tahini/ }).click();
  await page
    .getByLabel('Section', { exact: true })
    .selectOption({ label: 'Deli counter' });
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(regions.first()).toHaveAccessibleName('Deli counter');

  // A second shop, laid out differently: bakery first.
  await page.getByRole('button', { name: 'Add a shop' }).click();
  const shops = page.getByRole('dialog', { name: 'Shops' });
  await shops.getByLabel('New shop').fill('Corner shop');
  await shops.getByRole('button', { name: 'Add' }).click();
  await expect(shops.getByText('Corner shop')).toBeVisible();
  await shops.getByRole('button', { name: 'Done' }).click();
  const picker = page.getByRole('combobox', { name: 'Shop' });
  await expect(picker).toHaveValue(/.+/);
  await expect(picker.locator('option:checked')).toHaveText('Corner shop');

  await page.getByRole('button', { name: 'Section order' }).click();
  await expect(order.getByText('in Corner shop')).toBeVisible();
  await moveAllTheWay(order.getByRole('button', { name: 'Move Bakery up' }));
  await order.getByRole('button', { name: 'Save order' }).click();
  await expect(regions.first()).toHaveAccessibleName('Bakery');

  // The usual order is still there.
  await picker.selectOption({ label: 'Usual order' });
  await expect(regions.first()).toHaveAccessibleName('Deli counter');
  await picker.selectOption({ label: 'Corner shop' });
  await expect(regions.first()).toHaveAccessibleName('Bakery');

  // Shopping mode follows the shop, and can switch it.
  await page.getByRole('link', { name: 'Start shopping' }).click();
  await expect(page.getByRole('heading', { name: /^Bakery/ })).toBeVisible();
  await page
    .getByRole('combobox', { name: 'Shop' })
    .selectOption({ label: 'Usual order' });
  await expect(
    page.getByRole('heading', { name: /^Deli counter/ }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Leave shopping mode' }).click();

  // Removing the section puts tahini back in the cupboard.
  await page.getByRole('button', { name: 'Section order' }).click();
  page.once('dialog', (d) => void d.accept());
  await order.getByRole('button', { name: 'Remove Deli counter' }).click();
  await expect(
    order.getByRole('button', { name: 'Move Deli counter up' }),
  ).toBeHidden();
  await order.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('region', { name: 'Cupboard' })).toContainText(
    'Tahini',
  );
  await expect(page.getByRole('region', { name: 'Deli counter' })).toHaveCount(
    0,
  );
});
