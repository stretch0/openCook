import { expect } from '@playwright/test';
import { Given, Then, When } from './fixtures';
import { openList } from './list-pages';

declare global {
  interface Window {
    __shared?: { title?: string; text?: string };
    __copied?: string;
  }
}

Given('my browser has no share menu', async ({ page, world }) => {
  world.notes.set('noShareMenu', true);
  await page.addInitScript(() => {
    // Desktop browsers without the share menu: copy instead.
    Object.defineProperty(navigator, 'share', { value: undefined });
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (text: string) => {
          window.__copied = text;
        },
      },
    });
  });
});

When('I send the list to a friend', async ({ page, world }) => {
  if (!world.notes.get('noShareMenu')) {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'share', {
        value: async (data: { title?: string; text?: string }) => {
          window.__shared = data;
        },
      });
    });
  }
  await page.goto('/list');
  await openList(page);
  await page.getByRole('button', { name: 'List options' }).click();
  await page
    .getByRole('dialog', { name: 'List options' })
    .getByRole('button', { name: 'Share', exact: true })
    .click();
});

Then('the message reads:', async ({ page }, text: string) => {
  await expect
    .poll(() => page.evaluate(() => window.__shared?.text))
    .toBe(text.trim());
});

Then("I'm told the list was copied", async ({ page }) => {
  await expect(page.getByText('List copied')).toBeVisible();
});

Then("what's copied reads:", async ({ page }, text: string) => {
  expect(await page.evaluate(() => window.__copied)).toBe(text.trim());
});
