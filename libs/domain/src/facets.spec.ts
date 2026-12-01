import { describe, expect, it } from 'vitest';
import { recipeFacets } from './facets.js';

const facets = (
  title: string,
  ingredientNames: string[] = [],
  tags: string[] = [],
  totalMinutes: number | null = null,
) => recipeFacets({ title, tags, ingredientNames, totalMinutes });

describe('recipeFacets', () => {
  it('works out the meal from the dish', () => {
    expect(facets('Easy chicken fajitas', ['chicken breasts']).meals).toEqual([
      'dinner',
    ]);
    expect(facets('Chocolate brownies').meals).toEqual(['desserts']);
    expect(facets('Shakshuka', ['eggs']).meals).toEqual(['breakfast']);
    expect(facets('Pea & mint soup').meals).toEqual(['lunch', 'dinner']);
    expect(facets('Mango smoothie').meals).toEqual(['drinks']);
    expect(facets('Smoky bean dip').meals).toEqual(['snacks']);
    expect(facets('Halloumi wrap').meals).toEqual(['lunch']);
  });

  it('lets meal tags decide', () => {
    expect(facets('Granny’s special', [], ['Lunch']).meals).toEqual(['lunch']);
    expect(
      facets('Fajitas', ['chicken'], ['dinner', 'main course']).meals,
    ).toEqual(['dinner']);
  });

  it('finds the main ingredient, ignoring stocks and green beans', () => {
    expect(facets('Fajitas', ['chicken breasts', 'red peppers']).mains).toEqual(
      ['chicken'],
    );
    expect(facets('Bolognese', ['beef mince', 'pancetta']).mains).toEqual([
      'beef',
      'pork',
    ]);
    expect(facets('Veg soup', ['carrots', 'chicken stock']).mains).toEqual([]);
    expect(facets('Salad', ['green beans', 'new potatoes']).mains).toEqual([]);
    expect(facets('Red lentil dal', ['red lentils']).mains).toEqual(['pulses']);
    expect(facets('Fish tacos', ['white fish fillets']).mains).toEqual([
      'fish',
    ]);
  });

  it('takes diets only from tags', () => {
    expect(facets('Red lentil dal', ['red lentils']).diets).toEqual([]);
    expect(facets('Dal', [], ['vegan']).diets).toEqual(['vegan', 'vegetarian']);
    expect(facets('Cake', [], ['Gluten-free', 'dairy free']).diets).toEqual([
      'gluten-free',
      'dairy-free',
    ]);
  });

  it('sorts by how long it takes', () => {
    expect(facets('A', [], [], 25).times).toEqual(['under-30', 'under-60']);
    expect(facets('A', [], [], 45).times).toEqual(['under-60']);
    expect(facets('A', [], [], 90).times).toEqual([]);
    expect(facets('A').times).toEqual([]);
  });
});
