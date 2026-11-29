import { describe, expect, it } from 'vitest';
import {
  cleanSectionName,
  orderedSections,
  sectionNameTaken,
} from './sections.js';
import { AISLE_ORDER, aisleOrder, groupByAisle } from './shopping.js';

const deli = { key: 's-deli', name: 'Deli counter' };
const cakes = { key: 's-cakes', name: 'Bakery counter' };

describe('aisle order with your own sections', () => {
  it('is the same as before without any', () => {
    expect(aisleOrder(['bakery', 'other'])).toEqual(
      aisleOrder(['bakery', 'other'], []),
    );
    expect(aisleOrder(null, [])).toEqual(AISLE_ORDER);
  });

  it('keeps a placed section where it was put', () => {
    const order = aisleOrder(['s-deli', 'produce', ...AISLE_ORDER], ['s-deli']);
    expect(order[0]).toBe('s-deli');
    expect(order[1]).toBe('produce');
    expect(order).toHaveLength(AISLE_ORDER.length + 1);
  });

  it('puts a new section just before Other when Other is last', () => {
    const order = aisleOrder(AISLE_ORDER, ['s-deli', 's-cakes']);
    expect(order.slice(-3)).toEqual(['s-deli', 's-cakes', 'other']);
  });

  it('puts a new section at the end when Other is not last', () => {
    const saved = ['other', ...AISLE_ORDER.filter((a) => a !== 'other')];
    expect(aisleOrder(saved, ['s-deli']).at(-1)).toBe('s-deli');
  });

  it('drops sections that were removed', () => {
    expect(aisleOrder(['s-gone', 'dairy'], [])[0]).toBe('dairy');
  });
});

describe('groupByAisle with your own sections', () => {
  const items = [
    { name: 'Olives', category: 's-deli' },
    { name: 'Milk', category: 'dairy' },
    { name: 'Lost', category: 's-gone' },
  ];

  it('groups into them, by name, in the shop order', () => {
    const groups = groupByAisle(items, ['s-deli', 'dairy'], [deli]);
    expect(groups.map((g) => g.name)).toEqual([
      'Deli counter',
      'Dairy & eggs',
      'Other',
    ]);
    expect(groups[2].items[0].name).toBe('Lost');
  });

  it('files lines in an unknown section under Other', () => {
    const groups = groupByAisle(items, null);
    expect(groups.map((g) => g.category)).toEqual(['dairy', 'other']);
    expect(groups[1].items.map((i) => i.name)).toEqual(['Olives', 'Lost']);
  });
});

describe('orderedSections', () => {
  it('names every section and marks your own', () => {
    const sections = orderedSections(['s-cakes', 'bakery'], [deli, cakes]);
    expect(sections[0]).toEqual({
      key: 's-cakes',
      name: 'Bakery counter',
      custom: true,
    });
    expect(sections[1]).toEqual({
      key: 'bakery',
      name: 'Bakery',
      custom: false,
    });
    expect(sections.at(-2)).toEqual({
      key: 's-deli',
      name: 'Deli counter',
      custom: true,
    });
    expect(sections.at(-1)?.key).toBe('other');
    expect(sections).toHaveLength(AISLE_ORDER.length + 2);
  });
});

describe('section names', () => {
  it('tidies spaces', () => {
    expect(cleanSectionName('  Deli   counter ')).toBe('Deli counter');
  });

  it('spots names already in use', () => {
    expect(sectionNameTaken('fruit and veg', [])).toBe(true);
    expect(sectionNameTaken('BAKERY', [])).toBe(true);
    expect(sectionNameTaken('deli  counter', [deli])).toBe(true);
    expect(sectionNameTaken('Deli counter', [deli], 's-deli')).toBe(false);
    expect(sectionNameTaken('Fishmonger', [deli])).toBe(false);
  });
});

describe('long names', () => {
  it('compare in linear time', () => {
    const start = Date.now();
    sectionNameTaken(' '.repeat(50_000) + 'x', [], undefined);
    expect(Date.now() - start).toBeLessThan(500);
  });
});
