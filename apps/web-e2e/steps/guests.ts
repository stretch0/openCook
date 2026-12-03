import { type Page, expect } from '@playwright/test';
import { Given, Then, When, createRecipe, signUp, unique } from './fixtures';

/** The bar a guest sees on every page, asking them to sign up. */
const guestBar = (page: Page) =>
  page.getByRole('complementary', { name: 'Guest' });

/** Writes and saves a recipe through the app, as whoever the page is. */
async function writeRecipe(page: Page, title: string) {
  await page.goto('/recipes/new');
  await page.getByLabel('Title').fill(title);
  await page.getByLabel('Ingredients').fill('1 onion');
  await page.getByRole('button', { name: 'Save recipe' }).click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
}

Then('I see a way to sign in', async ({ page }) => {
  await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible();
});

Then('I see the empty shopping list', async ({ page }) => {
  await expect(
    page.getByRole('heading', { name: 'Shopping list' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: /^Edit / })).toHaveCount(0);
});

Then("I'm using openCook as a guest", async ({ page }) => {
  await expect(guestBar(page)).toContainText(
    "You're using openCook as a guest",
  );
});

When('I sign up as {string}', async ({ page }, name: string) => {
  await guestBar(page).getByRole('link', { name: 'sign up' }).click();
  await expect(
    page.getByRole('heading', { name: 'Sign up to keep your things' }),
  ).toBeVisible();
  await page.getByLabel('Name').fill(name);
  await page
    .getByLabel('Email')
    .fill(`${unique(name).replace(' ', '-').toLowerCase()}@example.com`);
  await page.getByLabel('Password').fill('correct horse battery');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(
    page.getByRole('heading', { name: 'Sign up to keep your things' }),
  ).toHaveCount(0);
});

Then("I'm no longer a guest", async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Recipes' })).toBeVisible();
  await expect(guestBar(page)).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Sign in' })).toHaveCount(0);
  const me = (await (await page.request.get('/api/me')).json()) as {
    isAnonymous: boolean;
  };
  expect(me.isAnonymous).toBe(false);
});

Then(
  'I see the recipe {string} in my recipe book',
  async ({ page }, title: string) => {
    await page.goto('/');
    await expect(
      page.getByRole('link', { name: new RegExp(title) }).first(),
    ).toBeVisible();
  },
);

Given(
  'I have an account with the recipe {string}',
  async ({ browser, origin, world }, title: string) => {
    // Made elsewhere (another device): this browser isn't signed in.
    const context = await browser.newContext({ baseURL: origin });
    world.cleanup.push(() => context.close());
    const { email } = await signUp(context.request, origin, unique('Cook'));
    await createRecipe(context.request, origin, {
      title,
      ingredients: ['1 chicken'],
    });
    world.notes.set('account', email);
  },
);

Given(
  "I'm a guest with the recipe {string}",
  async ({ page }, title: string) => {
    await writeRecipe(page, title);
    await expect(guestBar(page)).toBeVisible();
  },
);

When('I sign in to my account', async ({ page, world }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill(world.notes.get('account') as string);
  await page.getByLabel('Password').fill('correct horse battery');
  await page.getByRole('button', { name: 'Sign in with password' }).click();
  await expect(page.getByRole('heading', { name: /^Sign in/ })).toHaveCount(0);
});

When(
  'an assistant asks to connect to my openCook',
  async ({ page, origin }) => {
    const callback = `${origin}/callback-test`;
    const registered = await page.request.post('/oauth/register', {
      data: { client_name: 'Claude', redirect_uris: [callback] },
    });
    const clientId = ((await registered.json()) as { client_id: string })
      .client_id;
    await page.goto(
      `/oauth/authorize?${new URLSearchParams({
        response_type: 'code',
        client_id: clientId,
        redirect_uri: callback,
        code_challenge: 'x'.repeat(43),
        code_challenge_method: 'S256',
        state: 'abc',
        scope: 'recipes:read',
      })}`,
    );
  },
);

Then("I'm asked to sign up to connect it", async ({ page }) => {
  await expect(
    page.getByRole('heading', { name: 'Sign up to connect an AI assistant' }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Sign up' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Allow' })).toHaveCount(0);
});

Then("the assistant can't use my openCook", async ({ page, origin }) => {
  // Neither by the consent screen's API nor with a token.
  const request = await page.request.get('/api/oauth/request', {
    failOnStatusCode: false,
  });
  expect(request.status()).toBe(403);
  const token = await page.request.post('/api/tokens', {
    headers: { origin },
    data: { name: 'Claude', scopes: ['recipes:read'] },
    failOnStatusCode: false,
  });
  expect(token.status()).toBe(403);
  expect(await token.text()).toContain('Sign up');
});
