import { CATALOGUE } from './catalogue.js';
import { normalItemKey } from './items.js';
import {
  TROLLEY_MS,
  inTrolley,
  aisleOrder,
  combineAmounts,
  groupByAisle,
  guessCategory,
} from './shopping.js';

describe('combineAmounts', () => {
  it('adds amounts in the same or compatible units', () => {
    expect(
      combineAmounts({ quantity: 2, unit: null }, { quantity: 3, unit: null }),
    ).toEqual({ quantity: 5, unit: null });
    expect(
      combineAmounts({ quantity: 200, unit: 'g' }, { quantity: 1, unit: 'kg' }),
    ).toEqual({ quantity: 1.2, unit: 'kg' });
    expect(
      combineAmounts(
        { quantity: 2, unit: 'clove' },
        { quantity: 1, unit: 'clove' },
      ),
    ).toEqual({ quantity: 3, unit: 'clove' });
  });

  it('keeps an amount when the other has none', () => {
    expect(
      combineAmounts(
        { quantity: null, unit: null },
        { quantity: 2, unit: 'l' },
      ),
    ).toEqual({ quantity: 2, unit: 'l' });
    expect(
      combineAmounts(
        { quantity: 1, unit: 'l' },
        { quantity: null, unit: null },
      ),
    ).toEqual({ quantity: 1, unit: 'l' });
    expect(
      combineAmounts(
        { quantity: null, unit: null },
        { quantity: null, unit: null },
      ),
    ).toEqual({ quantity: null, unit: null });
  });

  it('refuses amounts that cannot be added', () => {
    expect(
      combineAmounts(
        { quantity: 2, unit: 'can' },
        { quantity: 400, unit: 'g' },
      ),
    ).toBeNull();
    expect(
      combineAmounts({ quantity: 2, unit: null }, { quantity: 400, unit: 'g' }),
    ).toBeNull();
    expect(
      combineAmounts(
        { quantity: 1, unit: 'cup' },
        { quantity: 100, unit: 'g' },
      ),
    ).toBeNull();
  });
});

describe('groupByAisle', () => {
  it('orders aisles like a walk round the shop', () => {
    const groups = groupByAisle([
      { name: 'soap', category: 'personal' },
      { name: 'apples', category: 'produce' },
      { name: 'thing', category: 'mystery' },
      { name: 'pears', category: 'produce' },
    ]);
    expect(groups.map((g) => [g.name, g.items.map((i) => i.name)])).toEqual([
      ['Fruit & veg', ['apples', 'pears']],
      ['Toiletries & health', ['soap']],
      ['Other', ['thing']],
    ]);
  });
});

describe('aisle order', () => {
  it('fills in a partial household order', () => {
    const order = aisleOrder(['frozen', 'nonsense', 'produce', 'frozen']);
    expect(order.slice(0, 3)).toEqual(['frozen', 'produce', 'meat']);
    expect(order).toHaveLength(12);
  });

  it('groups in the household order', () => {
    const groups = groupByAisle(
      [
        { name: 'peas', category: 'frozen' },
        { name: 'apples', category: 'produce' },
      ],
      ['frozen'],
    );
    expect(groups.map((g) => g.category)).toEqual(['frozen', 'produce']);
  });
});

describe('guessCategory', () => {
  const known = CATALOGUE.map((c) => ({
    keys: [c.name, ...c.aliases].map(normalItemKey),
    category: c.category,
  }));

  it.each([
    ['cherry vine tomatoes', 'produce'],
    ['smoked streaky bacon', 'meat'],
    ['Greek-style natural yoghurt', 'dairy'],
    ['sparkling elderflower water', 'drinks'],
    ['tinned tomatoes, chopped', 'pantry'],
    ['wholemeal pitta', 'bakery'],
    ['fabric softener sheets', 'household'],
    ['xylophone', 'other'],
  ])('puts %s in %s', (name, category) => {
    expect(guessCategory(name, known)).toBe(category);
  });
});

describe('inTrolley', () => {
  const now = new Date('2026-12-03T12:00:00Z');
  it('keeps things ticked this trip in the trolley', () => {
    expect(inTrolley('2026-12-03T11:30:00Z', now)).toBe(true);
    expect(inTrolley(new Date(now.getTime() - TROLLEY_MS - 1), now)).toBe(
      false,
    );
    expect(inTrolley(null, now)).toBe(false);
  });
});
