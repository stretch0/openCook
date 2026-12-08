import { parseRecipePage } from '@opencook/recipe-import';
import { type App, json, send, setup, signUp } from './test-utils.js';

async function makeRecipe(visibility: string, title = 'Weeknight dal') {
  const { app } = setup({ INSTANCE_NAME: 'Our kitchen' });
  const { cookie } = await signUp(app, 'cook@example.com', { name: 'Andrew' });
  const recipe = await json(
    await send(app, cookie, 'POST', '/api/recipes', {
      title,
      description: 'Quick & cosy.',
      servings: 2,
      prepMinutes: 10,
      cookMinutes: 20,
      tags: ['vegan'],
      visibility,
      ingredients: [
        '200 g red lentils',
        '2 cloves garlic, crushed',
        'Salt, to taste',
      ],
      steps: [
        { section: 'Prep', text: 'Rinse 200 g lentils.' },
        { section: 'Cook', text: 'Simmer for 20 minutes.' },
      ],
    }),
  );
  return { app, recipe };
}

const page = (app: App, path: string) => app.request(path);

describe('shared recipe pages', () => {
  it("don't show private recipes", async () => {
    const { app, recipe } = await makeRecipe('private');
    const res = await page(app, `/recipes/${recipe.id}`);
    expect(res.status).toBe(404);
    const html = await res.text();
    expect(html).toContain('Recipe not found');
    expect(html).not.toContain('Weeknight dal');
    expect((await page(app, '/recipes/nope')).status).toBe(404);
  });

  it('show an unlisted recipe to anyone with the link, kept out of search engines', async () => {
    const { app, recipe } = await makeRecipe('unlisted');
    const res = await page(app, `/recipes/${recipe.id}`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/html');
    const html = await res.text();
    expect(html).toContain('<h1>Weeknight dal</h1>');
    expect(html).toContain('Quick &amp; cosy.');
    expect(html).toContain('by Andrew');
    expect(html).toContain('<b>200 g</b> red lentils');
    expect(html).toContain('<meta name="robots" content="noindex">');
    expect(html).toContain(
      `<meta property="og:url" content="http://localhost:3000/recipes/${recipe.id}">`,
    );
    expect(html).toContain('<title>Weeknight dal · Our kitchen</title>');
  });

  it('lets search engines index public recipes', async () => {
    const { app, recipe } = await makeRecipe('public');
    const html = await (await page(app, `/recipes/${recipe.id}`)).text();
    expect(html).not.toContain('noindex');
  });

  it('scales for more people', async () => {
    const { app, recipe } = await makeRecipe('unlisted');
    const html = await (
      await page(app, `/recipes/${recipe.id}?servings=4`)
    ).text();
    expect(html).toContain('Serves <b>4</b>');
    expect(html).toContain('<b>400 g</b> red lentils');
    expect(html).toContain('Rinse <b>400 g</b> lentils.');
    expect(html).toContain('<b>4 cloves</b> garlic');
  });

  it('can be imported by link, by openCook or any app that reads schema.org', async () => {
    const { app, recipe } = await makeRecipe('unlisted');
    const html = await (await page(app, `/recipes/${recipe.id}`)).text();
    const found = parseRecipePage(
      html,
      `http://localhost:3000/recipes/${recipe.id}`,
    );
    expect(found.found).toBe(true);
    expect(found.recipe).toMatchObject({
      title: 'Weeknight dal',
      description: 'Quick & cosy.',
      servings: 2,
      prepMinutes: 10,
      cookMinutes: 20,
      tags: ['vegan'],
      ingredients: [
        '200 g red lentils',
        '2 cloves garlic, crushed',
        'Salt, to taste',
      ],
      steps: ['Rinse 200 g lentils.', 'Simmer for 20 minutes.'],
    });
  });

  it('escapes what people type', async () => {
    const { app, recipe } = await makeRecipe(
      'unlisted',
      '</script><script>alert(1)</script>',
    );
    const html = await (await page(app, `/recipes/${recipe.id}`)).text();
    expect(html).not.toContain('<script>alert(1)');
    expect(html).toContain('&lt;/script&gt;&lt;script&gt;alert(1)');
    const found = parseRecipePage(html, 'https://cook.example/r/x');
    // The JSON-LD still parses: the title couldn't close its script tag.
    expect(found.found).toBe(true);
  });

  it('are turned on and off by the owner from the share sheet', async () => {
    const { app } = setup();
    const owner = await signUp(app, 'a@example.com');
    const other = await signUp(app, 'b@example.com');
    const recipe = await json(
      await send(app, owner.cookie, 'POST', '/api/recipes', {
        title: 'Soup',
        visibility: 'private',
      }),
    );
    const path = `/api/recipes/${recipe.id}/visibility`;
    expect((await page(app, `/recipes/${recipe.id}`)).status).toBe(404);

    const shared = await send(app, owner.cookie, 'PUT', path, {
      visibility: 'unlisted',
    });
    expect((await shared.json()) as object).toMatchObject({
      visibility: 'unlisted',
      revision: 2,
    });
    expect((await page(app, `/recipes/${recipe.id}`)).status).toBe(200);

    const theirs = await send(app, other.cookie, 'PUT', path, {
      visibility: 'private',
    });
    expect(theirs.status).toBe(403);

    await send(app, owner.cookie, 'PUT', path, { visibility: 'private' });
    expect((await page(app, `/recipes/${recipe.id}`)).status).toBe(404);
  });

  it('redirect the old /r/ address, servings and all', async () => {
    const { app, recipe } = await makeRecipe('unlisted');
    const res = await page(app, `/r/${recipe.id}?servings=4`);
    expect(res.status).toBe(301);
    expect(res.headers.get('location')).toBe(
      `/recipes/${recipe.id}?servings=4`,
    );
  });

  it('offer to sign in when a recipe is private, in case it is yours', async () => {
    const { app, recipe } = await makeRecipe('private');
    const html = await (await page(app, `/recipes/${recipe.id}`)).text();
    expect(html).toContain(
      `href="/login?next=${encodeURIComponent(`/recipes/${recipe.id}`)}"`,
    );
  });
});
