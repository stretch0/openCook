import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import sharp from 'sharp';
import { readZip, writeZip } from '@opencook/recipe-import';
import {
  type App,
  get,
  json,
  origin,
  send,
  setup,
  signUp,
} from './test-utils.js';

const fixture = (name: string) =>
  readFileSync(
    new URL(
      `../../../libs/recipe-import/src/fixtures/${name}`,
      import.meta.url,
    ),
  );

function upload(
  app: App,
  cookie: string,
  data: Uint8Array,
  name = 'recipes.zip',
) {
  const form = new FormData();
  form.append('file', new File([data as Uint8Array<ArrayBuffer>], name));
  return app.request('/api/transfer/import', {
    method: 'POST',
    headers: { cookie, origin },
    body: form,
  });
}

async function exportZip(app: App, cookie: string) {
  const res = await get(app, '/api/transfer/export', cookie);
  expect(res.status).toBe(200);
  expect(res.headers.get('content-type')).toBe('application/zip');
  expect(res.headers.get('content-disposition')).toMatch(
    /attachment; filename="opencook-recipes-\d{4}-\d\d-\d\d\.zip"/,
  );
  return new Uint8Array(await res.arrayBuffer());
}

async function manifest(zip: Uint8Array) {
  const entry = readZip(zip).find((e) => e.name === 'opencook.json');
  return JSON.parse(new TextDecoder().decode(await entry?.read())) as {
    format: string;
    version: number;
    recipes: Record<string, unknown>[];
  };
}

const recipe = {
  title: 'Weeknight dal',
  description: 'Quick and warming.',
  servings: 2,
  prepMinutes: 5,
  cookMinutes: 25,
  cuisine: 'Indian',
  tags: ['quick', 'vegan'],
  visibility: 'unlisted',
  sourceUrl: 'https://example.com/dal',
  sourceName: 'Example Kitchen',
  ingredients: [
    '200 g red lentils, rinsed',
    { name: 'garlic', quantity: 2, unit: 'clove', section: 'For the tarka' },
    'Salt, to taste',
  ],
  steps: [
    { text: 'Simmer the lentils for 20 minutes.', timerSeconds: 1200 },
    { section: 'For the tarka', text: 'Fry the garlic.' },
  ],
};

async function makeRecipe(app: App, cookie: string) {
  const png = await sharp({
    create: { width: 30, height: 20, channels: 3, background: '#a33' },
  })
    .png()
    .toBuffer();
  const form = new FormData();
  form.append('file', new File([new Uint8Array(png)], 'dal.png'));
  const image = await json(
    await app.request('/api/images', {
      method: 'POST',
      headers: { cookie, origin },
      body: form,
    }),
  );
  const created = await json(
    await send(app, cookie, 'POST', '/api/recipes', {
      ...recipe,
      imageId: image.id,
    }),
  );
  const ingredients = created.ingredients as { id: string }[];
  // A step that points at an ingredient by id must survive the round trip.
  await send(app, cookie, 'PUT', `/api/recipes/${created.id}`, {
    ...recipe,
    ingredients: created.ingredients,
    steps: [...recipe.steps, `Season with {{ing:${ingredients[2].id}}}.`],
    imageId: image.id,
  });
  await send(app, cookie, 'PUT', `/api/recipes/${created.id}/note`, {
    text: 'Add lime at the end.',
  });
  await send(app, cookie, 'POST', `/api/recipes/${created.id}/cooked`, {
    cookedAt: '2026-01-05T18:30:00.000Z',
    servings: 2,
    rating: 5,
    note: 'Lovely',
  });
  return created.id as string;
}

describe('export', () => {
  it('needs an account', async () => {
    const { app } = setup();
    expect((await get(app, '/api/transfer/export')).status).toBe(401);
    expect((await upload(app, '', new Uint8Array([1]))).status).toBe(401);
  });

  it('writes only your own recipes, with photos and history', async () => {
    const { app } = setup();
    const { cookie } = await signUp(app, 'ada@example.com');
    const { cookie: other } = await signUp(app, 'bo@example.com');
    await send(app, other, 'POST', '/api/recipes', {
      title: 'Not mine',
      visibility: 'public',
    });
    await makeRecipe(app, cookie);

    const zip = await exportZip(app, cookie);
    const m = await manifest(zip);
    expect(m).toMatchObject({ format: 'opencook-recipes', version: 1 });
    expect(m.recipes).toHaveLength(1);
    const [r] = m.recipes;
    expect(r).toMatchObject({
      title: 'Weeknight dal',
      visibility: 'unlisted',
      note: 'Add lime at the end.',
      cooked: [
        {
          cookedAt: '2026-01-05T18:30:00.000Z',
          servings: 2,
          rating: 5,
          note: 'Lovely',
        },
      ],
    });
    expect((r.ingredients as { line: string }[]).map((i) => i.line)).toEqual([
      '200 g red lentils, rinsed',
      '2 cloves garlic',
      'Salt, to taste',
    ]);
    const photo = r.photo as { file: string };
    expect(readZip(zip).map((e) => e.name)).toContain(photo.file);
  });
});

describe('import', () => {
  it('round-trips an export into a fresh account', async () => {
    const { app } = setup();
    const { cookie } = await signUp(app, 'ada@example.com');
    const id = await makeRecipe(app, cookie);
    const original = await json(await get(app, `/api/recipes/${id}`, cookie));
    const zip = await exportZip(app, cookie);

    const { cookie: fresh } = await signUp(app, 'fresh@example.com');
    const res = await upload(app, fresh, zip);
    expect(res.status).toBe(200);
    const summary = await json(res);
    expect(summary).toMatchObject({
      format: 'opencook',
      skipped: [],
      errors: [],
    });
    const imported = summary.imported as { id: string; title: string }[];
    expect(imported).toEqual([
      { id: expect.any(String), title: 'Weeknight dal' },
    ]);

    const copy = await json(
      await get(app, `/api/recipes/${imported[0].id}`, fresh),
    );
    const same = (r: Record<string, unknown>) => ({
      title: r.title,
      description: r.description,
      servings: r.servings,
      prepMinutes: r.prepMinutes,
      cookMinutes: r.cookMinutes,
      cuisine: r.cuisine,
      tags: r.tags,
      visibility: r.visibility,
      sourceUrl: r.sourceUrl,
      sourceName: r.sourceName,
      steps: r.steps,
      note: r.note,
      timesCooked: r.timesCooked,
      lastCookedAt: r.lastCookedAt,
      createdAt: r.createdAt,
      ingredients: (r.ingredients as Record<string, unknown>[]).map(
        ({ itemId: _i, ...i }) => i,
      ),
    });
    expect(same(copy)).toEqual(same(original));
    expect(copy.imageUrl).toMatch(/^\/api\/images\//);
    expect((await get(app, copy.imageUrl as string)).status).toBe(200);

    // And back out again: the same file.
    const again = await manifest(await exportZip(app, fresh));
    const first = await manifest(zip);
    const strip = (r: Record<string, unknown>) => ({
      ...r,
      photo: null,
      updatedAt: null,
    });
    expect(again.recipes.map(strip)).toEqual(first.recipes.map(strip));
  });

  it('skips likely duplicates, including on a second import', async () => {
    const { app } = setup();
    const { cookie } = await signUp(app, 'ada@example.com');
    await makeRecipe(app, cookie);
    const zip = await exportZip(app, cookie);
    const summary = await json(await upload(app, cookie, zip));
    expect(summary.imported).toEqual([]);
    expect(summary.skipped).toEqual([
      { title: 'Weeknight dal', reason: expect.stringMatching(/already have/) },
    ]);
    const list = await json(await get(app, '/api/recipes', cookie));
    expect(list).toHaveLength(1);
  });

  it('imports a Paprika export, parsing ingredients and keeping photos', async () => {
    const { app } = setup();
    const { cookie } = await signUp(app, 'ada@example.com');
    const summary = await json(
      await upload(
        app,
        cookie,
        fixture('sample.paprikarecipes'),
        'My Recipes.paprikarecipes',
      ),
    );
    expect(summary.format).toBe('paprika');
    expect(summary.errors).toEqual([]);
    const imported = summary.imported as { id: string; title: string }[];
    expect(imported.map((r) => r.title).sort()).toEqual([
      'Overnight oats',
      'Shakshuka',
    ]);
    const id = imported.find((r) => r.title === 'Shakshuka')?.id;
    const r = await json(await get(app, `/api/recipes/${id}`, cookie));
    expect(r).toMatchObject({
      servings: 4,
      tags: ['breakfast', 'vegetarian'],
      note: 'Good with flatbreads.',
      visibility: 'private',
    });
    expect(r.imageUrl).toBeTruthy();
    expect(r.ingredients).toContainEqual(
      expect.objectContaining({ quantity: 2, unit: 'tbsp', name: 'olive oil' }),
    );
    expect(r.ingredients).toContainEqual(
      expect.objectContaining({
        section: 'For the sauce',
        quantity: 1,
        unit: 'tsp',
        name: 'cumin',
      }),
    );
  });

  it('imports Mealie and schema.org files', async () => {
    const { app } = setup();
    const { cookie } = await signUp(app, 'ada@example.com');
    const mealie = await json(
      await upload(app, cookie, fixture('mealie-export.zip')),
    );
    expect(mealie).toMatchObject({ format: 'mealie', errors: [] });
    const [tikka] = mealie.imported as { id: string }[];
    const r = await json(await get(app, `/api/recipes/${tikka.id}`, cookie));
    expect(r.imageUrl).toBeTruthy();
    expect(r.timesCooked).toBe(1);

    const schemaOrg = await json(
      await upload(app, cookie, fixture('schema-org.json'), 'recipes.json'),
    );
    expect(schemaOrg).toMatchObject({ format: 'schema.org', errors: [] });
    expect(schemaOrg.imported).toHaveLength(2);
  });

  it('reports recipes that fail, and imports the rest', async () => {
    const { app } = setup();
    const { cookie } = await signUp(app, 'ada@example.com');
    const file = {
      format: 'opencook-recipes',
      version: 1,
      exportedAt: new Date().toISOString(),
      recipes: [
        { title: 'Good' },
        { title: 'Bad unit', ingredients: [ingredient({ unit: 'furlong' })] },
        { servings: 3 },
      ],
    };
    const summary = await json(
      await upload(
        app,
        cookie,
        new TextEncoder().encode(JSON.stringify(file)),
        'opencook.json',
      ),
    );
    expect(summary.imported).toEqual([
      { id: expect.any(String), title: 'Good' },
    ]);
    expect(summary.errors).toEqual([
      { title: 'Bad unit', error: expect.stringMatching(/Unknown unit/) },
      { title: 'Recipe 3', error: expect.stringMatching(/title/) },
    ]);
  });
});

function ingredient(extra: object) {
  return {
    id: 'a',
    section: null,
    quantity: 1,
    quantityMax: null,
    unit: null,
    name: 'thing',
    preparation: null,
    note: null,
    optional: false,
    scaling: 'linear',
    rawText: null,
    line: '1 thing',
    ...extra,
  };
}

describe('import limits', () => {
  it('refuses files it cannot read', async () => {
    const { app } = setup();
    const { cookie } = await signUp(app, 'ada@example.com');
    const res = await upload(
      app,
      cookie,
      new TextEncoder().encode('hello'),
      'x.txt',
    );
    expect(res.status).toBe(422);
    expect((await json(res)).error).toMatch(/can’t read that file/);
    const missing = await app.request('/api/transfer/import', {
      method: 'POST',
      headers: { cookie, origin },
      body: new FormData(),
    });
    expect(missing.status).toBe(422);
  });

  it('refuses uploads over 200 MB without reading them', async () => {
    const { app } = setup();
    const { cookie } = await signUp(app, 'ada@example.com');
    const chunk = new Uint8Array(1024 * 1024);
    let sent = 0;
    const body = new ReadableStream({
      pull(controller) {
        if (sent++ >= 202) controller.close();
        else controller.enqueue(chunk);
      },
    });
    const res = await app.request('/api/transfer/import', {
      method: 'POST',
      headers: {
        cookie,
        origin,
        'content-type': 'multipart/form-data; boundary=x',
      },
      body,
      duplex: 'half',
    } as RequestInit);
    expect(res.status).toBe(413);
    expect(sent).toBeLessThan(203);
  });

  it('refuses zips with too many files', async () => {
    const { app } = setup();
    const { cookie } = await signUp(app, 'ada@example.com');
    const zip = await writeZip(
      Array.from({ length: 10_001 }, (_, i) => ({
        name: `${i}.paprikarecipe`,
        data: new Uint8Array(0),
        compress: false,
      })),
    );
    const res = await upload(app, cookie, zip);
    expect(res.status).toBe(422);
    expect((await json(res)).error).toMatch(/too many files/);
  });

  it('refuses a gzip bomb', async () => {
    const { app } = setup();
    const { cookie } = await signUp(app, 'ada@example.com');
    const bomb = new Uint8Array(gzipSync(new Uint8Array(30 * 1024 * 1024)));
    const res = await upload(app, cookie, bomb, 'bomb.paprikarecipe');
    expect(res.status).toBe(422);
    expect((await json(res)).error).toMatch(/too large/);
  });

  it('refuses a zip bomb and keeps what was already imported', async () => {
    const { app } = setup();
    const { cookie } = await signUp(app, 'ada@example.com');
    // Declared sizes add up to too much: refused before anything is read.
    const zip = await writeZip(
      Array.from({ length: 21 }, (_, i) => ({
        name: `${String(i).padStart(2, '0')}.json`,
        data: new Uint8Array(1),
      })),
    );
    // Each entry claims 20 MB (under the 25 MB per file).
    const view = new DataView(zip.buffer);
    let at = view.getUint32(zip.length - 6, true);
    for (let i = 0; i < 21; i++) {
      view.setUint32(at + 24, 20 * 1024 * 1024, true);
      at += 46 + 7;
    }
    const res = await upload(app, cookie, zip);
    expect(res.status).toBe(422);
    expect((await json(res)).error).toMatch(/too large once uncompressed/);

    // Inner gzip bombs inside a Paprika zip stop the import part-way.
    const fine = gzipSync(JSON.stringify({ name: 'Fine', directions: 'Go.' }));
    const paprika = await writeZip([
      { name: 'Fine.paprikarecipe', data: new Uint8Array(fine) },
      {
        name: 'Bomb.paprikarecipe',
        data: new Uint8Array(gzipSync(new Uint8Array(30 * 1024 * 1024))),
      },
    ]);
    const summary = await json(await upload(app, cookie, paprika));
    expect(summary.imported).toEqual([
      { id: expect.any(String), title: 'Fine' },
    ]);
    expect(summary.errors).toEqual([
      {
        title: 'The rest of the file',
        error: expect.stringMatching(/too large/),
      },
    ]);
  });
});
