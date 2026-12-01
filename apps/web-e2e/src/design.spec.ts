import { expect, test } from '@playwright/test';
import { signUpRequest } from './support';

test('shows the design system, in light and dark', async ({ page }) => {
  const origin = new URL(test.info().project.use.baseURL ?? '').origin;
  const res = await signUpRequest(page.request, {
    headers: { origin },
    data: {
      name: 'Dee',
      email: `dee-${Date.now().toString(36)}@example.com`,
      password: 'correct horse battery',
    },
  });
  expect(res.ok()).toBe(true);

  await page.goto('/settings');
  await page.getByRole('link', { name: 'See the design system' }).click();
  await expect(
    page.getByRole('heading', { name: 'Design system' }),
  ).toBeVisible();
  for (const name of ['Palette', 'Roles', 'Components']) {
    await expect(page.getByRole('heading', { name })).toBeVisible();
  }
  // Each component is shown on a light and a dark panel.
  await expect(page.locator('[data-theme="dark"]').first()).toBeVisible();
  const switches = page.getByRole('switch', { name: /Keep screen on/ });
  await expect(switches).toHaveCount(2);
  await expect(switches.first()).toBeChecked();

  await page.getByRole('button', { name: 'Open a sheet' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
