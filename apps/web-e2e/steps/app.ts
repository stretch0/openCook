import { createHash, randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { type APIRequestContext, type Page, expect } from '@playwright/test';
import {
  Given,
  Then,
  When,
  type World,
  api,
  createRecipe,
  newCook,
  signUp,
  unique,
} from './fixtures';

// ---- Setting up ----

Given('nobody has an account yet', async ({ page }) => {
  const res = await page.request.get('/api/instance');
  expect(((await res.json()) as { needsSetup: boolean }).needsSetup).toBe(true);
});

When('I open openCook', async ({ page }) => {
  await page.goto('/');
});

Then("I'm asked to set up openCook", async ({ page }) => {
  await expect(
    page.getByRole('heading', { name: 'Set up openCook' }),
  ).toBeVisible();
});

When('I create the admin account', async ({ page }) => {
  await page.getByLabel('Name').fill('Ada Cook');
  await page.getByLabel('Email').fill('ada@example.com');
  await page.getByLabel('Password').fill('correct horse battery');
  await page.getByRole('button', { name: 'Create admin account' }).click();
});

Then('I see my empty recipe book', async ({ page }) => {
  await expect(page.getByRole('heading', { name: 'Recipes' })).toBeVisible();
  await expect(page.getByText('Your recipe book is empty')).toBeVisible();
});

// ---- AI assistants ----

const assistants = (page: Page) =>
  page.locator('section', {
    has: page.getByRole('heading', { name: 'AI assistants' }),
  });

Then(
  'I see the assistant address for this openCook',
  async ({ page, origin }) => {
    await expect(assistants(page).getByText(`${origin}/mcp`)).toBeVisible();
  },
);

Then(
  /^"Add to Claude" opens Claude's add-connector screen with that address$/,
  async ({ page, origin }) => {
    const add = assistants(page).getByRole('link', { name: 'Add to Claude' });
    const href = new URL((await add.getAttribute('href')) as string);
    expect(href.origin + href.pathname).toBe(
      'https://claude.ai/customize/connectors',
    );
    expect(href.searchParams.get('modal')).toBe('add-custom-connector');
    expect(href.searchParams.get('connectorUrl')).toBe(`${origin}/mcp`);
  },
);

// Touch emulation: what phones report to `(hover: none) and (pointer: coarse)`.
Given("I'm using a phone", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 900 });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setTouchEmulationEnabled', {
    enabled: true,
    maxTouchPoints: 5,
  });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (text: string) => {
          (window as { __copied?: string }).__copied = text;
        },
      },
    });
  });
});

Then(
  "I'm told to add assistants on the web or a computer",
  async ({ page }) => {
    await expect(
      assistants(page).getByText(/add connectors on the web or a computer/),
    ).toBeVisible();
    await expect(
      assistants(page).getByRole('link', { name: 'Add to Claude' }),
    ).toHaveCount(0);
  },
);

Then(
  "copying the link for Claude copies Claude's add-connector screen with the assistant address",
  async ({ page, origin }) => {
    await assistants(page)
      .getByRole('button', { name: 'Copy link for Claude' })
      .click();
    await expect(
      assistants(page).getByRole('button', { name: 'Link copied' }),
    ).toBeVisible();
    const copied = await page.evaluate(
      () => (window as { __copied?: string }).__copied,
    );
    const link = new URL(copied as string);
    expect(link.origin + link.pathname).toBe(
      'https://claude.ai/customize/connectors',
    );
    expect(link.searchParams.get('connectorUrl')).toBe(`${origin}/mcp`);
  },
);

Then("I'm told nothing is connected yet", async ({ page }) => {
  await expect(
    assistants(page).getByText('Nothing connected yet.'),
  ).toBeVisible();
});

/** The MCP tools a token may use. */
async function tools(request: APIRequestContext, token: string) {
  const res = await request.post('/mcp', {
    headers: {
      authorization: `Bearer ${token}`,
      accept: 'application/json, text/event-stream',
      'content-type': 'application/json',
    },
    data: { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} },
  });
  expect(res.ok()).toBe(true);
  return (
    (await res.json()) as { result: { tools: { name: string }[] } }
  ).result.tools.map((t) => t.name);
}

/** An app registers, and sends the cook to the consent screen. */
async function asksToConnect(
  page: Page,
  origin: string,
  world: World,
  name: string,
  scope: string,
) {
  const callback = `${origin}/callback-test`;
  const unauth = await page.request.post('/mcp', {
    data: {},
    failOnStatusCode: false,
  });
  expect(unauth.status()).toBe(401);
  expect(unauth.headers()['www-authenticate']).toContain('resource_metadata=');
  const registered = await page.request.post('/oauth/register', {
    data: { client_name: name, redirect_uris: [callback] },
  });
  const clientId = ((await registered.json()) as { client_id: string })
    .client_id;
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  await page.goto(
    `/oauth/authorize?${new URLSearchParams({
      response_type: 'code',
      client_id: clientId,
      redirect_uri: callback,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      state: 'abc',
      scope,
    })}`,
  );
  await expect(
    page.getByRole('heading', { name: `Connect ${name}?` }),
  ).toBeVisible();
  world.notes.set('oauth', { clientId, verifier, callback });
}

/** The cook allows it; the app swaps the code for a token. */
async function allow(page: Page, world: World, except?: string) {
  if (except) await page.getByRole('checkbox', { name: except }).uncheck();
  await page.getByRole('button', { name: 'Allow' }).click();
  await page.waitForURL(/\/callback-test\?/);
  const back = new URL(page.url());
  expect(back.searchParams.get('state')).toBe('abc');
  const { clientId, verifier, callback } = world.notes.get('oauth') as {
    clientId: string;
    verifier: string;
    callback: string;
  };
  const res = await page.request.post('/oauth/token', {
    form: {
      grant_type: 'authorization_code',
      code: back.searchParams.get('code') as string,
      code_verifier: verifier,
      client_id: clientId,
      redirect_uri: callback,
    },
  });
  world.notes.set(
    'token',
    ((await res.json()) as { access_token: string }).access_token,
  );
}

Given(
  'an assistant {string} asks to read recipes and lists and change the plan',
  async ({ page, origin, world }, name: string) =>
    asksToConnect(
      page,
      origin,
      world,
      name,
      'recipes:read lists:read plan:write',
    ),
);

When(
  'I allow it everything except {string}',
  async ({ page, world }, except: string) => allow(page, world, except),
);

Given(
  "I've connected an assistant {string}",
  async ({ page, origin, world }, name: string) => {
    await asksToConnect(page, origin, world, name, 'recipes:read');
    await allow(page, world);
  },
);

Then(
  '{string} can read my shopping list',
  async ({ page, world }, _app: string) => {
    expect(
      await tools(page.request, world.notes.get('token') as string),
    ).toContain('get_shopping_list');
  },
);

Then(
  "{string} can't add to my meal plan",
  async ({ page, world }, _app: string) => {
    expect(
      await tools(page.request, world.notes.get('token') as string),
    ).not.toContain('add_to_meal_plan');
  },
);

When('I disconnect {string} in Settings', async ({ page }, name: string) => {
  await page.goto('/settings');
  await expect(page.getByText(name)).toBeVisible();
  await page.getByRole('button', { name: 'Disconnect' }).click();
});

Then("{string} isn't listed any more", async ({ page }, name: string) => {
  await expect(page.getByText(name)).toHaveCount(0);
});

When(
  'I make an API token that can read recipes',
  async ({ page, origin, world }) => {
    const { token } = await api<{ token: string }>(
      page.request,
      origin,
      'POST',
      '/api/tokens',
      { scopes: ['recipes:read'] },
    );
    world.notes.set('token', token);
  },
);

Then('the token can search my recipes', async ({ page, world }) => {
  expect(
    await tools(page.request, world.notes.get('token') as string),
  ).toContain('search_recipes');
});

// ---- Offline ----

type Line = {
  id: string;
  name: string;
  quantity: number | null;
  note: string | null;
};
type List = { items: Line[]; recentlyBought: Line[] };

/** The list as the server has it, asked from outside the (offline) browser. */
async function serverList(world: World) {
  const request = world.notes.get('server') as APIRequestContext;
  const res = await request.get('/api/lists/ongoing');
  expect(res.ok()).toBe(true);
  return (await res.json()) as List;
}

Given(
  "I've opened the list once, so the app is kept for offline use",
  async ({ page, playwright, baseURL, world }) => {
    // The same account from elsewhere: a partner's phone, and our view of
    // what the server has.
    const server = await playwright.request.newContext({
      baseURL,
      storageState: await page.context().storageState(),
    });
    world.notes.set('server', server);
    world.cleanup.push(() => server.dispose());
    await page.goto('/list');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await expect(
      page.getByRole('button', { name: /^Edit / }).first(),
    ).toBeVisible();
  },
);

const status = (page: Page) =>
  page.getByRole('status').filter({ hasText: /Offline/ });
/** A line still on the list (each has its own Edit button). */
const bought = (page: Page, name: string) =>
  page.getByRole('button', { name: `Edit ${name}` });
const got = (page: Page, name: string) =>
  page.getByRole('checkbox', { name: `Got ${name}` });

When('I lose signal', async ({ page }) => {
  await page.context().setOffline(true);
  await expect(status(page)).toHaveText('Offline');
});

When(
  /^I add "(.+)", tick off "(.+)", note "(.+)" on "(.+)" and remove "(.+)"$/,
  async (
    { page },
    entry: string,
    tick: string,
    note: string,
    edit: string,
    remove: string,
  ) => {
    await page.getByLabel('Add to list').fill(entry);
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    // Ticked in shopping mode; bought when the shop is finished.
    await page.getByRole('link', { name: 'Shop', exact: true }).click();
    await got(page, tick).check();
    await page.getByRole('button', { name: /^Finish shop/ }).click();
    await expect(bought(page, tick)).toHaveCount(0);
    await page.getByRole('button', { name: `Edit ${edit}` }).click();
    await page.getByLabel('Note').fill(note);
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText(`· ${note}`)).toBeVisible();
    await page.getByRole('button', { name: `Edit ${remove}` }).click();
    await page.getByRole('button', { name: 'Remove from list' }).click();
  },
);

Then("I'm told {string}", async ({ page }, text: string) => {
  await expect(status(page)).toContainText(text);
});

Then('the list still shows my changes', async ({ page }) => {
  await expect(bought(page, 'Milk')).toBeVisible();
  await expect(bought(page, 'Bread')).toHaveCount(0);
  await expect(bought(page, 'Jam')).toHaveCount(0);
  await expect(page.getByText('· salted')).toBeVisible();
});

Then("the server hasn't had them yet", async ({ world }) => {
  expect((await serverList(world)).items.map((i) => i.name).sort()).toEqual([
    'Bread',
    'Butter',
    'Jam',
  ]);
});

When("I'm back online", async ({ page }) => {
  await page.context().setOffline(false);
  await expect(page.getByText(/waiting to sync|Offline/)).toHaveCount(0);
});

Then('the server has each change once', async ({ world }) => {
  await expect
    .poll(async () => {
      const list = await serverList(world);
      return {
        items: list.items
          .map((i) => [i.name, i.quantity, i.note])
          .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
        bought: list.recentlyBought.map((i) => i.name).sort(),
      };
    })
    .toEqual({
      items: [
        ['Butter', null, 'salted'],
        ['Milk', 2, null],
      ],
      bought: ['Bread'],
    });
});

Then('the list shows {string} once', async ({ page }, name: string) => {
  await page.reload();
  await expect(bought(page, name)).toHaveCount(1);
});

When('I tick off {string} and put it back', async ({ page }, name: string) => {
  await page.getByRole('link', { name: 'Shop', exact: true }).click();
  await got(page, name).check();
  await got(page, name).uncheck();
  await page.getByRole('link', { name: 'List' }).click();
  await expect(bought(page, name)).toBeVisible();
});

When(
  'someone else in my household buys {string}',
  async ({ world }, name: string) => {
    const line = (await serverList(world)).items.find((i) => i.name === name);
    const server = world.notes.get('server') as APIRequestContext;
    const res = await server.post('/api/lists/ongoing/check', {
      data: { ids: [line?.id], checked: true },
    });
    expect(res.ok()).toBe(true);
  },
);

Then(
  'the server has {string} as bought',
  async ({ page, world }, name: string) => {
    await expect(page.getByText(/waiting to sync|Offline/)).toHaveCount(0);
    await expect
      .poll(async () =>
        (await serverList(world)).recentlyBought.map((i) => i.name),
      )
      .toContain(name);
    await page.reload();
    await expect(bought(page, name)).toHaveCount(0);
  },
);

Given(
  "I've seen my recipes, so they're kept on the device",
  async ({ page, world }) => {
    await page.goto('/');
    for (const title of world.recipes.keys()) {
      await expect(
        page.getByRole('link', { name: new RegExp(title) }),
      ).toBeVisible();
    }
    // (Saving is throttled by a second.)
    await expect(async () => {
      const saved = await page.evaluate(() =>
        localStorage.getItem('opencook:cache'),
      );
      for (const title of world.recipes.keys()) expect(saved).toContain(title);
    }).toPass();
  },
);

Given(
  'meanwhile I add a recipe {string} elsewhere',
  async ({ page, origin }, title: string) => {
    await createRecipe(page.request, origin, {
      title,
      ingredients: ['1 onion'],
    });
  },
);

When(
  'I open openCook while the server is slow to answer',
  async ({ page, world }) => {
    let release: () => void = () => undefined;
    const held = new Promise<void>((r) => (release = r));
    world.notes.set('release', release);
    // What's being checked is the saved copy, not the service worker's:
    // and a page can't hold back requests the service worker makes.
    await page.evaluate(async () => {
      for (const r of await navigator.serviceWorker.getRegistrations()) {
        await r.unregister();
      }
    });
    await page.route('**/api/**', async (route) => {
      await held;
      await route.continue();
    });
    await page.reload();
  },
);

Then(
  'I see the recipe {string} in the list straight away',
  async ({ page }, title: string) => {
    await expect(
      page.getByRole('link', { name: new RegExp(title) }),
    ).toBeVisible();
    await expect(page.getByText('Loading…')).toHaveCount(0);
  },
);

When('the server answers', async ({ world }) => {
  (world.notes.get('release') as () => void)();
});

When('I sign out', async ({ page }) => {
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login/);
});

Then('nothing of mine is kept on the device', async ({ page }) => {
  expect(
    await page.evaluate(() => [
      localStorage.getItem('opencook:cache-owner'),
      localStorage.getItem('opencook:cache') ?? '',
    ]),
  ).toEqual([null, expect.not.stringContaining('"me"')]);
});

// ---- Export and import ----

Given(
  'a cook {string} with a recipe {string} and the note {string}',
  async (
    { browser, origin, world },
    name: string,
    title: string,
    note: string,
  ) => {
    const cook = await newCook(browser, origin, name);
    world.others.set(name, cook);
    const { id } = await api<{ id: string }>(
      cook.context.request,
      origin,
      'POST',
      '/api/recipes',
      {
        title,
        servings: 3,
        tags: ['soup'],
        sourceUrl: 'https://example.com/soup',
        ingredients: ['1 kg carrots', '1 litre stock'],
        steps: [{ text: 'Simmer for 25 minutes.', timerSeconds: 1500 }],
      },
    );
    await api(cook.context.request, origin, 'PUT', `/api/recipes/${id}/note`, {
      text: note,
    });
  },
);

Given(
  /^(\w+) has downloaded their recipes$/,
  async ({ world }, name: string) => {
    const cook = world.others.get(name);
    if (!cook) throw new Error(`No cook ${name}`);
    await cook.page.goto('/settings');
    const downloading = cook.page.waitForEvent('download');
    await cook.page.getByRole('link', { name: 'Download my recipes' }).click();
    const download = await downloading;
    expect(download.suggestedFilename()).toMatch(/^opencook-recipes-.*\.zip$/);
    world.notes.set(`file:${name}`, await download.path());
  },
);

const finished = (page: Page) =>
  page.getByRole('dialog', { name: 'Import finished' });

async function importFile(page: Page, file: string) {
  await page.goto('/settings');
  await page.getByLabel('Import recipes').setInputFiles(file);
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(finished(page)).toBeVisible();
}

When(/^I import (\w+)'s file$/, async ({ page, world }, name: string) =>
  importFile(page, world.notes.get(`file:${name}`) as string),
);
Given(/^I've imported (\w+)'s file$/, async ({ page, world }, name: string) => {
  await importFile(page, world.notes.get(`file:${name}`) as string);
  await finished(page).getByRole('button', { name: 'Done' }).click();
});

When('I import the sample Paprika export', async ({ page }) =>
  importFile(
    page,
    resolve(
      __dirname,
      '../../../libs/recipe-import/src/fixtures/sample.paprikarecipes',
    ),
  ),
);

Then(
  /^I'm told (\d+) recipes? (?:was|were) imported from an? "(.+)"$/,
  async ({ page }, count: string | number, from: string) => {
    const n = String(count);
    await expect(
      finished(page).getByText(`${n} recipe${n === '1' ? '' : 's'}`),
    ).toBeVisible();
    await expect(finished(page).getByText(from)).toBeVisible();
  },
);

Then(
  'I have the recipe {string} with the note {string}',
  async ({ page }, title: string, note: string) => {
    await page.goto('/');
    await page
      .getByRole('link', { name: new RegExp(title) })
      .first()
      .click();
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
    await expect(page.getByText(note)).toBeVisible();
  },
);

Then(
  /^I'm told (\d+) was skipped as I already have it$/,
  async ({ page }, count: string | number) => {
    await expect(
      finished(page).getByText('skipped as you already have them'),
    ).toContainText(String(count));
  },
);

// ---- The design system ----

When('I open the design system from Settings', async ({ page }) => {
  await page.goto('/settings');
  await page.getByRole('link', { name: 'See the design system' }).click();
  await expect(
    page.getByRole('heading', { name: 'Design system' }),
  ).toBeVisible();
});

Then('I see the palette, the roles and the components', async ({ page }) => {
  for (const name of ['Palette', 'Roles', 'Components']) {
    await expect(page.getByRole('heading', { name })).toBeVisible();
  }
});

Then('each component is shown in light and in dark', async ({ page }) => {
  await expect(page.locator('[data-theme="dark"]').first()).toBeVisible();
  await expect(
    page.getByRole('switch', { name: /Keep screen on/ }),
  ).toHaveCount(2);
});

Then('a sheet opens and closes from it', async ({ page }) => {
  await page.getByRole('button', { name: 'Open a sheet' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

// ---- Accessibility ----

Given(
  'I am signed in as a new cook with a week planned',
  async ({ page, origin, world }) => {
    const name = unique('Cook');
    const { id } = await signUp(page.request, origin, name);
    world.me = { name, id };
    const dal = await createRecipe(page.request, origin, {
      title: 'Weeknight dal',
      servings: 2,
      tags: ['vegan'],
      ingredients: [
        '200 g red lentils',
        '2 cloves garlic, crushed',
        'Salt, to taste',
      ],
      steps: ['Rinse the lentils.', 'Simmer for 20 minutes.'],
    });
    world.recipes.set('Weeknight dal', {
      id: dal.id,
      servings: 2,
      title: 'Weeknight dal',
    });
    await api(page.request, origin, 'POST', '/api/plan', { recipeId: dal.id });
    await api(page.request, origin, 'POST', '/api/lists/ongoing/items', {
      items: ['2 x milk', 'sourdough', 'apples'],
    });
  },
);

Given(/^I use the (light|dark) theme$/, async ({ page }, theme: string) => {
  await page.emulateMedia({ colorScheme: theme as 'light' | 'dark' });
});

const SCREENS: Record<string, (w: World) => string> = {
  'my recipes': () => '/',
  'a recipe': (w) => `/recipes/${[...w.recipes.values()][0]?.id}`,
  "this week's plan": () => '/plan',
  'the shopping list': () => '/list',
  // Shopping happens on the list now; the old address still leads there.
  'shopping mode': () => '/list/shop',
  Settings: () => '/settings',
  Discover: () => '/discover',
  'the sign-in page': () => '/login',
};

When(
  new RegExp(`^I open (${Object.keys(SCREENS).join('|')})$`),
  async ({ page, world }, screen: string) => {
    await page.goto(SCREENS[screen](world));
    await expect(page.getByRole('heading').first()).toBeVisible();
    // Let what loads after the first paint (lists, counts) arrive too.
    await expect(page.getByText('Loading…')).toHaveCount(0);
  },
);

Then('axe finds no accessibility problems', async ({ page }) => {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(
    violations.map((v) => ({
      rule: v.id,
      impact: v.impact,
      help: v.help,
      where: v.nodes.slice(0, 3).map((n) => n.target.join(' ')),
    })),
  ).toEqual([]);
});
