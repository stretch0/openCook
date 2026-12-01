import { recipeKind } from './recipe-kind.js';

/**
 * What a recipe is, for filtering: which meal, its main ingredient, diets it
 * suits and how long it takes. Meal and main ingredient are worked out from
 * the title, tags and ingredients; diets come only from tags, because a wrong
 * guess could hurt someone with an allergy.
 */
export const MEALS = [
  'breakfast',
  'lunch',
  'dinner',
  'snacks',
  'desserts',
  'drinks',
] as const;
export type Meal = (typeof MEALS)[number];

export const MAINS = [
  'chicken',
  'beef',
  'pork',
  'lamb',
  'fish',
  'pulses',
] as const;
export type Main = (typeof MAINS)[number];

export const DIETS = [
  'vegetarian',
  'vegan',
  'gluten-free',
  'dairy-free',
] as const;
export type Diet = (typeof DIETS)[number];

export const TIMES = ['under-30', 'under-60'] as const;
export type TimeFacet = (typeof TIMES)[number];

export const FACET_LABELS = {
  meal: {
    breakfast: 'Breakfast',
    lunch: 'Lunch',
    dinner: 'Dinner',
    snacks: 'Snacks',
    desserts: 'Desserts',
    drinks: 'Drinks',
  },
  main: {
    chicken: 'Chicken',
    beef: 'Beef',
    pork: 'Pork',
    lamb: 'Lamb',
    fish: 'Fish & seafood',
    pulses: 'Beans & pulses',
  },
  diet: {
    vegetarian: 'Vegetarian',
    vegan: 'Vegan',
    'gluten-free': 'Gluten-free',
    'dairy-free': 'Dairy-free',
  },
  time: { 'under-30': 'Under 30 min', 'under-60': 'Under an hour' },
} as const;

export type RecipeFacets = {
  meals: Meal[];
  mains: Main[];
  diets: Diet[];
  times: TimeFacet[];
};

const MEAL_TAGS: Record<string, Meal> = {
  breakfast: 'breakfast',
  brunch: 'breakfast',
  lunch: 'lunch',
  dinner: 'dinner',
  supper: 'dinner',
  tea: 'dinner',
  main: 'dinner',
  mains: 'dinner',
  'main course': 'dinner',
  snack: 'snacks',
  snacks: 'snacks',
  starter: 'snacks',
  starters: 'snacks',
  appetiser: 'snacks',
  appetizer: 'snacks',
  dessert: 'desserts',
  desserts: 'desserts',
  pudding: 'desserts',
  puddings: 'desserts',
  drink: 'drinks',
  drinks: 'drinks',
  cocktail: 'drinks',
  cocktails: 'drinks',
};

const DIET_TAGS: Record<string, Diet[]> = {
  vegetarian: ['vegetarian'],
  veggie: ['vegetarian'],
  vegan: ['vegan', 'vegetarian'],
  'plant-based': ['vegan', 'vegetarian'],
  'plant based': ['vegan', 'vegetarian'],
  'gluten-free': ['gluten-free'],
  'gluten free': ['gluten-free'],
  gf: ['gluten-free'],
  coeliac: ['gluten-free'],
  'dairy-free': ['dairy-free'],
  'dairy free': ['dairy-free'],
  'lactose-free': ['dairy-free'],
};

const MAIN_WORDS: [Main, string[]][] = [
  ['chicken', ['chicken', 'turkey', 'poussin']],
  ['beef', ['beef', 'steak', 'brisket', 'mince', 'oxtail', 'veal']],
  [
    'pork',
    [
      'pork',
      'bacon',
      'ham',
      'sausage',
      'chorizo',
      'pancetta',
      'prosciutto',
      'gammon',
      'salami',
      'lardons',
    ],
  ],
  ['lamb', ['lamb', 'mutton']],
  [
    'fish',
    [
      'fish',
      'salmon',
      'cod',
      'haddock',
      'tuna',
      'prawn',
      'shrimp',
      'mackerel',
      'sea bass',
      'seafood',
      'mussel',
      'crab',
      'lobster',
      'squid',
      'calamari',
      'trout',
      'sardine',
      'anchovy',
      'scallop',
      'hake',
      'pollock',
      'monkfish',
      'clam',
    ],
  ],
  [
    'pulses',
    ['lentil', 'chickpea', 'bean', 'tofu', 'tempeh', 'split pea', 'edamame'],
  ],
];

/** Flavourings that don't make a dish chicken or fish ("chicken stock"). */
const FLAVOURING =
  /\b(stock|broth|bouillon|gravy|sauce|paste|fat|dripping|granules)\b/;
// Not pulses: green beans, coffee beans, vanilla beans, jelly beans.
const NOT_PULSES =
  /\b(green|french|runner|string|coffee|vanilla|jelly|cocoa)\s+beans?\b/;

const wordsRe = (words: string[]) =>
  new RegExp(
    `(?:^|[^a-z])(?:${words.map((w) => `${w}s?`).join('|')})(?![a-z])`,
  );
const MAIN_RES = MAIN_WORDS.map(([m, w]) => [m, wordsRe(w)] as const);

const SNACK = wordsRe([
  'snack',
  'dip',
  'hummus',
  'houmous',
  'bite',
  'energy ball',
  'crisp',
  'popcorn',
  'flapjack',
  'nachos',
  'bruschetta',
]);
const LUNCH = wordsRe([
  'sandwich',
  'wrap',
  'toastie',
  'panini',
  'quiche',
  'frittata',
  'bagel',
]);

export function recipeFacets(recipe: {
  title: string;
  tags: readonly string[];
  ingredientNames: readonly string[];
  totalMinutes: number | null;
}): RecipeFacets {
  const tags = recipe.tags.map((t) => t.trim().toLowerCase());
  const title = recipe.title.toLowerCase();

  // Main ingredients: from the ingredient list, then the title.
  const names = recipe.ingredientNames
    .map((n) => n.toLowerCase())
    .filter((n) => !FLAVOURING.test(n));
  const mains = MAIN_RES.filter(([main, re]) =>
    [...names, title].some(
      (n) => re.test(n) && !(main === 'pulses' && NOT_PULSES.test(n)),
    ),
  ).map(([m]) => m);

  // Meals: tags decide when there are any; otherwise, the sort of dish.
  let meals = [...new Set(tags.map((t) => MEAL_TAGS[t]).filter(Boolean))];
  if (!meals.length) {
    const kind = recipeKind(recipe.title, recipe.tags);
    if (kind === 'breakfast') meals = ['breakfast'];
    else if (kind === 'bake') meals = ['desserts'];
    else if (kind === 'drink') meals = ['drinks'];
    else if (SNACK.test(title)) meals = ['snacks'];
    else if (LUNCH.test(title)) meals = ['lunch'];
    else if (kind === 'soup' || kind === 'salad') meals = ['lunch', 'dinner'];
    else if (kind !== 'bread' && (kind !== 'other' || mains.length))
      meals = ['dinner'];
  }

  const diets = [...new Set(tags.flatMap((t) => DIET_TAGS[t] ?? []))];

  const m = recipe.totalMinutes;
  const times: TimeFacet[] =
    m == null || m <= 0
      ? []
      : m <= 30
        ? ['under-30', 'under-60']
        : m <= 60
          ? ['under-60']
          : [];

  return { meals, mains, diets, times };
}
