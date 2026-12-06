import { type Browser, type Page, expect } from '@playwright/test';
import { Given, Then, When, type World, quoted } from './fixtures';

const ingredients = (page: Page) =>
  page.getByRole('region', { name: 'Ingredients' }).or(
    page.locator('section', {
      has: page.getByRole('heading', { name: 'Ingredients' }),
    }),
  );
const method = (page: Page) => page.getByRole('region', { name: 'Method' });

// ---- Writing ----

When(
  'I write a recipe {string} for {int} with ingredients:',
  async ({ page }, title: string, servings: number, lines: string) => {
    await page.goto('/recipes/new');
    await page.getByLabel('Title').fill(title);
    await page.getByLabel('Serves').fill(String(servings));
    await page.getByLabel('Ingredients').fill(lines.trim());
  },
);

When('the method:', async ({ page }, lines: string) => {
  await page.getByLabel('Method').fill(lines.trim());
});

When('I save the recipe', async ({ page }) => {
  await page.getByRole('button', { name: 'Save recipe' }).click();
});

Then('the ingredients show {string}', async ({ page }, text: string) => {
  await expect(ingredients(page).getByText(text).first()).toBeVisible();
});

Then('I see a drawing of a stew', async ({ page }) => {
  await expect(page.locator('[data-kind="stew"]')).toBeVisible();
});

// ---- Scaling ----

/** Presses More servings until the recipe is for `wanted` people. */
async function makeFor(page: Page, world: World, wanted: number) {
  const title = world.notes.get('recipe') as string;
  const from = world.recipes.get(title)?.servings ?? 4;
  for (let n = from; n < wanted; n++) {
    await page.getByRole('button', { name: 'More servings' }).click();
  }
  for (let n = from; n > wanted; n--) {
    await page.getByRole('button', { name: 'Fewer servings' }).click();
  }
}

When('I make it for {int}', async ({ page, world }, wanted: number) => {
  await makeFor(page, world, wanted);
});

Then('the method says {string}', async ({ page }, text: string) => {
  await expect(method(page).getByText(text)).toBeVisible();
});

Then('the method shows {string}', async ({ page }, text: string) => {
  await expect(
    method(page).getByText(text, { exact: true }).first(),
  ).toBeVisible();
});

// ---- Editing and notes ----

When(
  "I choose {string} from the recipe's actions",
  async ({ page }, action: string) => {
    await page.getByRole('button', { name: 'More actions' }).click();
    await page
      .getByRole('dialog', { name: 'More actions' })
      .getByRole('button', { name: action, exact: true })
      .click();
  },
);

Then('the ingredients still say {string}', async ({ page }, line: string) => {
  await expect(page.getByLabel('Ingredients')).toHaveValue(
    new RegExp(line.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')),
  );
});

When('I rename it to {string} and save', async ({ page }, title: string) => {
  await page.getByLabel('Title').fill(title);
  await page.getByRole('button', { name: 'Save recipe' }).click();
});

When('I add the note {string}', async ({ page }, text: string) => {
  await page.getByRole('button', { name: 'Add a note' }).click();
  await page.getByLabel('My notes').fill(text);
  await page.getByRole('button', { name: 'Save note' }).click();
});

Then('I see the note {string}', async ({ page }, text: string) => {
  await expect(page.getByText(text)).toBeVisible();
});

// ---- Cooking ----

const screenSwitch = (page: Page, name: string) =>
  page.getByRole('switch', { name: new RegExp(name) });

Then('{string} is off', async ({ page }, name: string) => {
  await expect(screenSwitch(page, name)).not.toBeChecked();
});

Then('{string} is on', async ({ page }, name: string) => {
  await expect(screenSwitch(page, name)).toBeChecked();
});

When('I turn on {string}', async ({ page }, name: string) => {
  await page.getByText(name).click();
});

When('I tick off the ingredient {string}', async ({ page }, name: string) => {
  await page.getByLabel(new RegExp(name)).check();
});

When('I tick off step {int}', async ({ page }, n: number) => {
  await page.getByLabel(`Step ${n} done`).check();
});

Then(
  'the ingredient {string} is ticked off',
  async ({ page }, name: string) => {
    await expect(page.getByLabel(new RegExp(name))).toBeChecked();
  },
);

Then('step {int} is ticked off', async ({ page }, n: number) => {
  await expect(page.getByLabel(`Step ${n} done`)).toBeChecked();
});

Then('step {int} is not ticked off', async ({ page }, n: number) => {
  await expect(page.getByLabel(`Step ${n} done`)).not.toBeChecked();
});

When('I clear the ticks', async ({ page }) => {
  await page.getByRole('button', { name: 'Clear ticks' }).click();
});

When('I start the {string} timer', async ({ page }, time: string) => {
  await page.getByRole('button', { name: `Start ${time} timer` }).click();
});

// Browsers differ on what a page that never asked sees (headless Chromium
// says "denied"), so say it plainly.
Given("I haven't been asked about notifications", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Notification, 'permission', { get: () => 'default' });
  });
  await page.reload();
});

Then(
  "I'm offered to have it ring when the screen is locked",
  async ({ page }) => {
    await expect(
      page.getByRole('button', { name: 'Ring when locked' }),
    ).toBeVisible();
  },
);

Given("I'm on an Android phone", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'userAgent', {
      get: () =>
        'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
    });
  });
  await page.reload();
});

Then(
  "step {int} offers a {int} minute timer on the phone's clock, named after the recipe",
  async ({ page, world }, n: number, minutes: number) => {
    const link = page
      .getByRole('listitem')
      .filter({ has: page.getByText(/simmer/i) })
      .getByRole('link', { name: 'On phone clock' });
    const href = (await link.getAttribute('href')) as string;
    expect(href).toContain('action=android.intent.action.SET_TIMER');
    expect(href).toContain(`LENGTH=${minutes * 60};`);
    const title = [...world.recipes.keys()].at(-1) as string;
    expect(href).toContain(
      `MESSAGE=${encodeURIComponent(`${title}, step ${n}`)};`,
    );
  },
);

Then('a timer for step {int} is running', async ({ page }, n: number) => {
  await expect(
    page.getByRole('button', { name: new RegExp(`Step ${n} timer`) }),
  ).toBeVisible();
});

// ---- Finding ----

When('I search my recipes for {string}', async ({ page }, text: string) => {
  await page.goto('/');
  await page.getByLabel('Search your recipes').fill(text);
});

/** I filter by "Vegan" under "Diet" and "Beans & pulses" under "Main ingredient" */
When(/^I filter by (.+)$/, async ({ page }, phrase: string) => {
  const values = quoted(phrase);
  await page.goto('/');
  await page.getByRole('button', { name: 'Filter' }).click();
  const sheet = page.getByRole('dialog', { name: 'Filter recipes' });
  for (let i = 0; i < values.length; i += 2) {
    const box = sheet
      .getByRole('group', { name: values[i + 1] })
      .getByRole('checkbox', { name: new RegExp(`^${values[i]}`) });
    // The filters live in the address, so a tick lands a moment later.
    await box.click();
    await expect(box).toBeChecked();
  }
  await sheet.getByRole('button', { name: /^Show \d+ recipes?$/ }).click();
  await expect(sheet).toHaveCount(0);
});

Then('the Filter button says {string}', async ({ page }, text: string) => {
  await expect(
    page.getByRole('button', { name: new RegExp(`Filter.*${text}`) }),
  ).toBeVisible();
});

When('I remove the filter {string}', async ({ page }, name: string) => {
  await page.getByRole('button', { name: `Remove filter: ${name}` }).click();
});

// ---- Sharing ----

async function share(page: Page, world: World, title: string) {
  await page.goto(`/recipes/${world.recipes.get(title)?.id}`);
  world.notes.set('recipe', title);
  await page.getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('button', { name: 'Share', exact: true }).click();
  await page.getByRole('button', { name: 'Anyone with the link' }).click();
  const link = await page.getByLabel('Link').inputValue();
  expect(link).toMatch(/\/r\/[\w-]+$/);
  world.notes.set('link', link);
}

When(
  'I share {string} with anyone who has the link',
  async ({ page, world }, title: string) => share(page, world, title),
);
Given(
  "I've shared {string} with anyone who has the link",
  async ({ page, world }, title: string) => share(page, world, title),
);

When('I stop sharing it', async ({ page }) => {
  await page.getByRole('button', { name: /Stop sharing/ }).click();
});

async function openAsStranger(browser: Browser, world: World, link: string) {
  let stranger = world.notes.get('stranger') as Page | undefined;
  if (!stranger) {
    const context = await browser.newContext();
    world.cleanup.push(() => context.close());
    stranger = await context.newPage();
    world.notes.set('stranger', stranger);
  }
  await stranger.goto(link);
}

When('someone without an account opens the link', async ({ browser, world }) =>
  openAsStranger(browser, world, world.notes.get('link') as string),
);

/** The recipe just saved, at its public address, whether or not it's shared. */
When(
  'someone without an account opens its link',
  async ({ page, browser, world }) => {
    await page.waitForURL(
      (url) =>
        /^\/recipes\/[\w-]+$/.test(url.pathname) &&
        !url.pathname.endsWith('/new'),
    );
    const id = new URL(page.url()).pathname.split('/').pop();
    await openAsStranger(browser, world, new URL(`/r/${id}`, page.url()).href);
  },
);

Given(
  "I've chosen {string} for new recipes in Settings",
  async ({ page }, choice: string) => {
    await page.goto('/settings');
    await page
      .getByLabel('Who can see new recipes')
      .selectOption({ label: choice });
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Saved' })).toBeVisible();
  },
);

const stranger = (world: World) => world.notes.get('stranger') as Page;

Then(
  'they see the recipe {string} with {string}',
  async ({ world }, title: string, amount: string) => {
    await expect(
      stranger(world).getByRole('heading', { name: title }),
    ).toBeVisible();
    await expect(
      stranger(world).getByText(amount, { exact: true }).first(),
    ).toBeVisible();
  },
);

When('they make it for {int}', async ({ world }, wanted: number) => {
  const title = world.notes.get('recipe') as string;
  const from = world.recipes.get(title)?.servings ?? 4;
  for (let n = from; n < wanted; n++) {
    await stranger(world).getByRole('link', { name: 'More servings' }).click();
  }
});

Then('they see {string}', async ({ world }, text: string) => {
  await expect(
    stranger(world).getByText(text, { exact: true }).first(),
  ).toBeVisible();
});

Then("they're told the recipe wasn't found", async ({ world }) => {
  await expect(
    stranger(world).getByRole('heading', { name: 'Recipe not found' }),
  ).toBeVisible();
});
