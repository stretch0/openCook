import {
  bestUnit,
  compatibleUnits,
  convert,
  convertForCook,
  convertRangeForCook,
  findUnit,
  roundForCook,
} from './units.js';

describe('units', () => {
  it('finds units by their many spellings', () => {
    expect(findUnit('Tablespoons')?.code).toBe('tbsp');
    expect(findUnit('T')?.code).toBe('tbsp');
    expect(findUnit('t')?.code).toBe('tsp');
    expect(findUnit('grams')?.code).toBe('g');
    expect(findUnit('tins')?.code).toBe('can');
    expect(findUnit('onion')).toBeUndefined();
  });

  it('converts within a dimension only', () => {
    expect(convert(1, 'kg', 'g')).toBe(1000);
    expect(convert(3, 'tsp', 'tbsp')).toBeCloseTo(1);
    expect(compatibleUnits('g', 'ml')).toBe(false);
    expect(compatibleUnits('clove', 'clove')).toBe(true);
    expect(compatibleUnits('clove', 'can')).toBe(false);
    expect(() => convert(1, 'g', 'ml')).toThrow();
  });

  it('picks a sensible unit to show', () => {
    expect(bestUnit(1500, 'g')).toEqual({ quantity: 1.5, unit: 'kg' });
    expect(bestUnit(6, 'tsp').unit).toBe('tbsp');
    expect(bestUnit(6, 'tsp').quantity).toBeCloseTo(2);
    expect(bestUnit(16, 'tbsp').unit).toBe('cup');
    expect(bestUnit(250, 'ml', 'imperial').unit).toBe('cup');
    expect(bestUnit(2, 'cup', 'metric').unit).toBe('ml');
    expect(bestUnit(500, 'g', 'imperial').unit).toBe('lb');
    expect(bestUnit(4, 'oz', 'metric').quantity).toBeCloseTo(113.4, 1);
    expect(bestUnit(2, 'tbsp', 'metric').unit).toBe('tbsp');
    expect(bestUnit(3, 'clove', 'imperial')).toEqual({
      quantity: 3,
      unit: 'clove',
    });
  });
});

describe('roundForCook', () => {
  it.each([
    [1.375, 'g', 1.5],
    [0.24, 'g', 0.2],
    [7.3, 'g', 7.5],
    [14.6, 'g', 15],
    [59.1, 'ml', 60],
    [236.6, 'ml', 235],
    [453.6, 'g', 450],
    [1.134, 'kg', 1.15],
    [3, 'mg', 3],
    [1.76, 'oz', 1.75],
    [1.32, 'lb', 4 / 3],
    [0.1, 'tsp', 1 / 8],
    [14.1, 'oz', 14],
  ])('%s %s → %s', (quantity, unit, expected) => {
    expect(roundForCook(quantity, unit)).toBeCloseTo(expected, 6);
  });

  it('leaves counts alone', () => {
    expect(roundForCook(1.37, 'clove')).toBe(1.37);
  });
});

describe('convertForCook', () => {
  it('converts US measures for a metric reader, rounded', () => {
    expect(convertForCook(1, 'cup', 'metric')).toEqual({
      quantity: 235,
      unit: 'ml',
      converted: true,
    });
    expect(convertForCook(1.375, 'oz', 'metric')).toEqual({
      quantity: 40,
      unit: 'g',
      converted: true,
    });
    expect(convertForCook(200, 'g', 'imperial')).toEqual({
      quantity: 7,
      unit: 'oz',
      converted: true,
    });
  });

  it("leaves amounts already in the reader's measures, and spoons", () => {
    expect(convertForCook(1.375, 'g', 'metric')).toEqual({
      quantity: 1.375,
      unit: 'g',
      converted: false,
    });
    expect(convertForCook(8, 'tbsp', 'metric')).toMatchObject({
      quantity: 8,
      unit: 'tbsp',
      converted: false,
    });
  });

  it('keeps a range in one unit', () => {
    expect(convertRangeForCook(2, 3, 'cup', 'metric')).toEqual({
      quantity: 470,
      quantityMax: 710,
      unit: 'ml',
      converted: true,
    });
  });
});
