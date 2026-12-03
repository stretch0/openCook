import { type Locator, type Page, expect } from '@playwright/test';
import { Given, Then, When, type World, api, quoted, unique } from './fixtures';

const bought = (page: Page, name: string | RegExp) =>
  page.getByRole('checkbox', {
    name: typeof name === 'string' ? `Bought ${name}` : name,
  });

async function openList(page: Page) {
  if (!new URL(page.url()).pathname.startsWith('/list')) {
    await page.goto('/list');
  }
}

/** Opens something from the list's ⋯ menu. */
async function listOption(page: Page, label: string) {
  await openList(page);
  await page.getByRole('button', { name: 'List options' }).click();
  await page
    .getByRole('dialog', { name: 'List options' })
    .getByRole('button', { name: label })
    .click();
}

async function addToList(page: Page, entry: string) {
  await openList(page);
  await page.getByLabel('Add to list').fill(entry);
  await page.getByRole('button', { name: 'Add', exact: true }).click();
}

// ---- The household ----

Given(
  "I've invited Sam into my household, who joined from the link",
  async ({ page, browser, world }) => {
    await page.goto('/settings');
    await page.getByRole('button', { name: 'Invite someone' }).click();
    const linkBox = page.locator('code', { hasText: '/join/' });
    await expect(linkBox).toHaveText(/\/join\/[\w-]+$/);
    const link = await linkBox.innerText();

    // Sam opens the link signed out, makes an account and is brought back.
    const context = await browser.newContext();
    world.cleanup.push(() => context.close());
    const sam = await context.newPage();
    await sam.goto(new URL(link).pathname);
    await sam.getByRole('link', { name: 'Create an account' }).click();
    await sam.getByLabel('Name').fill('Sam');
    await sam
      .getByLabel('Email')
      .fill(`${unique('sam').replace(' ', '-')}@example.com`);
    await sam.getByLabel('Password').fill('correct horse battery');
    await sam.getByRole('button', { name: /Create/ }).click();
    await sam.getByRole('button', { name: /^Join / }).click();
    await expect(
      sam.getByRole('heading', { name: 'Shopping list' }),
    ).toBeVisible();
    world.notes.set('Sam', sam);
  },
);

const sam = (world: World) => world.notes.get('Sam') as Page;

When('I add {string} to the list', async ({ page }, entry: string) => {
  await addToList(page, entry);
});

Then('Sam sees {string} on the list', async ({ world }, name: string) => {
  await expect(bought(sam(world), name)).toBeVisible();
});

When('Sam ticks off {string}', async ({ world }, name: string) => {
  // A ticked line leaves the list at once, so click rather than check().
  await bought(sam(world), name).click();
});

Then('I no longer see {string} on the list', async ({ page }, name: string) => {
  await expect(bought(page, name)).toHaveCount(0);
});

Then('I see {string} under recently bought', async ({ page }, text: string) => {
  // Just bought: it waits in the trolley, where it can be put back.
  await expect(
    page.getByRole('region', { name: 'In the trolley' }).getByText(text),
  ).toBeVisible();
});

Then('the list has one line for mouthwash', async ({ page }) => {
  await expect(bought(page, /^Bought mouth/i)).toHaveCount(1);
});

Then('the list has {string}', async ({ page }, name: string) => {
  await openList(page);
  await expect(bought(page, name)).toBeVisible();
});

Then("the list doesn't have {string}", async ({ page }, name: string) => {
  await expect(bought(page, name)).toHaveCount(0);
});

// ---- Adding a recipe ----

const addSheet = (page: Page) =>
  page.getByRole('dialog', { name: 'Add to shopping list' });
const toAdd = (page: Page, name: string) =>
  addSheet(page).getByRole('checkbox', { name: new RegExp(name, 'i') });

When('I start adding it to the shopping list', async ({ page }) => {
  await page.getByRole('button', { name: 'Add to shopping list' }).click();
  await expect(addSheet(page)).toBeVisible();
});

Then("{string} isn't ticked to add", async ({ page }, name: string) => {
  await expect(toAdd(page, name)).not.toBeChecked();
});

Then(
  "{string} isn't ticked to add, because {string}",
  async ({ page }, name: string, reason: string) => {
    await expect(toAdd(page, name)).not.toBeChecked();
    await expect(toAdd(page, name)).toHaveAccessibleName(new RegExp(reason));
  },
);

Then('{string} is ticked to add', async ({ page }, name: string) => {
  await expect(toAdd(page, name)).toBeChecked();
});

When('I add the ticked items and view the list', async ({ page }) => {
  await addSheet(page)
    .getByRole('button', { name: /^Add \d+ items?$/ })
    .click();
  await addSheet(page).getByRole('link', { name: 'View list' }).click();
});

Then('the list shows items {string}', async ({ page }, text: string) => {
  await expect(page.getByText(text).first()).toBeVisible();
});

Then('it offers {string} once', async ({ page }, line: string) => {
  const [, , name] = line.match(/^(\S+ \S+) (\S+)/) ?? [];
  await expect(
    addSheet(page).getByRole('checkbox', { name: new RegExp(name, 'i') }),
  ).toHaveCount(1);
  await expect(
    addSheet(page).getByRole('checkbox', { name: line }),
  ).toBeVisible();
});

// ---- The meal plan ----

When(
  'I pick {string} for this week from my recipe book',
  async ({ page }, title: string) => {
    await page.goto('/plan');
    await page.getByRole('button', { name: '+ Add meals' }).click();
    await page
      .getByRole('dialog', { name: 'Add meals' })
      .getByRole('link', { name: /Browse your recipe book/ })
      .click();
    await expect(page.getByText("Pick this week's meals")).toBeVisible();
    const card = page.getByRole('button', { name: new RegExp(title) });
    await card.click();
    await expect(card).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'Done' }).click();
    // Out of picking mode, cards open recipes again.
    await expect(
      page.getByRole('link', { name: new RegExp(title) }),
    ).toBeVisible();
  },
);

const meals = (page: Page) => page.getByRole('list', { name: 'Meals' });

Then("this week's plan has {string}", async ({ page }, title: string) => {
  await page.goto('/plan');
  await expect(page.getByRole('heading', { name: 'This week' })).toBeVisible();
  await expect(
    meals(page).getByRole('button', { name: new RegExp(title) }),
  ).toBeVisible();
});

Given('salt is one of my staples', async ({ page }) => {
  await page.goto('/pantry');
  const common = page.getByRole('region', { name: 'Common staples' });
  await common.getByRole('checkbox', { name: 'salt', exact: true }).check();
  await common.getByRole('button', { name: /^Save/ }).click();
  await expect(
    page.getByRole('region', { name: 'Staples' }).getByText('salt'),
  ).toBeVisible();
});

Given(
  '{string} is planned for this week',
  async ({ page, origin, world }, title: string) => {
    await api(page.request, origin, 'POST', '/api/plan', {
      recipeId: world.recipes.get(title)?.id,
    });
  },
);

const shopSheet = (page: Page) =>
  page.getByRole('dialog', { name: 'Shop for these meals' });

When("I shop for this week's meals", async ({ page }) => {
  await page.goto('/plan');
  await page.getByRole('button', { name: /^Shop for \d+ meals?$/ }).click();
  await expect(shopSheet(page)).toBeVisible();
});

Then(
  '{string} is under {string}, because {string}',
  async ({ page }, item: string, section: string, reason: string) => {
    const region = page.getByRole('region', { name: section });
    await expect(region).toContainText(item);
    await expect(region.getByText(reason)).toBeVisible();
    await expect(
      region.getByRole('checkbox', { name: new RegExp(item) }),
    ).not.toBeChecked();
  },
);

When('I add them to the list', async ({ page }) => {
  await shopSheet(page)
    .getByRole('button', { name: /^Add \d+ to list$/ })
    .click();
  await shopSheet(page).getByRole('link', { name: 'View list' }).click();
});

When(
  'I mark {string} as cooked from the plan',
  async ({ page }, title: string) => {
    await page.goto('/plan');
    await meals(page)
      .getByRole('button', { name: new RegExp(title) })
      .click();
    await page.getByRole('button', { name: 'Mark as cooked' }).click();
  },
);

Then('the plan shows it as cooked', async ({ page }) => {
  await expect(meals(page).getByText(/· Cooked$/)).toBeVisible();
});

// ---- Sections and shops ----

/** Clicks a move button until it can't go any further. */
async function moveAllTheWay(button: Locator) {
  for (let i = 0; i < 30 && (await button.isEnabled()); i++) {
    await button.click();
  }
}

const orderSheet = (page: Page) =>
  page.getByRole('dialog', { name: 'Section order' });

async function putFirst(page: Page, section: string) {
  await listOption(page, 'Section order');
  await moveAllTheWay(
    orderSheet(page).getByRole('button', { name: `Move ${section} up` }),
  );
  await orderSheet(page).getByRole('button', { name: 'Save order' }).click();
  await expect(orderSheet(page)).toBeHidden();
}

Given('my shop has the bakery first', async ({ page }) => {
  await putFirst(page, 'Bakery');
});

When(
  'I put {string} first in its order',
  async ({ page, world }, section: string) => {
    await listOption(page, 'Section order');
    // The order being changed is the shop's, not the usual one.
    await expect(
      orderSheet(page).getByText(`in ${world.notes.get('shop')}`),
    ).toBeVisible();
    await moveAllTheWay(
      orderSheet(page).getByRole('button', { name: `Move ${section} up` }),
    );
    await orderSheet(page).getByRole('button', { name: 'Save order' }).click();
  },
);

async function addSection(page: Page, name: string) {
  await listOption(page, 'Section order');
  await orderSheet(page).getByLabel('New section').fill(name);
  await orderSheet(page).getByRole('button', { name: 'Add' }).click();
  await moveAllTheWay(
    orderSheet(page).getByRole('button', { name: `Move ${name} up` }),
  );
  await orderSheet(page).getByRole('button', { name: 'Save order' }).click();
  await expect(orderSheet(page)).toBeHidden();
}

async function moveItem(page: Page, item: string, section: string) {
  await page.getByRole('button', { name: `Edit ${item}` }).click();
  await page
    .getByLabel('Section', { exact: true })
    .selectOption({ label: section });
  await page.getByRole('button', { name: 'Save', exact: true }).click();
}

When(
  'I add the section {string} at the start of my order',
  async ({ page }, name: string) => addSection(page, name),
);

When(
  'I move {string} to {string}',
  async ({ page }, item: string, section: string) =>
    moveItem(page, item, section),
);

Given(
  'I have the section {string} at the start of my order, with {string} in it',
  async ({ page }, section: string, item: string) => {
    await addSection(page, section);
    await moveItem(page, item, section);
    await expect(page.getByRole('region').first()).toHaveAccessibleName(
      section,
    );
  },
);

Then(
  'the first section on my list is {string}',
  async ({ page }, name: string) => {
    await expect(page.getByRole('region').first()).toHaveAccessibleName(name);
  },
);

When('I add the shop {string}', async ({ page, world }, name: string) => {
  world.notes.set('shop', name);
  await listOption(page, 'Add a shop');
  const shops = page.getByRole('dialog', { name: 'Shops' });
  await shops.getByLabel('New shop').fill(name);
  await shops.getByRole('button', { name: 'Add' }).click();
  await expect(shops.getByText(name)).toBeVisible();
  await shops.getByRole('button', { name: 'Done' }).click();
  await expect(
    page.getByRole('combobox', { name: 'Shop' }).locator('option:checked'),
  ).toHaveText(name);
});

When('I pick the shop {string}', async ({ page }, name: string) => {
  await page
    .getByRole('combobox', { name: 'Shop' })
    .selectOption({ label: name });
});

When(
  'I pick the shop {string} and start shopping',
  async ({ page }, name: string) => {
    await page
      .getByRole('combobox', { name: 'Shop' })
      .selectOption({ label: name });
    // The list is what you shop from.
  },
);

When('I remove the section {string}', async ({ page }, name: string) => {
  await listOption(page, 'Section order');
  page.once('dialog', (d) => void d.accept());
  await orderSheet(page)
    .getByRole('button', { name: `Remove ${name}` })
    .click();
  await expect(
    orderSheet(page).getByRole('button', { name: `Move ${name} up` }),
  ).toBeHidden();
  await orderSheet(page).getByRole('button', { name: 'Cancel' }).click();
});

Then('my list has no {string} section', async ({ page }, name: string) => {
  await expect(page.getByRole('region', { name })).toHaveCount(0);
});

// ---- Shopping from the list ----

When('I start shopping', async ({ page }) => {
  await openList(page);
});

const toGet = (page: Page) => page.getByRole('group', { name: 'To get' });

Then(
  /^the sections are (.+), in that order$/,
  async ({ page }, list: string) => {
    await expect(toGet(page).getByRole('heading', { level: 2 })).toHaveText(
      quoted(list).map((s) => new RegExp(`^${s}`, 'i')),
    );
  },
);

Then('the first section is {string}', async ({ page }, name: string) => {
  await expect(
    toGet(page).getByRole('heading', { level: 2 }).first(),
  ).toHaveText(new RegExp(`^${name}`, 'i'));
});

When(/^I get (".+)$/, async ({ page }, list: string) => {
  for (const name of quoted(list)) {
    // Tapping anywhere on the line ticks it.
    await toGet(page)
      .locator('label')
      .filter({ has: bought(page, name) })
      .click({ position: { x: 120, y: 12 } });
    await expect(bought(page, name)).toHaveCount(0);
  }
});

When('I put {string} back', async ({ page }, name: string) => {
  await page
    .getByRole('region', { name: 'In the trolley' })
    .getByRole('button', { name: `Put back ${name}` })
    .click();
});

Then('{string} is still to get', async ({ page }, name: string) => {
  await expect(bought(page, name)).toBeVisible();
});

Then("I'm told it's all done", async ({ page }) => {
  await expect(page.getByRole('heading', { name: 'All done' })).toBeVisible();
});
