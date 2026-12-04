import { type Page, expect } from '@playwright/test';
import {
  Given,
  Then,
  When,
  type World,
  api,
  createRecipe,
  newCook,
  quoted,
  unique,
} from './fixtures';
import { confirmSheet } from './dialogs';

// ---- Collections ----

const shelves = (page: Page) =>
  page.getByRole('region', { name: 'Collections' });

Given('I have no collections', async () => {
  // A new cook has none.
});

Then('my recipes have no shelves', async ({ page }) => {
  if (new URL(page.url()).pathname !== '/') await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Recipes' })).toBeVisible();
  await expect(shelves(page)).toHaveCount(0);
});

async function addToCollection(
  page: Page,
  world: World,
  title: string,
  collection: string,
  create: boolean,
) {
  await page.goto(`/recipes/${world.recipes.get(title)?.id}`);
  await page.getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('button', { name: 'Add to collection' }).click();
  const sheet = page.getByRole('dialog', { name: 'Add to collection' });
  const box = sheet.getByRole('checkbox', { name: new RegExp(collection) });
  if (create) {
    await sheet.getByRole('button', { name: 'New collection…' }).click();
    await sheet.getByLabel('Collection name').fill(collection);
    await sheet.getByRole('button', { name: 'Create' }).click();
  } else {
    const saved = page.waitForResponse(
      (r) =>
        r.request().method() === 'POST' &&
        /\/api\/collections\/[^/]+\/recipes$/.test(r.url()),
    );
    await box.check();
    expect((await saved).ok()).toBe(true);
  }
  await expect(box).toBeChecked();
  await sheet.getByRole('button', { name: 'Done' }).click();
}

When(
  'I add {string} to a new collection {string}',
  async ({ page, world }, title: string, collection: string) =>
    addToCollection(page, world, title, collection, true),
);

When(
  'I add {string} and {string} to {string}',
  async ({ page, world }, a: string, b: string, collection: string) => {
    for (const title of [a, b]) {
      await addToCollection(page, world, title, collection, false);
    }
  },
);

Then(
  'my recipes have a shelf {string} with {string}',
  async ({ page }, name: string, count: string) => {
    await page.goto('/');
    const shelf = shelves(page).getByRole('link', { name: new RegExp(name) });
    await expect(shelf).toContainText(count);
    // No photos: a drawing stands in for a cover.
    await expect(shelves(page).locator('[data-kind]')).toHaveCount(1);
  },
);

Given(
  /^a collection "([^"]+)" with (.+)$/,
  async ({ page, origin, world }, name: string, list: string) => {
    await api(page.request, origin, 'POST', '/api/collections', {
      name,
      recipeIds: quoted(list).map((t) => world.recipes.get(t)?.id),
    });
  },
);

When('I open the collection {string}', async ({ page }, name: string) => {
  await page.goto('/');
  await shelves(page)
    .getByRole('link', { name: new RegExp(name) })
    .click();
  await expect(page.getByRole('heading', { name })).toBeVisible();
});

When('I move {string} up', async ({ page }, title: string) => {
  await page.getByRole('button', { name: 'Change order' }).click();
  await page.getByRole('button', { name: `Move ${title} up` }).click();
});

When('I take {string} out', async ({ page }, title: string) => {
  await page.getByRole('button', { name: `Take ${title} out` }).click();
  await expect(page.getByText(title, { exact: true })).toHaveCount(0);
});

/** The recipes on the page, top to bottom, from those the scenario made. */
async function inOrder(page: Page, world: World) {
  const found: [number, string][] = [];
  for (const title of world.recipes.keys()) {
    const el = page.getByRole('main').getByText(title, { exact: true });
    if ((await el.count()) === 0) continue;
    const box = await el.first().boundingBox();
    if (box) found.push([box.y, title]);
  }
  return found.sort((a, b) => a[0] - b[0]).map(([, t]) => t);
}

Then(/^the collection lists (.+)$/, async ({ page, world }, list: string) => {
  await expect.poll(() => inOrder(page, world)).toEqual(quoted(list));
});

When('I rename it to {string}', async ({ page }, name: string) => {
  await page.getByRole('button', { name: 'Rename' }).click();
  const sheet = page.getByRole('dialog', { name: 'Rename collection' });
  await sheet.getByLabel('Collection name').fill(name);
  await sheet.getByRole('button', { name: 'Save' }).click();
});

Then('I see the collection {string}', async ({ page }, name: string) => {
  await expect(page.getByRole('heading', { name })).toBeVisible();
});

When('I delete the collection', async ({ page }) => {
  await page.getByRole('button', { name: 'Delete' }).click();
  await confirmSheet(page).getByRole('button', { name: 'Delete' }).click();
});

// ---- Following ----

/** The other cooks' recipe titles are made unique to this run. */
const titled = (world: World, title: string) =>
  (world.notes.get(`title:${title}`) as string | undefined) ?? title;

Given(
  'a cook {string} with a public recipe {string}, a link-only recipe {string} and a private recipe {string}',
  async (
    { browser, origin, world },
    name: string,
    pub: string,
    link: string,
    secret: string,
  ) => {
    const cook = await newCook(browser, origin, name);
    world.others.set(name, cook);
    for (const [title, visibility] of [
      [pub, 'public'],
      [link, 'unlisted'],
      [secret, 'private'],
    ] as const) {
      const unique_ = unique(title);
      world.notes.set(`title:${title}`, unique_);
      await createRecipe(cook.context.request, origin, {
        title: unique_,
        visibility,
        ingredients: ['500 g rye flour'],
      });
    }
  },
);

When(
  'I search Discover for {string}',
  async ({ page, world }, title: string) => {
    await page.goto('/discover');
    await page.getByLabel('Search recipes').fill(titled(world, title));
    await expect(
      page.getByRole('link', { name: titled(world, title) }),
    ).toBeVisible();
  },
);

When('I open the profile of the cook who wrote it', async ({ page, world }) => {
  const [name] = world.others.keys();
  await page.getByRole('link', { name, exact: true }).first().click();
  await expect(page).toHaveURL(
    new RegExp(`/cooks/${world.others.get(name)?.id}$`),
  );
});

Then('I see the cook {string}', async ({ page }, name: string) => {
  await expect(page.getByRole('heading', { name })).toBeVisible();
});

Then(
  'I see the recipe {string} on the page',
  async ({ page, world }, title: string) => {
    await expect(
      page.getByRole('link', { name: titled(world, title) }),
    ).toBeVisible();
  },
);

Then(
  "I don't see {string} or {string}",
  async ({ page, world }, a: string, b: string) => {
    for (const t of [a, b]) {
      await expect(page.getByText(titled(world, t))).toHaveCount(0);
    }
  },
);

async function follow(page: Page, world: World, name: string) {
  await page.goto(`/cooks/${world.others.get(name)?.id}`);
  await page.getByRole('button', { name: 'Follow', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Unfollow', exact: true }),
  ).toBeVisible();
}

Given('I follow {string}', async ({ page, world }, name: string) =>
  follow(page, world, name),
);

Then(
  /^(\w+)'s profile says "(.+)"$/,
  async ({ page, world }, name: string, text: string) => {
    await page.goto(`/cooks/${world.others.get(name)?.id}`);
    await expect(page.getByText(text).first()).toBeVisible();
  },
);

/** Discover → Recipes, where new recipes from the cooks you follow come first. */
async function feed(page: Page) {
  await page.goto('/discover');
  await expect(page.getByRole('tab', { name: 'Recipes' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  const section = feedSection(page);
  await expect(section).toBeVisible();
  await expect(section.getByText('Loading…')).toHaveCount(0);
  return section;
}

const feedSection = (page: Page) =>
  page.locator('section', {
    has: page.getByRole('heading', { name: 'From cooks you follow' }),
  });

Then(
  'my Following feed has {string}',
  async ({ page, world }, title: string) => {
    const section = await feed(page);
    await expect(
      section.getByRole('link', { name: titled(world, title) }),
    ).toBeVisible();
  },
);

Then(
  "my Following feed doesn't have {string} or {string}",
  async ({ page, world }, a: string, b: string) => {
    await feed(page);
    for (const t of [a, b]) {
      // Not anywhere on the page: not from cooks you follow, nor new here.
      await expect(page.getByText(titled(world, t))).toHaveCount(0);
    }
  },
);

When('I unfollow {string}', async ({ page, world }, name: string) => {
  await page.goto(`/cooks/${world.others.get(name)?.id}`);
  await page.getByRole('button', { name: 'Unfollow', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Follow', exact: true }),
  ).toBeVisible();
});

Then('my Following feed is empty', async ({ page }) => {
  const section = await feed(page);
  await expect(section.getByRole('listitem')).toHaveCount(0);
  await expect(
    section.getByText('Follow cooks to see their new recipes here'),
  ).toBeVisible();
});

Then(
  /^(\w+) sees me among (?:her|his|their) followers$/,
  async ({ world }, name: string) => {
    const cook = world.others.get(name);
    if (!cook || !world.me) throw new Error('Who?');
    await cook.page.goto(`/cooks/${cook.id}`);
    await cook.page.getByRole('button', { name: /1 follower/ }).click();
    const sheet = cook.page.getByRole('dialog', { name: 'Your followers' });
    await expect(
      sheet.getByRole('link', { name: new RegExp(world.me.name) }),
    ).toBeVisible();
  },
);

Then('my own profile has no Follow button', async ({ page, world }) => {
  await page.goto(`/cooks/${world.me?.id}`);
  await expect(
    page.getByRole('link', { name: 'Edit your profile' }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Follow', exact: true }),
  ).toHaveCount(0);
});

// ---- The fediverse ----

const fediverse = (page: Page) =>
  page.locator('section', {
    has: page.getByRole('heading', { name: 'Fediverse' }),
  });

async function turnOn(page: Page, world: World) {
  await page.goto('/settings');
  const name = fediverse(page).getByLabel('Fediverse username');
  await expect(name).toHaveValue(/.+/);
  world.notes.set('username', await name.inputValue());
  await fediverse(page).getByRole('button', { name: 'Turn on' }).click();
  await expect(
    fediverse(page).getByRole('button', { name: 'Turn off' }),
  ).toBeVisible();
}

When('I turn on the fediverse', async ({ page, world }) => turnOn(page, world));
Given("I've turned on the fediverse", async ({ page, world }) =>
  turnOn(page, world),
);

const handle = (world: World, origin: string) =>
  `@${world.notes.get('username')}@${new URL(origin).host}`;

Then("I'm told my handle", async ({ page, origin, world }) => {
  await expect(fediverse(page).getByText(handle(world, origin))).toBeVisible();
});

Then(
  'other servers can find me by my handle',
  async ({ page, origin, world }) => {
    const username = world.notes.get('username') as string;
    const finger = await page.request.get(
      `/.well-known/webfinger?resource=acct:${username}@${new URL(origin).host}`,
    );
    expect(finger.ok()).toBe(true);
    const self = (
      (await finger.json()) as { links: { rel: string; href: string }[] }
    ).links.find((l) => l.rel === 'self');
    const actor = await page.request.get(new URL(self?.href ?? '').pathname, {
      headers: { accept: 'application/activity+json' },
    });
    expect(
      ((await actor.json()) as { preferredUsername: string }).preferredUsername,
    ).toBe(username);
  },
);

Then(
  'my public profile lists {string} to anyone',
  async ({ browser, origin, world }, title: string) => {
    const context = await browser.newContext();
    world.cleanup.push(() => context.close());
    const stranger = await context.newPage();
    await stranger.goto(`${origin}/@${world.notes.get('username')}`);
    await expect(
      stranger.getByRole('heading', { name: world.me?.name }),
    ).toBeVisible();
    await expect(stranger.getByRole('link', { name: title })).toBeVisible();
  },
);

When('I turn off the fediverse', async ({ page }) => {
  await page.goto('/settings');
  await fediverse(page).getByRole('button', { name: 'Turn off' }).click();
  await confirmSheet(page).getByRole('button', { name: 'Turn off' }).click();
  await expect(
    fediverse(page).getByRole('button', { name: 'Turn on' }),
  ).toBeVisible();
});

Then('my public profile is gone', async ({ page, world }) => {
  const gone = await page.request.get(`/@${world.notes.get('username')}`);
  expect(gone.status()).toBe(404);
});

const findCooks = (page: Page) =>
  page.locator('section', {
    has: page.getByRole('heading', { name: 'Find cooks' }),
  });
const elsewhere = findCooks;

Given(
  'a cook called {string} with a public recipe {string}',
  async ({ browser, origin, world }, name: string, title: string) => {
    // Names are made unique to this run, so a search finds only this cook.
    const cook = await newCook(browser, origin, unique(name));
    world.others.set(name, cook);
    const titled_ = unique(title);
    world.notes.set(`title:${title}`, titled_);
    await createRecipe(cook.context.request, origin, {
      title: titled_,
      visibility: 'public',
      ingredients: ['1 onion'],
    });
  },
);

Given(
  'a cook called {string} with no public recipes',
  async ({ browser, origin, world }, name: string) => {
    world.others.set(name, await newCook(browser, origin, unique(name)));
  },
);

Then(
  'I see {string} among the cooks I follow',
  async ({ page, world }, name: string) => {
    await page.goto('/discover?tab=people');
    await expect(
      followed(page).getByRole('link', {
        name: new RegExp(world.others.get(name)?.name ?? name),
      }),
    ).toBeVisible();
  },
);

const followed = (page: Page) =>
  page.getByRole('list', { name: 'Cooks you follow' });

When(
  'I open {string} from the cooks I follow',
  async ({ page, world }, name: string) => {
    const full = world.others.get(name)?.name ?? name;
    await page.goto('/discover?tab=people');
    await followed(page)
      .getByRole('link', { name: new RegExp(full) })
      .click();
    await expect(page.getByRole('heading', { name: full })).toBeVisible();
  },
);

When('I open their recipe {string}', async ({ page, world }, title: string) => {
  await page.getByRole('link', { name: titled(world, title) }).click();
  await expect(
    page.getByRole('heading', { name: titled(world, title) }),
  ).toBeVisible();
});

When('I save it to my recipes', async ({ page }) => {
  const before = page.url();
  await page.getByRole('button', { name: 'Save to my recipes' }).click();
  await expect(page).not.toHaveURL(before);
});

Then(
  'my recipes include {string}, saved from {string}',
  async ({ page, world }, title: string, name: string) => {
    // The copy is open, and says whose it was.
    await expect(page.getByText(/Adapted from/)).toContainText(
      world.others.get(name)?.name ?? name,
    );
    await page.goto('/');
    await expect(
      page.getByRole('link', { name: titled(world, title) }),
    ).toBeVisible();
  },
);

Then(
  'my Following feed says there are no recipes yet from the cooks I follow',
  async ({ page }) => {
    const section = await feed(page);
    await expect(
      section.getByText(/No recipes yet from the cooks you follow/),
    ).toBeVisible();
  },
);

/** "Danica Lopez abc1" → "abc1": what makes this run's cooks unique. */
const runTag = (world: World) => {
  const [base] = world.others.keys();
  return (world.others.get(base)?.name ?? '').slice(base.length).trim();
};

When(
  'I search for cooks called {string}',
  async ({ page, world }, q: string) => {
    await page.goto('/discover?tab=people');
    await findCooks(page)
      .getByLabel('Name or handle')
      .fill(`${q} ${runTag(world)}`);
  },
);

Then(
  /^I find "(.+)", with (.+)$/,
  async ({ page, world }, name: string, recipes: string) => {
    const found = findCooks(page).getByRole('list', { name: 'Cooks here' });
    await expect(found.getByRole('listitem')).toHaveCount(1);
    await expect(
      found.getByRole('link', { name: world.others.get(name)?.name }),
    ).toBeVisible();
    await expect(found).toContainText(recipes);
  },
);

Given(
  /^"(.+)" has turned off letting people find (?:her|him|them)$/,
  async ({ world }, name: string) => {
    const page = world.others.get(name)?.page as Page;
    await page.goto('/settings');
    const findable = page.getByRole('switch', {
      name: /Let people here find me/,
    });
    // The switch is drawn over a hidden checkbox: people click its label.
    await page.getByText('Let people here find me').click();
    await expect(findable).not.toBeChecked();
    const saved = page.waitForResponse(
      (r) => r.request().method() === 'PATCH' && r.url().endsWith('/api/me'),
    );
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    expect((await saved).ok()).toBe(true);
  },
);

Then('I find no one', async ({ page }) => {
  await expect(findCooks(page).getByText(/No one here called/)).toBeVisible();
});

When(
  'I follow {string} from what I found',
  async ({ page, world }, name: string) => {
    const full = world.others.get(name)?.name;
    await findCooks(page)
      .getByRole('button', { name: `Follow ${full}` })
      .click();
    await expect(
      findCooks(page).getByRole('button', { name: `Unfollow ${full}` }),
    ).toBeVisible();
  },
);

When(
  'I look up the cook {string} on another server',
  async ({ page }, ref: string) => {
    await page.goto('/discover?tab=people');
    await elsewhere(page).getByLabel('Name or handle').fill(ref);
    await elsewhere(page).getByRole('button', { name: 'Find' }).click();
  },
);

Then("I'm told no one was found by that name", async ({ page }) => {
  await expect(
    elsewhere(page).getByText(/No one found by that name/),
  ).toBeVisible();
});

Given(
  'I follow six cooks, the first being {string}',
  async ({ browser, origin, page, world }, first: string) => {
    const names = [
      first,
      'Ada Byrne',
      'Bo Chen',
      'Cy Ode',
      'Di Ruiz',
      'Ed Fox',
    ];
    for (const name of names) {
      const cook = await newCook(browser, origin, unique(name));
      world.others.set(name, cook);
      // One after another, so "most recently followed" has an order.
      await api(page.request, origin, 'PUT', `/api/cooks/${cook.id}/follow`);
    }
  },
);

When('I open the cooks I follow', async ({ page }) => {
  await page.goto('/discover?tab=people');
});

Then(
  'I see {int} of the cooks I follow and a link to see all {int}',
  async ({ page }, shown: number, all: number) => {
    await expect(followed(page).getByRole('listitem')).toHaveCount(shown);
    await expect(
      page.getByRole('link', { name: `See all ${all} cooks you follow` }),
    ).toBeVisible();
  },
);

When('I see all the cooks I follow', async ({ page }) => {
  await page
    .getByRole('link', { name: /^See all \d+ cooks you follow$/ })
    .click();
  await expect(page).toHaveURL(/\/following$/);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Cooks you follow' }),
  ).toBeVisible();
});

When('I filter them by {string}', async ({ page }, q: string) => {
  await page.getByLabel('Filter the cooks you follow').fill(q);
});

Then(
  'I see only {string} among the cooks I follow',
  async ({ page, world }, name: string) => {
    const rows = followed(page).getByRole('listitem');
    await expect(rows).toHaveCount(1);
    await expect(rows).toContainText(world.others.get(name)?.name ?? name);
  },
);

Given('{string} follows me', async ({ origin, world }, name: string) => {
  const cook = world.others.get(name);
  if (!cook || !world.me) throw new Error('Who?');
  await api(
    cook.context.request,
    origin,
    'PUT',
    `/api/cooks/${world.me.id}/follow`,
  );
});

When('I open the people I follow and who follow me', async ({ page }) => {
  await page.goto('/discover?tab=people');
});

const followers = (page: Page) =>
  page.getByRole('list', { name: 'Your followers' });

Then(
  'I see {string} among my followers',
  async ({ page, world }, name: string) => {
    await expect(
      followers(page).getByRole('link', {
        name: world.others.get(name)?.name ?? name,
      }),
    ).toBeVisible();
  },
);

When('I follow {string} back', async ({ page, world }, name: string) => {
  const full = world.others.get(name)?.name ?? name;
  await followers(page)
    .getByRole('button', { name: `Follow ${full}` })
    .click();
  await expect(
    followers(page).getByRole('button', { name: `Unfollow ${full}` }),
  ).toBeVisible();
});
