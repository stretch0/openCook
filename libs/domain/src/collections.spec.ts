import {
  coverRecipe,
  moveBy,
  reorder,
  sameCollectionName,
} from './collections.js';

describe('reorder', () => {
  it('uses the order asked for', () => {
    expect(reorder(['a', 'b', 'c'], ['c', 'a', 'b'])).toEqual(['c', 'a', 'b']);
  });

  it('keeps ids not mentioned at the end, in their old order', () => {
    expect(reorder(['a', 'b', 'c', 'd'], ['d', 'b'])).toEqual([
      'd',
      'b',
      'a',
      'c',
    ]);
  });

  it('ignores unknown ids and repeats', () => {
    expect(reorder(['a', 'b'], ['x', 'b', 'b', 'a', 'y'])).toEqual(['b', 'a']);
    expect(reorder([], ['x'])).toEqual([]);
  });
});

describe('moveBy', () => {
  it('moves up and down', () => {
    expect(moveBy(['a', 'b', 'c'], 'c', -1)).toEqual(['a', 'c', 'b']);
    expect(moveBy(['a', 'b', 'c'], 'a', 1)).toEqual(['b', 'a', 'c']);
    expect(moveBy(['a', 'b', 'c'], 'a', 2)).toEqual(['b', 'c', 'a']);
  });

  it('stops at either end', () => {
    expect(moveBy(['a', 'b', 'c'], 'a', -1)).toEqual(['a', 'b', 'c']);
    expect(moveBy(['a', 'b', 'c'], 'b', 10)).toEqual(['a', 'c', 'b']);
  });

  it('leaves the order alone for an unknown id', () => {
    expect(moveBy(['a', 'b'], 'x', 1)).toEqual(['a', 'b']);
  });
});

describe('coverRecipe', () => {
  it('picks the first recipe with a photo', () => {
    expect(
      coverRecipe([
        { id: 'a', imageUrl: null },
        { id: 'b', imageUrl: '/b.webp' },
        { id: 'c', imageUrl: '/c.webp' },
      ])?.id,
    ).toBe('b');
  });

  it('falls back to the first recipe, or none', () => {
    expect(
      coverRecipe([
        { id: 'a', imageUrl: null },
        { id: 'b', imageUrl: null },
      ])?.id,
    ).toBe('a');
    expect(coverRecipe([])).toBeNull();
  });
});

describe('sameCollectionName', () => {
  it('ignores case and spacing', () => {
    expect(sameCollectionName('Batch cook', ' batch  COOK ')).toBe(true);
    expect(sameCollectionName('Weeknight', 'Weekend')).toBe(false);
  });
});
