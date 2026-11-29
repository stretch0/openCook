/**
 * What sort of dish a recipe is, guessed from its title and tags, so a recipe
 * without a photo can still get a fitting picture.
 */
export type RecipeKind =
  | 'soup'
  | 'stew'
  | 'salad'
  | 'pasta'
  | 'bake'
  | 'bread'
  | 'breakfast'
  | 'drink'
  | 'fish'
  | 'meat'
  | 'other';

/** Checked in order: the shape of the dish wins over what's in it ("chicken soup" is soup). */
const KINDS: [RecipeKind, string[]][] = [
  [
    'drink',
    [
      'smoothie',
      'cocktail',
      'drink',
      'lemonade',
      'juice',
      'latte',
      'milkshake',
      'mocktail',
    ],
  ],
  [
    'soup',
    [
      'soup',
      'broth',
      'chowder',
      'bisque',
      'gazpacho',
      'minestrone',
      'pho',
      'laksa',
      'ramen',
    ],
  ],
  [
    'stew',
    [
      'curry',
      'dal',
      'dahl',
      'daal',
      'dhal',
      'chilli',
      'chili',
      'stew',
      'tagine',
      'korma',
      'masala',
      'casserole',
      'goulash',
      'ragu',
      'risotto',
      'jambalaya',
      'gumbo',
      'hotpot',
      'biryani',
      'paella',
      'tikka',
      'vindaloo',
      'jalfrezi',
      'rendang',
    ],
  ],
  [
    'salad',
    [
      'salad',
      'slaw',
      'coleslaw',
      'tabbouleh',
      'poke',
      'fattoush',
      'panzanella',
    ],
  ],
  [
    'pasta',
    [
      'pasta',
      'spaghetti',
      'linguine',
      'penne',
      'lasagne',
      'lasagna',
      'macaroni',
      'mac and cheese',
      'tagliatelle',
      'fettuccine',
      'rigatoni',
      'gnocchi',
      'ravioli',
      'tortellini',
      'orzo',
      'carbonara',
      'bolognese',
      'noodle',
      'udon',
      'pad thai',
      'chow mein',
      'lo mein',
      'pappardelle',
      'conchiglie',
      'fusilli',
      'farfalle',
    ],
  ],
  [
    'breakfast',
    [
      'breakfast',
      'brunch',
      'egg',
      'omelette',
      'omelet',
      'frittata',
      'shakshuka',
      'pancake',
      'waffle',
      'porridge',
      'oats',
      'granola',
      'french toast',
    ],
  ],
  [
    'bake',
    [
      'cake',
      'cupcake',
      'brownie',
      'blondie',
      'cookie',
      'biscuit',
      'muffin',
      'tart',
      'crumble',
      'pudding',
      'cheesecake',
      'dessert',
      'scone',
      'traybake',
      'flapjack',
      'pavlova',
      'trifle',
      'meringue',
      'baking',
      'sweet',
      'ice cream',
      'mousse',
    ],
  ],
  [
    'bread',
    [
      'bread',
      'loaf',
      'focaccia',
      'sourdough',
      'bagel',
      'bun',
      'roll',
      'naan',
      'flatbread',
      'pizza',
      'pitta',
      'pita',
      'brioche',
      'ciabatta',
      'baguette',
      'tortilla',
      'chapati',
      'roti',
    ],
  ],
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
      'kedgeree',
    ],
  ],
  [
    'meat',
    [
      'roast',
      'chicken',
      'beef',
      'lamb',
      'pork',
      'steak',
      'sausage',
      'burger',
      'meatball',
      'turkey',
      'duck',
      'ham',
      'bbq',
      'barbecue',
      'bacon',
      'mince',
      'brisket',
      'ribs',
      'chop',
      'gammon',
      'venison',
      'kebab',
      'schnitzel',
    ],
  ],
];

const plural = (w: string) => (/(s|sh|ch|x)$/.test(w) ? `${w}es` : `${w}s`);

const PATTERNS = KINDS.map(([kind, words]): [RecipeKind, RegExp] => [
  kind,
  new RegExp(
    `(?:^|[^a-z])(?:${words.flatMap((w) => [plural(w), w]).join('|')})(?![a-z])`,
  ),
]);

export function recipeKind(
  title: string,
  tags: readonly string[] = [],
): RecipeKind {
  // Tags first: someone who tagged it "dessert" knows best.
  for (const text of [tags.join(' | '), title]) {
    const t = text.toLowerCase();
    for (const [kind, re] of PATTERNS) if (re.test(t)) return kind;
  }
  return 'other';
}
