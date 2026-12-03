import {
  compoundParts,
  displayAmount,
  ingredientInMeasures,
  ingredientLineInMeasures,
  ingredientLine,
  parseIngredientLine,
  scaleAmount,
  splitCompoundIngredient,
  splitLeadingPreparation,
  servingsFactor,
} from './ingredient.js';

const parse = (line: string) => {
  const { rawText: _, ...rest } = parseIngredientLine(line);
  return rest;
};

describe('parseIngredientLine', () => {
  it('reads amount, unit, name and preparation', () => {
    expect(parse('1 ½ cups plain flour, sifted')).toEqual({
      quantity: 1.5,
      quantityMax: null,
      unit: 'cup',
      name: 'plain flour',
      preparation: 'sifted',
      note: null,
      optional: false,
      scaling: 'linear',
    });
  });

  it('reads ranges', () => {
    expect(parse('2-3 cloves garlic, crushed')).toMatchObject({
      quantity: 2,
      quantityMax: 3,
      unit: 'clove',
      name: 'garlic',
      preparation: 'crushed',
    });
    expect(parse('2 to 3 tbsp olive oil')).toMatchObject({
      quantity: 2,
      quantityMax: 3,
      unit: 'tbsp',
    });
  });

  it('reads units stuck to the number', () => {
    expect(parse('200g unsalted butter')).toMatchObject({
      quantity: 200,
      unit: 'g',
      name: 'unsalted butter',
    });
    expect(parse('1.5kg potatoes')).toMatchObject({
      quantity: 1.5,
      unit: 'kg',
      name: 'potatoes',
    });
  });

  it('keeps sizes as notes', () => {
    expect(parse('1 (400g) can chopped tomatoes')).toMatchObject({
      quantity: 1,
      unit: 'can',
      name: 'chopped tomatoes',
      note: '400g',
    });
    expect(parse('2 x 400g tins chickpeas, drained')).toMatchObject({
      quantity: 2,
      unit: 'can',
      name: 'chickpeas',
      note: '400g',
      preparation: 'drained',
    });
    expect(parse('1 14-oz can coconut milk')).toMatchObject({
      unit: 'can',
      note: '14 oz',
      name: 'coconut milk',
    });
    expect(parse('2 400g potatoes')).toMatchObject({
      quantity: 2,
      unit: null,
      name: '400g potatoes',
    });
  });

  it('handles things with no unit', () => {
    expect(parse('3 large eggs')).toMatchObject({
      quantity: 3,
      unit: null,
      name: 'large eggs',
    });
    expect(parse('Salt and pepper, to taste')).toMatchObject({
      quantity: null,
      name: 'Salt and pepper',
      scaling: 'to_taste',
    });
    expect(parse('a pinch of salt')).toMatchObject({
      quantity: 1,
      unit: 'pinch',
      name: 'salt',
    });
    expect(parse('fresh basil')).toMatchObject({
      quantity: null,
      name: 'fresh basil',
    });
  });

  it('spots optional ingredients and US abbreviations', () => {
    expect(parse('1 tsp chilli flakes (optional)')).toMatchObject({
      optional: true,
      unit: 'tsp',
      name: 'chilli flakes',
    });
    expect(parse('2 T butter')).toMatchObject({ unit: 'tbsp', name: 'butter' });
    expect(parse('1 t salt')).toMatchObject({ unit: 'tsp', name: 'salt' });
    expect(parse('1 tomato')).toMatchObject({ unit: null, name: 'tomato' });
    expect(parse('4 fl oz milk')).toMatchObject({ unit: 'floz', name: 'milk' });
    expect(parse('1 loaf sourdough')).toMatchObject({
      unit: 'loaf',
      name: 'sourdough',
    });
  });

  it('keeps the original line', () => {
    expect(parseIngredientLine('  - 1 onion ').rawText).toBe('- 1 onion');
  });
});

describe('scaling', () => {
  it('scales linear amounts and leaves fixed ones', () => {
    const factor = servingsFactor(4, 6);
    expect(scaleAmount({ quantity: 200, unit: 'g' }, factor).quantity).toBe(
      300,
    );
    expect(
      scaleAmount(
        { quantity: 1, unit: 'leaf', scaling: 'fixed' as const },
        factor,
      ).quantity,
    ).toBe(1);
    expect(
      scaleAmount({ quantity: 2, quantityMax: 3, unit: 'clove' }, 2),
    ).toMatchObject({ quantity: 4, quantityMax: 6 });
  });

  it('shows scaled amounts in friendly units', () => {
    expect(displayAmount({ quantity: 2, unit: 'tsp' }, 1.5)).toBe('1 tbsp');
    expect(displayAmount({ quantity: 600, unit: 'g' }, 2)).toBe('1.2 kg');
    expect(displayAmount({ quantity: 1, unit: 'cup' }, 0.5)).toBe('½ cup');
    expect(displayAmount({ quantity: 1, unit: 'cup' }, 1, 'metric')).toBe(
      '235 ml',
    );
    expect(displayAmount({ quantity: 3, unit: null }, 1 / 3)).toBe('1');
    expect(displayAmount({ quantity: null, unit: null }, 2)).toBe('');
  });
});

describe('ingredientLine', () => {
  it.each([
    '1 ½ cups plain flour, sifted',
    '2-3 cloves garlic, crushed',
    '200 g butter',
    '3 eggs',
    'Salt, to taste',
    '1 tsp chilli flakes (optional)',
  ])('round-trips "%s"', (line) => {
    const parsed = parseIngredientLine(line);
    expect(parseIngredientLine(ingredientLine(parsed))).toEqual({
      ...parsed,
      rawText: ingredientLine(parsed),
    });
  });
});

describe('hostile input', () => {
  it('stays fast on long runs of spaces', () => {
    const started = Date.now();
    parseIngredientLine('1' + ' '.repeat(100_000) + 'x');
    parseIngredientLine('salt,' + ' '.repeat(100_000) + 'optional!');
    expect(Date.now() - started).toBeLessThan(1000);
  });
});

describe('repeated brackets', () => {
  it('stays fast on many unclosed brackets', () => {
    const started = Date.now();
    parseIngredientLine('(' + '(('.repeat(50_000));
    expect(Date.now() - started).toBeLessThan(1000);
  });
});

describe('names you can shop for', () => {
  const parts = (line: string) => {
    const p = parseIngredientLine(line);
    return [p.quantity, p.unit, p.name, p.preparation, p.note];
  };

  it('reads a piece by its size as one piece', () => {
    expect(parts('Thumb-size piece fresh ginger')).toEqual([
      1,
      'piece',
      'fresh ginger',
      null,
      'thumb-size',
    ]);
    expect(parts('1 thumb-sized piece of ginger, grated')).toEqual([
      1,
      'piece',
      'ginger',
      'grated',
      'thumb-sized',
    ]);
    expect(parts('a thumb of ginger')).toEqual([
      1,
      'piece',
      'ginger',
      null,
      'thumb',
    ]);
    expect(parts('2 cm piece ginger, peeled')).toEqual([
      1,
      'piece',
      'ginger',
      'peeled',
      '2 cm',
    ]);
    expect(parts('small knob of butter')).toEqual([
      1,
      'knob',
      'butter',
      null,
      'small',
    ]);
  });

  it('leaves sizes alone when there is no piece', () => {
    expect(parts('1 large onion')).toEqual([
      1,
      null,
      'large onion',
      null,
      null,
    ]);
    expect(parts('2 small courgettes')).toEqual([
      2,
      null,
      'small courgettes',
      null,
      null,
    ]);
  });

  it('moves a preparation at the start to the preparation', () => {
    expect(parts('Thinly sliced spring onions')).toEqual([
      null,
      null,
      'spring onions',
      'thinly sliced',
      null,
    ]);
    expect(parts('2 finely chopped shallots, to serve')).toEqual([
      2,
      null,
      'shallots',
      'finely chopped, to serve',
      null,
    ]);
    expect(parts('Steamed rice')).toEqual([
      null,
      null,
      'rice',
      'steamed',
      null,
    ]);
  });

  it('keeps products whose name is a preparation', () => {
    expect(parseIngredientLine('400 g chopped tomatoes').name).toBe(
      'chopped tomatoes',
    );
    expect(parseIngredientLine('500 g minced beef').name).toBe('minced beef');
    expect(parseIngredientLine('1 tsp ground cumin').name).toBe('ground cumin');
    expect(parseIngredientLine('Grated parmesan').name).toBe('Grated parmesan');
    expect(splitLeadingPreparation('sliced bread')).toEqual({
      name: 'sliced bread',
      preparation: null,
    });
  });

  it('finds two things written as one', () => {
    expect(compoundParts('spring onions and steamed rice')).toEqual([
      'spring onions',
      'steamed rice',
    ]);
    expect(compoundParts('salt & pepper')).toEqual(['salt', 'pepper']);
    expect(compoundParts('salt, pepper and oil')).toBeNull();
    expect(compoundParts('olive oil')).toBeNull();
  });

  it('splits two known things into two ingredients', () => {
    const known = new Set(['spring onions', 'rice', 'salt', 'pepper']);
    const isKnown = (n: string) => known.has(n.toLowerCase());
    const split = (line: string) =>
      splitCompoundIngredient(parseIngredientLine(line), isKnown).map((i) => [
        i.name,
        i.preparation,
      ]);
    expect(split('Thinly sliced spring onions and steamed rice')).toEqual([
      ['spring onions', 'thinly sliced'],
      ['rice', 'steamed'],
    ]);
    expect(split('Salt and pepper')).toEqual([
      ['Salt', null],
      ['pepper', null],
    ]);
    expect(split('Fish and chips')).toEqual([['Fish and chips', null]]);
    expect(split('2 salt and pepper')).toHaveLength(1);
  });
});

describe('ingredientInMeasures', () => {
  it.each([
    ['1 cup milk', '235 ml milk'],
    ['4 oz cheddar, grated', '115 g cheddar, grated'],
    ['2-3 cups stock', '470-710 ml stock'],
    ['2 tbsp butter', '2 tbsp butter'],
    ['3 cloves garlic', '3 cloves garlic'],
    ['200 g flour', '200 g flour'],
  ])('%s → %s for a metric cook', (line, expected) => {
    expect(ingredientLineInMeasures(line, 'metric')).toBe(expected);
  });

  it('converts for a US cook', () => {
    expect(ingredientLineInMeasures('300 ml double cream', 'imperial')).toBe(
      '1 ¼ cups double cream',
    );
  });

  it('reads unit spellings on structured ingredients', () => {
    expect(
      ingredientInMeasures(
        { quantity: 1.375, unit: 'ounces', name: 'parmesan' },
        'metric',
      ),
    ).toEqual({
      quantity: 40,
      quantityMax: undefined,
      unit: 'g',
      name: 'parmesan',
    });
  });

  it('shows converted amounts rounded', () => {
    expect(displayAmount({ quantity: 0.25, unit: 'cup' }, 1, 'metric')).toBe(
      '60 ml',
    );
    expect(displayAmount({ quantity: 0.05, unit: 'oz' }, 1, 'metric')).toBe(
      '1.5 g',
    );
  });
});
