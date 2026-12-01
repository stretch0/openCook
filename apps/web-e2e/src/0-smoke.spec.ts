import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { expect, test } from '@playwright/test';

// Runs first (files run in name order): it sets up the instance's admin.
test.describe.configure({ mode: 'serial' });

// Later tests reuse the first session: signing in every test trips the
// auth rate limit.
const authFile = join(tmpdir(), `opencook-e2e-auth-${process.pid}.json`);

const cook = {
  name: 'Ada Cook',
  email: 'ada@example.com',
  password: 'correct horse battery',
};

test('first visit sets up the admin account', async ({ page }) => {
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'Set up openCook' }),
  ).toBeVisible();
  await page.getByLabel('Name').fill(cook.name);
  await page.getByLabel('Email').fill(cook.email);
  await page.getByLabel('Password').fill(cook.password);
  await page.getByRole('button', { name: 'Create admin account' }).click();

  await expect(page.getByRole('heading', { name: 'Recipes' })).toBeVisible();
  await expect(page.getByText('Your recipe book is empty')).toBeVisible();
  await page.context().storageState({ path: authFile });
});

test.describe('signed in', () => {
  test.use({ storageState: authFile });

  test('writes a recipe, scales it and cooks it', async ({ page }) => {
    await page.goto('/recipes/new');
    await page.getByLabel('Title').fill('Weeknight dal');
    await page.getByLabel('Serves').fill('2');
    await page
      .getByLabel('Ingredients')
      .fill(
        '200 g red lentils\n1 tbsp oil\n2 cloves garlic, crushed\nSalt, to taste',
      );
    await page
      .getByLabel('Method')
      .fill(
        'Rinse 200 g lentils.\nFry the garlic in 1 tbsp oil, then simmer for 20 minutes.',
      );
    await page.getByLabel('Tags').fill('quick, vegan');
    await page.getByRole('button', { name: 'Save recipe' }).click();

    await expect(
      page.getByRole('heading', { name: 'Weeknight dal' }),
    ).toBeVisible();
    // No photo: a drawing that suits the dish stands in for one.
    await expect(page.locator('[data-kind="stew"]')).toBeVisible();
    const ingredients = page.locator('section', {
      has: page.getByRole('heading', { name: 'Ingredients' }),
    });
    await expect(ingredients.getByText('200 g')).toBeVisible();

    // Doubling the servings doubles the amounts, in the method too.
    await page.getByRole('button', { name: 'More servings' }).click();
    await page.getByRole('button', { name: 'More servings' }).click();
    await expect(ingredients.getByText('400 g')).toBeVisible();
    await expect(ingredients.getByText('4 cloves')).toBeVisible();
    await expect(page.getByText('Rinse 400 g lentils.')).toBeVisible();
    await expect(
      page.locator('ol').getByText('2 tbsp', { exact: true }),
    ).toBeVisible();

    // Cook from the recipe page: tick ingredients and steps, start a timer.
    const screenOn = page.getByRole('switch', { name: /Keep screen on/ });
    await expect(screenOn).not.toBeChecked();
    await page.getByText('Keep screen on').click();
    await expect(screenOn).toBeChecked();
    await page.getByLabel(/red lentils/).check();
    await page.getByLabel('Step 1 done').check();
    await expect(page.getByText('1/2 done')).toBeVisible();
    await page.getByRole('button', { name: 'Start 20 minutes timer' }).click();
    await expect(
      page.getByRole('button', { name: /Step 2 timer/ }),
    ).toBeVisible();
    // Ticks survive a reload.
    await page.reload();
    await expect(page.getByLabel('Step 1 done')).toBeChecked();
    await expect(page.getByLabel(/red lentils/)).toBeChecked();
    await page.getByRole('button', { name: 'Clear ticks' }).click();
    await expect(page.getByLabel('Step 1 done')).not.toBeChecked();
  });

  test('finds recipes by ingredient and by filters', async ({ page }) => {
    await page.goto('/');
    await page.getByLabel('Search your recipes').fill('lentil');
    await expect(
      page.getByRole('link', { name: /Weeknight dal/ }),
    ).toBeVisible();
    await page.getByLabel('Search your recipes').fill('');
    // Filters: worked out from the recipe (dinner, beans & pulses) or its
    // tags (vegan), and combined.
    await page.getByRole('button', { name: 'Filter' }).click();
    await expect(
      page.getByRole('button', { name: 'Hide filters' }),
    ).toHaveAttribute('aria-expanded', 'true');
    const panel = page.getByRole('group', { name: 'Diet' });
    // The filters live in the address, so a tick lands a moment later.
    const vegan = panel.getByRole('checkbox', { name: /^Vegan/ });
    await vegan.click();
    await expect(vegan).toBeChecked();
    const beans = page
      .getByRole('group', { name: 'Main ingredient' })
      .getByRole('checkbox', { name: /^Beans & pulses/ });
    await beans.click();
    await expect(beans).toBeChecked();
    await page.getByRole('button', { name: /^Show \d+ recipes?$/ }).click();
    await expect(page.getByRole('group', { name: 'Diet' })).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: /Filter \(2 selected\)/ }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Remove filter: Vegan' }),
    ).toBeVisible();
    await expect(
      page.getByRole('status').getByText(/^1 recipe$/),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: /Weeknight dal/ }),
    ).toBeVisible();
  });

  test('edits a recipe and keeps a private note', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('link', { name: /Weeknight dal/ }).click();
    await page.getByRole('button', { name: 'Add a note' }).click();
    await page.getByLabel('My notes').fill('Add a squeeze of lime');
    await page.getByRole('button', { name: 'Save note' }).click();
    await expect(page.getByText('Add a squeeze of lime')).toBeVisible();

    await page.getByRole('button', { name: 'More actions' }).click();
    await page
      .getByRole('dialog', { name: 'More actions' })
      .getByRole('button', { name: 'Edit', exact: true })
      .click();
    await expect(page.getByLabel('Ingredients')).toHaveValue(
      /2 cloves garlic, crushed/,
    );
    await page.getByLabel('Title').fill('Weeknight red lentil dal');
    await page.getByRole('button', { name: 'Save recipe' }).click();
    await expect(
      page.getByRole('heading', { name: 'Weeknight red lentil dal' }),
    ).toBeVisible();
  });

  test('shares a recipe with someone who has no account', async ({
    page,
    browser,
  }) => {
    await page.goto('/');
    await page.getByRole('link', { name: /Weeknight red lentil dal/ }).click();
    await page.getByRole('button', { name: 'More actions' }).click();
    await page.getByRole('button', { name: 'Share', exact: true }).click();
    await page.getByRole('button', { name: 'Anyone with the link' }).click();
    const link = await page.getByLabel('Link').inputValue();
    expect(link).toMatch(/\/r\/[\w-]+$/);

    const stranger = await browser.newContext();
    const shared = await stranger.newPage();
    await shared.goto(link);
    await expect(
      shared.getByRole('heading', { name: 'Weeknight red lentil dal' }),
    ).toBeVisible();
    await expect(
      shared.getByText('200 g', { exact: true }).first(),
    ).toBeVisible();
    await shared.getByRole('link', { name: 'More servings' }).click();
    await expect(
      shared.getByText('300 g', { exact: true }).first(),
    ).toBeVisible();

    await page.getByRole('button', { name: /Stop sharing/ }).click();
    await shared.goto(link);
    await expect(
      shared.getByRole('heading', { name: 'Recipe not found' }),
    ).toBeVisible();
    await stranger.close();
  });

  test('offers the connector address and an Add to Claude link', async ({
    page,
  }) => {
    await page.goto('/settings');
    const origin = new URL(page.url()).origin;
    const card = page.locator('section', {
      has: page.getByRole('heading', { name: 'AI assistants' }),
    });
    await expect(card.getByText(`${origin}/mcp`)).toBeVisible();
    const add = card.getByRole('link', { name: 'Add to Claude' });
    const href = new URL((await add.getAttribute('href')) as string);
    expect(href.origin + href.pathname).toBe(
      'https://claude.ai/customize/connectors',
    );
    expect(href.searchParams.get('modal')).toBe('add-custom-connector');
    expect(href.searchParams.get('connectorUrl')).toBe(`${origin}/mcp`);
    await expect(card.getByText('Nothing connected yet.')).toBeVisible();

    // Scripts can still use a token made through the API.
    const created = await page.request.post('/api/tokens', {
      data: { scopes: ['recipes:read'] },
    });
    const { token } = (await created.json()) as { token: string };

    // The token works against the MCP endpoint.
    const res = await page.request.post('/mcp', {
      headers: {
        authorization: `Bearer ${token}`,
        accept: 'application/json, text/event-stream',
        'content-type': 'application/json',
      },
      data: { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} },
    });
    expect(res.ok()).toBe(true);
    const body = await res.json();
    expect(body.result.tools.map((t: { name: string }) => t.name)).toContain(
      'search_recipes',
    );
  });
});

test.describe('shared shopping list', () => {
  test('two people in one household see each other’s changes live', async ({
    browser,
  }) => {
    // Andrew (the admin from the first test) invites Sam.
    const andrewContext = await browser.newContext({ storageState: authFile });
    const andrew = await andrewContext.newPage();
    await andrew.goto('/settings');
    await andrew.getByRole('button', { name: 'Invite someone' }).click();
    const linkBox = andrew.locator('code', { hasText: '/join/' });
    await expect(linkBox).toHaveText(/\/join\/[\w-]+$/);
    const link = await linkBox.innerText();

    // Sam opens the link signed out, creates an account and is brought back.
    const samContext = await browser.newContext();
    const sam = await samContext.newPage();
    await sam.goto(new URL(link as string).pathname);
    await sam.getByRole('link', { name: 'Create an account' }).click();
    await sam.getByLabel('Name').fill('Sam');
    await sam.getByLabel('Email').fill('sam@example.com');
    await sam.getByLabel('Password').fill('correct horse battery');
    await sam.getByRole('button', { name: /Create/ }).click();
    await sam.getByRole('button', { name: /^Join / }).click();
    await expect(
      sam.getByRole('heading', { name: 'Shopping list' }),
    ).toBeVisible();

    // Andrew adds milk; it appears on Sam's phone without a reload.
    await andrew.goto('/list');
    await andrew.getByLabel('Add to list').fill('2 x milk');
    await andrew.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(andrew.getByText('Milk')).toBeVisible();
    await expect(
      sam.getByRole('checkbox', { name: 'Bought Milk' }),
    ).toBeVisible();

    // Adding "mouth wash" and then "Mouthwash" makes one line.
    await sam.getByLabel('Add to list').fill('mouth wash');
    await sam.getByRole('button', { name: 'Add', exact: true }).click();
    await sam.getByLabel('Add to list').fill('Mouthwash');
    await sam.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(
      andrew.getByRole('checkbox', { name: /^Bought mouth/i }),
    ).toHaveCount(1);

    // Sam ticks the milk off in the shop; it leaves Andrew's list too.
    // A ticked line leaves the list at once, so click rather than check().
    await sam.getByRole('checkbox', { name: 'Bought Milk' }).click();
    await expect(
      andrew.getByRole('checkbox', { name: 'Bought Milk' }),
    ).toHaveCount(0);
    await andrew.getByRole('button', { name: /Recently bought/ }).click();
    await expect(andrew.getByText('2 Milk')).toBeVisible();

    await andrewContext.close();
    await samContext.close();
  });

  test('adds a recipe’s ingredients to the list', async ({ browser }) => {
    const context = await browser.newContext({ storageState: authFile });
    const page = await context.newPage();
    await page.goto('/');
    await page.getByRole('link', { name: /dal/i }).first().click();
    await page.getByRole('button', { name: 'Add to shopping list' }).click();
    const dialog = page.getByRole('dialog', { name: 'Add to shopping list' });
    // Salt is "to taste", so it starts unticked.
    await expect(
      dialog.getByRole('checkbox', { name: /Salt/ }),
    ).not.toBeChecked();
    await dialog.getByRole('button', { name: /^Add \d+ items?$/ }).click();
    await dialog.getByRole('link', { name: 'View list' }).click();
    await expect(
      page.getByText('for Weeknight red lentil dal').first(),
    ).toBeVisible();
    await context.close();
  });
});

test.describe('meal plan', () => {
  test.use({ storageState: authFile });

  test('plans a recipe and shops for the week, skipping staples', async ({
    page,
  }) => {
    // Salt is something we always have.
    await page.goto('/pantry');
    const common = page.getByRole('region', { name: 'Common staples' });
    await common.getByRole('checkbox', { name: 'salt', exact: true }).check();
    await common.getByRole('button', { name: /^Save/ }).click();
    await expect(
      page.getByRole('region', { name: 'Staples' }).getByText('salt'),
    ).toBeVisible();

    // A recipe that's on nobody's list yet; plan it for today.
    const created = await page.request.post('/api/recipes', {
      headers: { origin: new URL(page.url()).origin },
      data: {
        title: 'Tomato spaghetti',
        servings: 2,
        ingredients: [
          '200 g spaghetti',
          '400 g chopped tomatoes',
          'Salt, to taste',
        ],
      },
    });
    expect(created.ok()).toBe(true);
    // Plan it for this week from the recipes list, in picking mode.
    await page.goto('/plan');
    await page
      .getByRole('link', { name: /Pick meals from your recipe book/ })
      .click();
    await expect(page.getByText("Pick this week's meals")).toBeVisible();
    const card = page.getByRole('button', { name: /Tomato spaghetti/ });
    await card.click();
    await expect(card).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'Done' }).click();
    // Out of picking mode, cards open recipes again.
    await expect(
      page.getByRole('link', { name: /Tomato spaghetti/ }),
    ).toBeVisible();
    await page.getByRole('link', { name: /meals? this week/ }).click();
    await expect(
      page.getByRole('heading', { name: 'This week' }),
    ).toBeVisible();
    await expect(
      page
        .getByRole('list', { name: 'Meals' })
        .getByRole('button', { name: /Tomato spaghetti/ }),
    ).toBeVisible();

    // Shop for the week: salt is "probably got", so it isn't ticked.
    await page.getByRole('button', { name: /^Shop for \d+ meals?$/ }).click();
    const shop = page.getByRole('dialog', { name: 'Shop for these meals' });
    const probably = shop.getByRole('region', { name: 'Probably got' });
    await expect(probably.getByText('You always have this')).toBeVisible();
    await expect(probably.getByRole('checkbox')).not.toBeChecked();
    const toBuy = shop.getByRole('region', { name: 'To buy' });
    await expect(
      toBuy.getByRole('checkbox', { name: /Spaghetti/ }),
    ).toBeChecked();
    await shop.getByRole('button', { name: /^Add \d+ to list$/ }).click();
    await shop.getByRole('link', { name: 'View list' }).click();
    await expect(
      page.getByRole('checkbox', { name: 'Bought Spaghetti' }),
    ).toBeVisible();
    await expect(
      page.getByRole('checkbox', { name: 'Bought Salt' }),
    ).toHaveCount(0);

    // Cooking it from the plan logs it on the recipe.
    await page.goto('/plan');
    await page
      .getByRole('list', { name: 'Meals' })
      .getByRole('button', { name: /Tomato spaghetti/ })
      .click();
    await page.getByRole('button', { name: 'Mark as cooked' }).click();
    await expect(
      page.getByRole('list', { name: 'Meals' }).getByText(/· Cooked$/),
    ).toBeVisible();
  });
});

test.describe('connecting an AI app', () => {
  test.use({ storageState: authFile });

  test('an app signs in through the consent screen and gets a working token', async ({
    page,
  }) => {
    await page.goto('/');
    const callback = `${new URL(page.url()).origin}/callback-test`;

    // The app finds the sign-in server from /mcp and registers itself.
    const unauth = await page.request.post('/mcp', {
      data: {},
      failOnStatusCode: false,
    });
    expect(unauth.status()).toBe(401);
    expect(unauth.headers()['www-authenticate']).toContain(
      'resource_metadata=',
    );
    const registered = await page.request.post('/oauth/register', {
      data: { client_name: 'Test AI', redirect_uris: [callback] },
    });
    const clientId = (await registered.json()).client_id as string;

    const verifier = 'v'.repeat(64);
    const challenge = createHash('sha256').update(verifier).digest('base64url');

    // The person is sent to openCook, sees the consent screen and allows
    // everything except changing the meal plan.
    await page.goto(
      `/oauth/authorize?${new URLSearchParams({
        response_type: 'code',
        client_id: clientId,
        redirect_uri: callback,
        code_challenge: challenge,
        code_challenge_method: 'S256',
        state: 'abc',
        scope: 'recipes:read lists:read plan:write',
      })}`,
    );
    await expect(
      page.getByRole('heading', { name: 'Connect Test AI?' }),
    ).toBeVisible();
    await page
      .getByRole('checkbox', { name: 'Plan, move and remove meals' })
      .uncheck();
    await page.getByRole('button', { name: 'Allow' }).click();
    await page.waitForURL(/\/callback-test\?/);
    const back = new URL(page.url());
    expect(back.searchParams.get('state')).toBe('abc');

    // The app swaps the code for tokens and uses them.
    const tokenRes = await page.request.post('/oauth/token', {
      form: {
        grant_type: 'authorization_code',
        code: back.searchParams.get('code') as string,
        code_verifier: verifier,
        client_id: clientId,
        redirect_uri: callback,
      },
    });
    const tokens = await tokenRes.json();
    expect(tokens.scope).toBe('recipes:read lists:read');
    const tools = await page.request.post('/mcp', {
      headers: {
        authorization: `Bearer ${tokens.access_token}`,
        accept: 'application/json, text/event-stream',
      },
      data: { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} },
    });
    const names = (await tools.json()).result.tools.map(
      (t: { name: string }) => t.name,
    );
    expect(names).toContain('get_shopping_list');
    expect(names).not.toContain('add_to_meal_plan');

    // It shows in Settings and can be disconnected.
    await page.goto('/settings');
    await expect(page.getByText('Test AI')).toBeVisible();
    await page.getByRole('button', { name: 'Disconnect' }).click();
    await expect(page.getByText('Test AI')).toHaveCount(0);
  });
});

test.describe('shopping by section', () => {
  test.use({ storageState: authFile });

  test('orders sections like the shop and walks through them', async ({
    page,
  }) => {
    await page.goto('/list');
    // A named list of its own, so earlier tests' items don't get in the way.
    const created = await page.request.post('/api/lists', {
      headers: { origin: new URL(page.url()).origin },
      data: { name: 'Saturday shop' },
    });
    const { id } = await created.json();
    await page.request.post(`/api/lists/${id}/items`, {
      headers: { origin: new URL(page.url()).origin },
      data: {
        items: ['2 x milk', 'sourdough', 'apples', 'cherry vine tomatoes'],
      },
    });

    // Our shop has the bakery first.
    await page.goto(`/list/${id}`);
    await page.getByRole('button', { name: 'Section order' }).click();
    const sheet = page.getByRole('dialog', { name: 'Section order' });
    for (let i = 0; i < 4; i++) {
      await sheet.getByRole('button', { name: 'Move Bakery up' }).click();
    }
    await sheet.getByRole('button', { name: 'Save order' }).click();
    await expect(page.getByRole('region').first()).toHaveAccessibleName(
      'Bakery',
    );

    await page.getByRole('link', { name: 'Start shopping' }).click();
    await expect(page.getByRole('heading', { name: /^Bakery/ })).toBeVisible();
    await page.getByRole('button', { name: 'Got Sourdough' }).click();
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(
      page.getByRole('button', { name: 'Got Sourdough' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Got Sourdough' }).click();

    // The bakery's done, so fruit & veg comes up; new items were sorted into it.
    await expect(
      page.getByRole('heading', { name: /^Fruit & veg/ }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Got Apples' }).click();
    await page
      .getByRole('button', { name: 'Got Cherry vine tomatoes' })
      .click();
    await expect(
      page.getByRole('heading', { name: /^Dairy & eggs/ }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Got Milk' }).click();
    await expect(page.getByRole('heading', { name: 'All done' })).toBeVisible();
  });
});
