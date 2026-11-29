import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import type { Recipe } from '@opencook/schemas';
import { writeZip } from '../zip.js';
import {
  type ImportItem,
  minutesFrom,
  ingredientsFrom,
  stepsFromText,
} from './fit.js';
import { exportedRecipe, openCookExport } from './opencook.js';
import { openRecipeFile } from './read.js';

const fixture = (name: string) =>
  new Uint8Array(readFileSync(new URL(`../fixtures/${name}`, import.meta.url)));
const json = (v: unknown) => new TextEncoder().encode(JSON.stringify(v));

async function all(bytes: Uint8Array) {
  const file = await openRecipeFile(bytes);
  const items: ImportItem[] = [];
  for await (const item of file.items) items.push(item);
  return { format: file.format, items };
}

function ok(item: ImportItem | undefined) {
  if (!item?.ok) throw new Error(`Not imported: ${JSON.stringify(item)}`);
  return item.value;
}

describe('minutesFrom', () => {
  it.each([
    ['PT1H30M', 90],
    ['1 hr 5 mins', 65],
    ['1 hour 30 minutes', 90],
    ['1h30', 90],
    ['45 min', 45],
    ['20', 20],
    [15, 15],
    ['2 days', 2880],
    ['', null],
    ['soon', null],
  ])('%j → %j', (input, expected) => {
    expect(minutesFrom(input)).toBe(expected);
  });
});

describe('text blocks', () => {
  it('turns headings into sections', () => {
    expect(
      ingredientsFrom(
        ['2 eggs', '', 'For the sauce:', '200 g butter, melted'].map(
          (text) => ({
            text,
          }),
        ),
      ),
    ).toEqual([
      '2 eggs',
      expect.objectContaining({
        section: 'For the sauce',
        quantity: 200,
        unit: 'g',
        name: 'butter',
        preparation: 'melted',
      }),
    ]);
    expect(stepsFromText('1. Mix.\n\nTo serve:\n2) Plate up.')).toEqual([
      'Mix.',
      { section: 'To serve', text: 'Plate up.' },
    ]);
  });
});

describe('Paprika', () => {
  it('reads a .paprikarecipes export', async () => {
    const { format, items } = await all(fixture('sample.paprikarecipes'));
    expect(format).toBe('paprika');
    expect(items).toHaveLength(2);
    const shakshuka = ok(items.find((i) => i.title === 'Shakshuka'));
    expect(shakshuka.recipe).toMatchObject({
      title: 'Shakshuka',
      description: 'Eggs poached in a spiced tomato sauce.',
      servings: 4,
      prepMinutes: 10,
      cookMinutes: 65,
      tags: ['breakfast', 'vegetarian'],
      sourceUrl: 'https://example.com/shakshuka',
      sourceName: 'My Kitchen',
      // It has a photo inside, so the link isn't downloaded.
      imageUrl: null,
    });
    expect(shakshuka.recipe.ingredients.slice(0, 3)).toEqual([
      '2 tbsp olive oil',
      '1 onion, sliced',
      '2 cloves garlic, crushed',
    ]);
    expect(shakshuka.recipe.ingredients[3]).toMatchObject({
      section: 'For the sauce',
      name: 'chopped tomatoes',
    });
    expect(shakshuka.recipe.steps).toHaveLength(3);
    expect(shakshuka.note).toBe('Good with flatbreads.');
    expect(shakshuka.photo?.bytes.slice(0, 2)).toEqual(
      new Uint8Array([0xff, 0xd8]),
    );
    expect(shakshuka.createdAt?.getFullYear()).toBe(2021);

    const oats = ok(items.find((i) => i.title === 'Overnight oats'));
    expect(oats.recipe).toMatchObject({
      servings: 1,
      prepMinutes: 5,
      cookMinutes: null,
      sourceUrl: null,
      steps: ['Mix.', 'Leave in the fridge overnight.'],
    });
    expect(oats.photo).toBeNull();
  });

  it('reads a single gzipped .paprikarecipe', async () => {
    const { format, items } = await all(
      new Uint8Array(
        gzipSync(
          json({
            name: 'Toast',
            ingredients: '1 slice bread',
            directions: 'Toast it.',
          }),
        ),
      ),
    );
    expect(format).toBe('paprika');
    expect(ok(items[0]).recipe.title).toBe('Toast');
  });

  it('reports a broken recipe and carries on', async () => {
    const zip = await writeZip([
      { name: 'Broken.paprikarecipe', data: new TextEncoder().encode('nope') },
      {
        name: 'Fine.paprikarecipe',
        data: new Uint8Array(
          gzipSync(json({ name: 'Fine', directions: 'Go.' })),
        ),
      },
    ]);
    const { items } = await all(zip);
    expect(items[0]).toMatchObject({ title: 'Broken', ok: false });
    expect(ok(items[1]).recipe.title).toBe('Fine');
  });
});

describe('Mealie', () => {
  it('reads a recipe JSON', async () => {
    const { format, items } = await all(fixture('mealie-recipe.json'));
    expect(format).toBe('mealie');
    const r = ok(items[0]);
    expect(r.recipe).toMatchObject({
      title: 'Chicken Tikka Masala',
      servings: 4,
      prepMinutes: 20,
      cookMinutes: 40,
      tags: ['dinner', 'curry'],
      sourceUrl: 'https://example.com/tikka-masala',
      sourceName: 'example.com',
    });
    expect(r.recipe.ingredients).toEqual([
      expect.objectContaining({
        section: 'For the marinade',
        quantity: 500,
        unit: 'g',
        name: 'chicken thighs',
      }),
      expect.objectContaining({
        section: 'For the marinade',
        quantity: 2,
        unit: 'tbsp',
        name: 'garam masala',
      }),
      expect.objectContaining({ section: 'For the sauce', unit: 'can' }),
    ]);
    expect(r.recipe.steps).toEqual([
      {
        section: 'Marinate',
        text: 'Mix the chicken with the garam masala and leave for 30 minutes.',
      },
      { section: 'Marinate', text: 'Simmer in the tomatoes for 20 minutes.' },
    ]);
    expect(r.note).toBe('Tip\nBetter the next day.');
    expect(r.cooked).toEqual([{ cookedAt: '2024-03-01T19:00:00.000Z' }]);
  });

  it('reads an export zip with photos', async () => {
    const { format, items } = await all(fixture('mealie-export.zip'));
    expect(format).toBe('mealie');
    const r = ok(items[0]);
    expect(r.recipe.title).toBe('Chicken Tikka Masala');
    expect(new TextDecoder().decode(r.photo?.bytes.slice(8, 12))).toBe('WEBP');
  });
});

describe('schema.org', () => {
  it('reads every Recipe in a JSON file', async () => {
    const { format, items } = await all(fixture('schema-org.json'));
    expect(format).toBe('schema.org');
    expect(items.map((i) => i.title)).toEqual([
      'Lemon Drizzle Cake',
      'Flapjacks',
    ]);
    expect(ok(items[0]).recipe).toMatchObject({
      servings: 8,
      prepMinutes: 15,
      cookMinutes: 45,
      sourceUrl: 'https://example.com/lemon-drizzle',
      sourceName: 'Mary',
      tags: ['baking', 'cake', 'lemon'],
    });
    expect(ok(items[1]).recipe.steps).toHaveLength(2);
  });
});

describe('openCook', () => {
  const recipe: Recipe = {
    id: 'r1',
    title: 'Dal',
    description: 'Comforting.',
    servings: 2,
    prepMinutes: 5,
    cookMinutes: 25,
    cuisine: 'Indian',
    tags: ['vegan'],
    visibility: 'unlisted',
    sourceUrl: 'https://example.com/dal',
    sourceName: 'Example',
    imageId: 'img1',
    imageUrl: '/api/images/img1',
    imageCredit: { name: 'Jane', url: null, sourceUrl: 'https://pexels.com/1' },
    owner: { id: 'u1', name: 'Ada' },
    mine: true,
    forkedFrom: null,
    ingredients: [
      {
        id: 'lentils',
        section: null,
        quantity: 200,
        quantityMax: null,
        unit: 'g',
        name: 'red lentils',
        itemId: 'item-1',
        preparation: 'rinsed',
        note: null,
        optional: false,
        scaling: 'linear',
        rawText: '200 g red lentils, rinsed',
      },
    ],
    steps: [
      { section: 'Cook', text: 'Simmer {{ing:lentils}}.', timerSeconds: 1200 },
    ],
    note: 'Add lime.',
    lastCookedAt: null,
    timesCooked: 1,
    revision: 3,
    createdAt: '2025-01-02T03:04:05.000Z',
    updatedAt: '2025-02-02T03:04:05.000Z',
  };

  it('round-trips a recipe through an export zip', async () => {
    const exported = exportedRecipe(
      recipe,
      [
        {
          id: 'c',
          cookedAt: '2025-03-01T18:00:00.000Z',
          servings: 2,
          rating: 5,
          note: 'Lovely',
        },
      ],
      'images/img1.webp',
    );
    expect(exported.ingredients?.[0]).toMatchObject({
      line: '200 g red lentils, rinsed',
    });
    expect(exported.ingredients?.[0]).not.toHaveProperty('itemId');
    const zip = await writeZip([
      { name: 'opencook.json', data: json(openCookExport([exported], 'test')) },
      {
        name: 'images/img1.webp',
        data: new Uint8Array([1, 2, 3]),
        compress: false,
      },
    ]);
    const { format, items } = await all(zip);
    expect(format).toBe('opencook');
    const r = ok(items[0]);
    expect(r.recipe).toMatchObject({
      title: 'Dal',
      visibility: 'unlisted',
      cuisine: 'Indian',
      steps: [
        {
          section: 'Cook',
          text: 'Simmer {{ing:lentils}}.',
          timerSeconds: 1200,
        },
      ],
    });
    expect(r.recipe.ingredients[0]).toMatchObject({
      id: 'lentils',
      quantity: 200,
      unit: 'g',
    });
    expect(r.note).toBe('Add lime.');
    expect(r.cooked).toEqual([
      {
        cookedAt: '2025-03-01T18:00:00.000Z',
        servings: 2,
        rating: 5,
        note: 'Lovely',
      },
    ]);
    expect(r.photo).toEqual({
      bytes: new Uint8Array([1, 2, 3]),
      credit: { name: 'Jane', url: null },
      sourceUrl: 'https://pexels.com/1',
    });
    expect(r.createdAt?.toISOString()).toBe('2025-01-02T03:04:05.000Z');
  });

  it('ignores photo paths that leave the export', async () => {
    const exported = exportedRecipe(recipe, [], '../secret.webp');
    const zip = await writeZip([
      { name: 'opencook.json', data: json(openCookExport([exported])) },
    ]);
    expect(ok((await all(zip)).items[0]).photo).toBeNull();
  });

  it('reports bad recipes one by one, and refuses newer versions', async () => {
    const file = openCookExport([
      { title: 'Fine' },
      { title: '', servings: -1 } as never,
    ]);
    const { items } = await all(json(file));
    expect(ok(items[0]).recipe.title).toBe('Fine');
    expect(items[1]).toMatchObject({ ok: false });
    await expect(openRecipeFile(json({ ...file, version: 2 }))).rejects.toThrow(
      /newer openCook/,
    );
  });
});

describe('openRecipeFile', () => {
  it('refuses files it does not know', async () => {
    await expect(openRecipeFile(json({ hello: 'world' }))).rejects.toThrow(
      /can’t read that file/,
    );
    await expect(
      openRecipeFile(new TextEncoder().encode('<html>')),
    ).rejects.toThrow(/can’t read that file/);
  });

  it('reads no more than the recipe limit', async () => {
    const recipes = Array.from({ length: 5 }, (_, i) => ({
      '@type': 'Recipe',
      name: `R${i}`,
    }));
    const file = await openRecipeFile(json(recipes), { maxRecipes: 3 });
    const items: ImportItem[] = [];
    for await (const item of file.items) items.push(item);
    expect(items).toHaveLength(4);
    expect(items[3]).toMatchObject({
      ok: false,
      error: expect.stringMatching(/first 3/),
    });
  });

  it('stops a gzip bomb inside a Paprika export', async () => {
    const zip = await writeZip([
      {
        name: 'Bomb.paprikarecipe',
        data: new Uint8Array(gzipSync(new Uint8Array(2_000_000))),
      },
    ]);
    const file = await openRecipeFile(zip, {
      limits: {
        maxEntries: 10,
        maxEntryBytes: 100_000,
        maxTotalBytes: 1_000_000,
      },
    });
    const read = async () => {
      for await (const _ of file.items) {
        /* reading */
      }
    };
    await expect(read()).rejects.toThrow(/too large/);
  });
});

describe('minutesFrom with hostile input', () => {
  it('answers quickly', () => {
    const start = Date.now();
    minutesFrom('1'.repeat(50_000) + 'x');
    minutesFrom('h' + ' '.repeat(50_000) + '1 x');
    expect(Date.now() - start).toBeLessThan(500);
  });
});
