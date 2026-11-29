import { describe, expect, it } from 'vitest';
import { recipeKind } from './recipe-kind.js';

describe('recipeKind', () => {
  it.each([
    ['Chickpea & spinach curry', 'stew'],
    ['Red lentil dal', 'stew'],
    ['Tomato spaghetti', 'pasta'],
    ['Lemon roast chicken', 'meat'],
    ['Fish tacos', 'fish'],
    ['Chicken noodle soup', 'soup'],
    ['Salmon salad with dill', 'salad'],
    ['Chocolate brownies', 'bake'],
    ['Overnight oats', 'breakfast'],
    ['Shakshuka', 'breakfast'],
    ['No-knead focaccia', 'bread'],
    ['Mango smoothie', 'drink'],
    ['King prawns with garlic', 'fish'],
    ['Stuffed peppers', 'other'],
  ])('%s is %s', (title, kind) => {
    expect(recipeKind(title)).toBe(kind);
  });

  it('matches whole words only', () => {
    expect(recipeKind('Codfather sandwich')).toBe('other');
    expect(recipeKind('Hamptons platter')).toBe('other');
  });

  it('trusts tags over the title', () => {
    expect(recipeKind('Granny’s special', ['dessert'])).toBe('bake');
    expect(recipeKind('Chicken pie', ['baking'])).toBe('bake');
  });
});
