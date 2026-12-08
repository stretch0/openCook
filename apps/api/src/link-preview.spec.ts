import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { schema } from '@opencook/db';
import { json, origin, send, setup, signUp } from './test-utils.js';

function webDir() {
  const dir = mkdtempSync(join(tmpdir(), 'opencook-web-'));
  writeFileSync(
    join(dir, 'index.html'),
    '<html><head><meta charset="utf-8" /><title>openCook</title>' +
      '<meta name="description" content="Your self-hosted recipe book." />' +
      '</head><body></body></html>',
  );
  return dir;
}

const meta = (html: string, key: string) =>
  html.match(
    new RegExp(`<meta (?:property|name)="${key}" content="([^"]*)"`),
  )?.[1];

describe('link previews', () => {
  it('previews the app as the app', async () => {
    const { app } = setup({ WEB_DIR: webDir() });
    for (const path of ['/', '/list']) {
      const html = await (await app.request(path)).text();
      expect(meta(html, 'og:title')).toBe('openCook');
      expect(meta(html, 'og:image')).toBe(`${origin}/og-app.png`);
      expect(html.match(/<title>/g)).toHaveLength(1);
    }
  });

  it('previews an invite as an invite, saying who sent it', async () => {
    const { app } = setup({ WEB_DIR: webDir() });
    const { cookie } = await signUp(app, 'alex@example.com');
    const invite = await json(
      await send(app, cookie, 'POST', '/api/household/invites'),
    );
    const html = await (await app.request(`/join/${invite.code}`)).text();
    expect(meta(html, 'og:title')).toBe(
      'alex invited you to share their shopping list',
    );
    expect(meta(html, 'og:description')).toMatch(
      /^Join .+ on openCook to share the shopping list, meal plan and pantry/,
    );
    expect(meta(html, 'og:image')).toBe(`${origin}/og-invite.png`);
    expect(html).toContain('<title>alex invited you');

    const gone = await (await app.request('/join/not-a-code')).text();
    expect(meta(gone, 'og:title')).toBe('openCook invite');
    expect(meta(gone, 'og:description')).toMatch(/expired/);
  });

  it('gives the app, previewing a shared recipe as the recipe, to someone signed in', async () => {
    const { app, db } = setup({ WEB_DIR: webDir() });
    const { cookie } = await signUp(app, 'alex@example.com');
    const create = async (body: Record<string, unknown>) =>
      json(
        await send(app, cookie, 'POST', '/api/recipes', {
          servings: 4,
          ingredients: ['400 g red lentils'],
          steps: ['Simmer.'],
          ...body,
        }),
      );
    const open = async (path: string) => {
      const res = await app.request(path, { headers: { cookie } });
      expect(res.headers.get('vary')).toContain('Cookie');
      return res.text();
    };

    const dal = await create({
      title: 'Red lentil dal',
      description: 'Creamy, & quick.',
      visibility: 'unlisted',
    });
    const owner = db.select().from(schema.user).get();
    const [image] = db
      .insert(schema.image)
      .values({ ownerId: owner?.id ?? '', hash: 'abc', width: 1, height: 1 })
      .returning()
      .all();
    db.update(schema.recipe)
      .set({ imageId: image.id })
      .where(eq(schema.recipe.id, dal.id as string))
      .run();
    const html = await open(`/recipes/${dal.id}`);
    // The app (index.html), not the server-rendered page.
    expect(html).toContain('<body></body>');
    expect(meta(html, 'og:title')).toBe('Red lentil dal');
    expect(meta(html, 'og:description')).toBe('Creamy, &amp; quick.');
    expect(meta(html, 'og:type')).toBe('article');
    expect(meta(html, 'og:url')).toBe(`${origin}/recipes/${dal.id}`);
    expect(meta(html, 'og:image')).toBe(`${origin}/api/images/${image.id}`);
    expect(meta(html, 'og:image:width')).toBeUndefined();

    // No photo: the app's picture, but still the recipe's words.
    const soup = await create({ title: 'Soup', visibility: 'public' });
    const plain = await open(`/recipes/${soup.id}`);
    expect(meta(plain, 'og:title')).toBe('Soup');
    expect(meta(plain, 'og:description')).toBe('A recipe by alex, for 4.');
    expect(meta(plain, 'og:image')).toBe(`${origin}/og-app.png`);

    // Private, or a screen like /recipes/new: the app, previewed as the app.
    const secret = await create({
      title: 'Secret sauce',
      visibility: 'private',
    });
    for (const path of [`/recipes/${secret.id}`, '/recipes/new']) {
      const html = await open(path);
      expect(html).toContain('<body></body>');
      expect(meta(html, 'og:title')).toBe('openCook');
      expect(html).not.toContain('Secret sauce');
    }
  });

  it('gives the app to someone signed out, with the recipe for importers', async () => {
    const { app } = setup({ WEB_DIR: webDir() });
    const { cookie } = await signUp(app, 'alex@example.com');
    const create = async (visibility: string) =>
      json(
        await send(app, cookie, 'POST', '/api/recipes', {
          title: `Dal (${visibility})`,
          servings: 4,
          ingredients: ['400 g red lentils'],
          steps: ['Simmer.'],
          visibility,
        }),
      );
    const unlisted = await create('unlisted');
    const html = await (await app.request(`/recipes/${unlisted.id}`)).text();
    expect(html).toContain('<body></body>');
    expect(meta(html, 'og:title')).toBe('Dal (unlisted)');
    expect(meta(html, 'robots')).toBe('noindex');
    const ld = JSON.parse(
      html.match(/<script type="application\/ld\+json">(.*?)<\/script>/)![1],
    );
    expect(ld).toMatchObject({
      '@type': 'Recipe',
      name: 'Dal (unlisted)',
      recipeIngredient: ['400 g red lentils'],
    });
    // The app reads it without a session.
    const read = await app.request(`/api/recipes/${unlisted.id}`);
    expect(read.status).toBe(200);
    expect(await read.json()).toMatchObject({ title: 'Dal (unlisted)' });

    const open = await create('public');
    const pub = await (await app.request(`/recipes/${open.id}`)).text();
    expect(meta(pub, 'robots')).toBeUndefined();

    // Private: nothing of it, signed out.
    const secret = await create('private');
    const gone = await app.request(`/recipes/${secret.id}`);
    expect(gone.status).toBe(404);
    expect(await gone.text()).not.toContain('Dal (private)');
    expect((await app.request(`/api/recipes/${secret.id}`)).status).toBe(404);
  });

  it('gives the share page to someone signed out when guests are off', async () => {
    const { app } = setup({ WEB_DIR: webDir(), GUEST_ACCESS: 'false' });
    const { cookie } = await signUp(app, 'alex@example.com');
    const dal = await json(
      await send(app, cookie, 'POST', '/api/recipes', {
        title: 'Dal',
        servings: 4,
        ingredients: ['400 g red lentils'],
        steps: ['Simmer.'],
        visibility: 'unlisted',
      }),
    );
    const html = await (await app.request(`/recipes/${dal.id}`)).text();
    expect(html).not.toContain('<body></body>');
    expect(html).toContain('400 g');
  });
});
