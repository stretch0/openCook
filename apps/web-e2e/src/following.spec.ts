import { type Browser, expect, test } from '@playwright/test';
import { signUpRequest } from './support';

test.describe.configure({ mode: 'serial' });

const run = Date.now().toString(36);

/** A new cook, signed in through the API in a browser context of their own. */
async function newCook(browser: Browser, name: string) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const res = await signUpRequest(context.request, {
    headers: { origin: new URL(test.info().project.use.baseURL ?? '').origin },
    data: {
      name,
      email: `${name.toLowerCase()}-${run}@example.com`,
      password: 'correct horse battery',
    },
  });
  expect(res.ok()).toBe(true);
  const me = await (await context.request.get('/api/me')).json();
  return { context, page, id: me.id as string };
}

test('follows a cook and sees their public recipes in the feed', async ({
  browser,
}) => {
  const baseURL = test.info().project.use.baseURL ?? '';
  const origin = new URL(baseURL).origin;
  const ada = await newCook(browser, 'Imogen');
  const ben = await newCook(browser, 'Rafe');
  const loaf = `Rye loaf ${run}`;
  const scones = `Link-only scones ${run}`;
  const soup = `Secret soup ${run}`;
  for (const [title, visibility] of [
    [loaf, 'public'],
    [scones, 'unlisted'],
    [soup, 'private'],
  ]) {
    const res = await ada.context.request.post('/api/recipes', {
      headers: { origin },
      data: { title, visibility, ingredients: ['500 g rye flour'] },
    });
    expect(res.ok()).toBe(true);
  }

  // Imogen writes a short bio in Settings.
  await ada.page.goto('/settings');
  await ada.page.getByLabel('About you').fill('Bread most weekends.');
  await ada.page.getByRole('button', { name: 'Save' }).first().click();
  await expect(
    ada.page.getByRole('button', { name: 'Saved' }).first(),
  ).toBeVisible();

  // Rafe finds her recipe in Discover and opens her profile from her name.
  const rafe = ben.page;
  await rafe.goto('/discover');
  await rafe.getByLabel('Search public recipes').fill(loaf);
  await expect(rafe.getByRole('link', { name: loaf })).toBeVisible();
  await rafe.getByRole('link', { name: 'Imogen' }).first().click();
  await expect(rafe).toHaveURL(new RegExp(`/cooks/${ada.id}$`));
  await expect(rafe.getByRole('heading', { name: 'Imogen' })).toBeVisible();
  await expect(rafe.getByText('Bread most weekends.')).toBeVisible();
  await expect(rafe.getByText('0 followers · 0 following')).toBeVisible();
  // Only her public recipe is on her profile.
  await expect(rafe.getByRole('link', { name: loaf })).toBeVisible();
  await expect(rafe.getByText(scones)).toHaveCount(0);
  await expect(rafe.getByText(soup)).toHaveCount(0);

  await rafe.getByRole('button', { name: 'Follow', exact: true }).click();
  await expect(rafe.getByText('1 follower · 0 following')).toBeVisible();
  await expect(
    rafe.getByRole('button', { name: 'Unfollow', exact: true }),
  ).toBeVisible();

  // Her public recipe is in his Following feed; the others never are.
  await rafe.goto('/discover');
  await rafe.getByRole('tab', { name: 'Following' }).click();
  await expect(rafe.getByRole('tab', { name: 'Following' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(rafe.getByRole('link', { name: loaf })).toBeVisible();
  await expect(rafe.getByText(scones)).toHaveCount(0);
  await expect(rafe.getByText(soup)).toHaveCount(0);

  // He can't follow himself: his own profile has no Follow button.
  await rafe.goto(`/cooks/${ben.id}`);
  await expect(
    rafe.getByRole('link', { name: 'Edit your profile' }),
  ).toBeVisible();
  await expect(
    rafe.getByRole('button', { name: 'Follow', exact: true }),
  ).toHaveCount(0);

  // Imogen can see who follows her.
  await ada.page.goto(`/cooks/${ada.id}`);
  await expect(ada.page.getByText('Follows you')).toHaveCount(0);
  await ada.page.getByRole('button', { name: '1 follower' }).click();
  const sheet = ada.page.getByRole('dialog', { name: 'Your followers' });
  await expect(sheet.getByRole('link', { name: /Rafe/ })).toBeVisible();
  await sheet.getByRole('link', { name: /Rafe/ }).click();
  await expect(ada.page.getByRole('heading', { name: 'Rafe' })).toBeVisible();
  await expect(ada.page.getByText('Follows you')).toBeVisible();

  // Unfollowing empties his feed.
  await rafe.goto(`/cooks/${ada.id}`);
  await rafe.getByRole('button', { name: 'Unfollow', exact: true }).click();
  await expect(rafe.getByText('0 followers · 0 following')).toBeVisible();
  await rafe.goto('/discover?tab=following');
  await expect(
    rafe.getByText('Nothing here yet.', { exact: false }),
  ).toBeVisible();

  await ada.context.close();
  await ben.context.close();
});
