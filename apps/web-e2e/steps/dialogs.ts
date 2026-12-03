import type { Page } from '@playwright/test';

/** The in-app "Delete …?" / "Remove …?" confirmation sheet. */
export const confirmSheet = (page: Page) =>
  page.getByRole('dialog', { name: /\?$/ });
