import { type Page, expect } from '@playwright/test';

/** Whether the page is a list itself (not shopping mode or Regulars). */
export function onListPage(page: Page) {
  return /^\/list(\/(?!shop$|regulars$)[\w-]+)?$/.test(
    new URL(page.url()).pathname,
  );
}

/** Opens the list itself, unless it's already open. */
export async function openList(page: Page) {
  if (!onListPage(page)) {
    await page.goto('/list');
  }
}

/** The list by section, as it is in shopping mode. */
export async function shopView(page: Page) {
  if (!new URL(page.url()).pathname.endsWith('/shop')) {
    await openList(page);
    await page.getByRole('link', { name: 'Shop', exact: true }).click();
  }
  await expect(page.getByRole('group', { name: 'To get' })).toBeVisible();
}
