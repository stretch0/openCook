import { buyingAmount, groupIngredients } from './buying.js';

describe('buyingAmount', () => {
  it('buys garlic by the bulb', () => {
    expect(buyingAmount('garlic', 3, 'clove')).toEqual({
      amount: '1 bulb',
      needed: '3 cloves',
    });
    expect(buyingAmount('garlic', 14, 'clove')).toEqual({
      amount: '2 bulbs',
      needed: '14 cloves',
    });
  });

  it('buys fresh herbs by the bunch, not dried ones', () => {
    expect(buyingAmount('flat leaf parsley', 2, 'tbsp')).toEqual({
      amount: '1 bunch',
      needed: '2 tbsp',
    });
    expect(buyingAmount('thyme', 4, 'sprig')).toEqual({
      amount: '1 bunch',
      needed: '4 sprigs',
    });
    expect(buyingAmount('dried oregano', 1, 'tsp').needed).toBeNull();
    expect(buyingAmount('basil', 100, 'g')).toEqual({
      amount: '100 g',
      needed: null,
    });
  });

  it('buys celery by the head and bread by the loaf', () => {
    expect(buyingAmount('celery', 2, 'stick').amount).toBe('1 head');
    expect(buyingAmount('thick slices crusty sourdough', 4, null)).toEqual({
      amount: '1 loaf',
      needed: '4 slices',
    });
    expect(buyingAmount('crusty sourdough', 4, 'slice')).toEqual({
      amount: '1 loaf',
      needed: '4 slices',
    });
  });

  it('rounds things you count up to whole ones', () => {
    expect(buyingAmount('lemon', 0.5, null)).toEqual({
      amount: '1',
      needed: '½',
    });
    expect(buyingAmount('onion', 1.5, null).amount).toBe('2');
    expect(buyingAmount('onion', 2, null)).toEqual({
      amount: '2',
      needed: null,
    });
  });

  it('leaves everything else as it is', () => {
    expect(buyingAmount('chorizo', 75, 'g')).toEqual({
      amount: '75 g',
      needed: null,
    });
    expect(buyingAmount('olive oil', null, null)).toEqual({
      amount: '',
      needed: null,
    });
    expect(buyingAmount('cloves', 4, null).needed).toBeNull();
  });
});

describe('groupIngredients', () => {
  it("adds up a recipe's lines for the same item", () => {
    const groups = groupIngredients([
      { id: 'a', itemId: 'garlic', name: 'garlic', quantity: 2, unit: 'clove' },
      {
        id: 'b',
        itemId: 'beans',
        name: 'butter beans',
        quantity: 2,
        unit: 'can',
      },
      { id: 'c', itemId: 'garlic', name: 'garlic', quantity: 1, unit: 'clove' },
    ]);
    expect(groups).toHaveLength(2);
    expect(groups[0]).toMatchObject({
      key: 'garlic',
      quantity: 3,
      unit: 'clove',
    });
    expect(groups[0].lines.map((l) => l.id)).toEqual(['a', 'c']);
  });

  it("keeps amounts that can't be added apart", () => {
    const groups = groupIngredients([
      { itemId: 'tom', name: 'tomatoes', quantity: 400, unit: 'g' },
      { itemId: 'tom', name: 'tomatoes', quantity: 1, unit: 'can' },
      { itemId: null, name: 'fresh basil', quantity: null, unit: null },
      { itemId: null, name: 'basil', quantity: 1, unit: 'tbsp' },
    ]);
    expect(groups.map((g) => g.key)).toEqual(['tom', 'tom#1', 'name:basil']);
  });
});
