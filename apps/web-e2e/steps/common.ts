import { type Page, expect } from '@playwright/test';
import { onListPage, shopView } from './list-pages';
import {
  Given,
  Then,
  When,
  type World,
  api,
  createRecipe,
  quoted,
  signUp,
  unique,
} from './fixtures';

async function signedIn(
  page: Page,
  origin: string,
  world: World,
  name: string,
) {
  const { id } = await signUp(page.request, origin, name);
  world.me = { name, id };
}

Given('I am signed in as a new cook', async ({ page, origin, world }) => {
  await signedIn(page, origin, world, unique('Cook'));
});

Given(
  'I am signed in as a new cook called {string}',
  async ({ page, origin, world }, name: string) => {
    await signedIn(page, origin, world, name);
  },
);

Given('nobody is signed in', async ({ playwright, origin }) => {
  // A new browser context: nobody is. Someone else has set openCook up,
  // though (guests come after the admin's account), from outside it.
  const other = await playwright.request.newContext({ baseURL: origin });
  await signUp(other, origin, unique('Admin'));
  await other.dispose();
});

/** Saves a recipe through the API and remembers it by its title. */
async function remember(
  page: Page,
  origin: string,
  world: World,
  title: string,
  options: {
    servings?: number;
    ingredients: string[];
    steps?: string[];
    tags?: string[];
    visibility?: 'private' | 'unlisted' | 'public';
  },
) {
  const { id, servings } = await createRecipe(page.request, origin, {
    title,
    ...options,
  });
  world.recipes.set(title, { id, servings, title });
}

Given(
  'I have a recipe {string} with ingredients {string}',
  async ({ page, origin, world }, title: string, line: string) => {
    await remember(page, origin, world, title, { ingredients: [line] });
  },
);

Given(
  'I have a recipe {string} for {int} with ingredients {string}',
  async (
    { page, origin, world },
    title: string,
    servings: number,
    line: string,
  ) => {
    await remember(page, origin, world, title, {
      servings,
      ingredients: [line],
    });
  },
);

Given(
  'I have a recipe {string} tagged {string} with ingredients {string}',
  async ({ page, origin, world }, title: string, tag: string, line: string) => {
    await remember(page, origin, world, title, {
      tags: [tag],
      ingredients: [line],
    });
  },
);

Given(
  'I have a public recipe {string}',
  async ({ page, origin, world }, title: string) => {
    await remember(page, origin, world, title, {
      visibility: 'public',
      ingredients: ['100 g wild garlic'],
    });
  },
);

/** Ingredient lines, then "---", then the method's steps. */
Given(
  'I have the recipe {string} for {int}:',
  async (
    { page, origin, world },
    title: string,
    servings: number,
    text: string,
  ) => {
    const [ingredients, steps = ''] = text.split(/^---$/m);
    const lines = (s: string) =>
      s
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
    await remember(page, origin, world, title, {
      servings,
      ingredients: lines(ingredients),
      steps: lines(steps),
    });
  },
);

Given(
  /^I have recipes (.+)$/,
  async ({ page, origin, world }, list: string) => {
    for (const title of quoted(list)) {
      await remember(page, origin, world, title, { ingredients: ['1 onion'] });
    }
  },
);

When('I open the recipe {string}', async ({ page, world }, title: string) => {
  const recipe = world.recipes.get(title);
  expect(recipe, `no recipe "${title}" in this scenario`).toBeTruthy();
  await page.goto(`/recipes/${recipe?.id}`);
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  world.notes.set('recipe', title);
});

Then('I see the recipe {string}', async ({ page }, title: string) => {
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
});

Then(
  'I see the recipe {string} in the list',
  async ({ page }, title: string) => {
    await expect(
      page.getByRole('link', { name: new RegExp(title) }).first(),
    ).toBeVisible();
  },
);

Then(
  "I don't see the recipe {string} in the list",
  async ({ page }, title: string) => {
    await expect(
      page.getByRole('link', { name: new RegExp(title) }),
    ).toHaveCount(0);
  },
);

Then('I see {string}', async ({ page }, text: string) => {
  await expect(page.getByText(text, { exact: true }).first()).toBeVisible();
});

When('I reload the page', async ({ page }) => {
  await page.reload();
});

Given(/^my list has (".+)$/, async ({ page, origin, world }, list: string) => {
  const items = quoted(list);
  await api(page.request, origin, 'POST', '/api/lists/ongoing/items', {
    items,
  });
  world.notes.set('listed', items);
});

Then(
  '{string} is under {string}',
  async ({ page }, item: string, section: string) => {
    // The list is one plain list; its sections show in shopping mode.
    if (onListPage(page)) {
      await shopView(page);
    }
    await expect(page.getByRole('region', { name: section })).toContainText(
      item,
    );
  },
);
