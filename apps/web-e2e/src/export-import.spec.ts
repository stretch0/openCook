import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { type Page, expect, test } from '@playwright/test';

/** A new account of its own, signed in on this page. */
async function signUp(page: Page, name: string) {
  await page.goto('/login');
  const origin = new URL(page.url()).origin;
  const data = {
    name,
    email: `${name.toLowerCase()}-${randomUUID().slice(0, 8)}@example.com`,
    password: 'correct horse battery',
  };
  let res = await page.request.post('/api/auth/sign-up/email', {
    headers: { origin },
    data,
  });
  // Sign-ups are rate limited, and earlier tests made some.
  for (let i = 0; i < 3 && res.status() === 429; i++) {
    const wait = Number(res.headers()['x-retry-after'] ?? 10);
    await sleep((wait + 1) * 1000);
    res = await page.request.post('/api/auth/sign-up/email', {
      headers: { origin },
      data,
    });
  }
  expect(res.ok()).toBe(true);
  return origin;
}

test('downloads your recipes and imports them into another account', async ({
  browser,
}) => {
  const ada = await browser.newPage();
  const origin = await signUp(ada, 'Exporter');
  const created = await ada.request.post('/api/recipes', {
    headers: { origin },
    data: {
      title: 'Export test soup',
      servings: 3,
      tags: ['soup'],
      sourceUrl: 'https://example.com/soup',
      ingredients: ['1 kg carrots', '1 litre stock'],
      steps: [{ text: 'Simmer for 25 minutes.', timerSeconds: 1500 }],
    },
  });
  expect(created.ok()).toBe(true);
  const { id } = await created.json();
  await ada.request.put(`/api/recipes/${id}/note`, {
    headers: { origin },
    data: { text: 'Blend half of it.' },
  });

  await ada.goto('/settings');
  const downloading = ada.waitForEvent('download');
  await ada.getByRole('link', { name: 'Download my recipes' }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/^opencook-recipes-.*\.zip$/);
  const file = await download.path();

  const bo = await browser.newPage();
  await signUp(bo, 'Importer');
  await bo.goto('/settings');
  await bo.getByLabel('Import recipes').setInputFiles(file);
  await bo.getByRole('button', { name: 'Import', exact: true }).click();
  const result = bo.getByRole('dialog', { name: 'Import finished' });
  await expect(result.getByText('1 recipe')).toBeVisible();
  await expect(result.getByText('openCook export')).toBeVisible();
  await result.getByRole('button', { name: 'Done' }).click();

  await bo.goto('/');
  await bo
    .getByRole('link', { name: /Export test soup/ })
    .first()
    .click();
  await expect(
    bo.getByRole('heading', { name: 'Export test soup' }),
  ).toBeVisible();
  await expect(bo.getByText('Blend half of it.')).toBeVisible();

  // Importing the same file again skips it.
  await bo.goto('/settings');
  await bo.getByLabel('Import recipes').setInputFiles(file);
  await bo.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(
    bo
      .getByRole('dialog', { name: 'Import finished' })
      .getByText('skipped as you already have them'),
  ).toContainText('1');

  // A Paprika export too. (Same account: sign-ups are rate limited.)
  await bo.goto('/settings');
  await bo
    .getByLabel('Import recipes')
    .setInputFiles(
      resolve(
        __dirname,
        '../../../libs/recipe-import/src/fixtures/sample.paprikarecipes',
      ),
    );
  await bo.getByRole('button', { name: 'Import', exact: true }).click();
  const paprika = bo.getByRole('dialog', { name: 'Import finished' });
  await expect(paprika.getByText('2 recipes')).toBeVisible();
  await expect(paprika.getByText('Paprika export')).toBeVisible();

  await ada.close();
  await bo.close();
});
