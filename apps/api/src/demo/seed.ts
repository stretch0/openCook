import {
  addDays,
  parseIngredientLine,
  today,
  weekStart,
} from '@opencook/domain';
import type { IngredientInput } from '@opencook/schemas';
import type { createApp } from '../app.js';

type App = ReturnType<typeof createApp>;

/** The account visitors sign in to. Shown on the sign-in page in demo mode. */
export const DEMO_LOGIN = {
  email: 'sam@example.com',
  password: 'try-the-opencook-demo',
};

const TIME_ZONE = 'Europe/London';
const PASSWORD = 'demo cook password, never shown';

type Line = string | { section: string; lines: string[] };
type StepLine = string | { text: string; timer?: number; section?: string };
type Recipe = {
  title: string;
  description?: string;
  servings: number;
  prepMinutes?: number;
  cookMinutes?: number;
  cuisine?: string;
  tags: string[];
  visibility?: 'private' | 'unlisted' | 'public';
  ingredients: Line[];
  steps: StepLine[];
};

/** Ingredient lines, parsed the way the recipe editor parses them. */
function ingredients(lines: Line[]): IngredientInput[] {
  return lines.flatMap((l): IngredientInput[] =>
    typeof l === 'string'
      ? [l]
      : l.lines.map((line) => {
          const { rawText: _raw, ...parsed } = parseIngredientLine(line);
          return { ...parsed, rawText: line, section: l.section };
        }),
  );
}

function steps(lines: StepLine[]) {
  return lines.map((s) =>
    typeof s === 'string'
      ? s
      : { text: s.text, timerSeconds: s.timer ?? null, section: s.section },
  );
}

const SAM_RECIPES: Recipe[] = [
  {
    title: 'Weeknight red lentil dal',
    description:
      'Cosy, cheap and on the table in half an hour. Better the next day.',
    servings: 4,
    prepMinutes: 10,
    cookMinutes: 25,
    cuisine: 'Indian',
    tags: ['dinner', 'vegan', 'one-pot'],
    visibility: 'public',
    ingredients: [
      '250 g red lentils, rinsed',
      '1 onion, finely chopped',
      '3 cloves garlic, crushed',
      '1 thumb ginger, grated',
      '1 tsp ground cumin',
      '1 tsp ground turmeric',
      '400 ml coconut milk',
      '600 ml vegetable stock',
      '100 g spinach',
      '1 lime, juiced',
      '2 tbsp olive oil',
      'Salt, to taste',
    ],
    steps: [
      'Heat 2 tbsp olive oil in a large pan and soften the onion for 8 minutes.',
      'Add the garlic, ginger, cumin and turmeric and cook for 1 minute.',
      {
        text: 'Stir in 250 g lentils, 400 ml coconut milk and 600 ml stock. Simmer for 20 minutes, stirring now and then, until thick.',
        timer: 1200,
      },
      'Stir through the spinach until it wilts, then season with lime juice and salt.',
    ],
  },
  {
    title: 'Chorizo butter beans on toast',
    description: 'Smoky beans, crisp chorizo and garlicky sourdough.',
    servings: 2,
    prepMinutes: 10,
    cookMinutes: 20,
    cuisine: 'Spanish',
    tags: ['dinner', 'lunch'],
    ingredients: [
      {
        section: 'Stew',
        lines: [
          '75 g cooking chorizo, diced',
          '1 tbsp olive oil',
          '1 red onion, thinly sliced',
          '1 red pepper, deseeded and sliced',
          '2 cloves garlic, thinly sliced',
          '1 tsp smoked paprika',
          '400 g tinned chopped tomatoes',
          '2 cans butter beans, drained and rinsed',
          '50 g kale (optional)',
          'Salt, to taste',
          '½ lemon, juiced',
          '2 tbsp flat leaf parsley, chopped',
        ],
      },
      {
        section: 'To serve',
        lines: ['4 thick slices crusty sourdough', '1 clove garlic, halved'],
      },
    ],
    steps: [
      'Fry the chorizo in 1 tbsp olive oil for 4 minutes until it releases its oil.',
      'Add the onion and pepper and cook for 8 minutes until soft.',
      'Stir in the garlic and paprika for a minute, then the tomatoes and beans.',
      {
        text: 'Simmer for 10 minutes, adding the kale for the last 3.',
        timer: 600,
      },
      'Toast the sourdough, rub with the cut garlic and spoon the beans over. Finish with lemon and parsley.',
    ],
  },
  {
    title: 'Lemony chicken traybake',
    description: 'Everything in one tin; the potatoes soak up the juices.',
    servings: 4,
    prepMinutes: 15,
    cookMinutes: 45,
    tags: ['dinner', 'chicken', 'traybake'],
    ingredients: [
      '8 chicken thighs, skin on',
      '800 g baby potatoes, halved',
      '2 lemons, quartered',
      '1 bulb garlic, cloves separated',
      '4 sprigs rosemary',
      '3 tbsp olive oil',
      '200 g green beans',
      'Salt and black pepper',
    ],
    steps: [
      'Heat the oven to 200°C (180°C fan).',
      'Toss everything except the beans with 3 tbsp olive oil in a big roasting tin and season well.',
      { text: 'Roast for 35 minutes.', timer: 2100 },
      { text: 'Add the beans and roast for 10 minutes more.', timer: 600 },
    ],
  },
  {
    title: 'Sunday beef ragu',
    description: 'Slow-cooked until the beef falls apart. Freezes well.',
    servings: 6,
    prepMinutes: 20,
    cookMinutes: 180,
    cuisine: 'Italian',
    tags: ['dinner', 'beef', 'batch cooking'],
    visibility: 'unlisted',
    ingredients: [
      '1 kg beef shin, in large chunks',
      '2 tbsp olive oil',
      '1 onion, diced',
      '2 carrots, diced',
      '2 sticks celery, diced',
      '3 cloves garlic, sliced',
      '2 tbsp tomato purée',
      '250 ml red wine',
      '2 x 400 g tins chopped tomatoes',
      '2 bay leaves',
      '500 g pappardelle',
      'Parmesan, to serve',
    ],
    steps: [
      'Brown the beef in batches in 2 tbsp olive oil for 8 to 10 minutes per batch. Set aside.',
      'Soften the onion, carrot and celery for 10 minutes, then add the garlic and tomato purée.',
      'Pour in 250 ml wine and bubble for 2 minutes, then add the tomatoes, bay and beef.',
      {
        text: 'Cover and simmer gently for 3 hours, until the beef shreds.',
        timer: 10800,
      },
      'Shred the beef with two forks and toss through the cooked pappardelle.',
    ],
  },
  {
    title: 'Shakshuka',
    servings: 2,
    prepMinutes: 5,
    cookMinutes: 20,
    cuisine: 'Middle Eastern',
    tags: ['breakfast', 'vegetarian', 'one-pot'],
    ingredients: [
      '1 tbsp olive oil',
      '1 onion, sliced',
      '1 red pepper, sliced',
      '2 cloves garlic, crushed',
      '1 tsp ground cumin',
      '1 tsp smoked paprika',
      '400 g tinned chopped tomatoes',
      '4 eggs',
      '50 g feta, crumbled',
      'Small bunch coriander',
      'Crusty bread, to serve',
    ],
    steps: [
      'Soften the onion and pepper in 1 tbsp olive oil for 8 minutes.',
      'Add the garlic and spices for a minute, then the tomatoes. Simmer for 5 minutes.',
      {
        text: 'Make four dips, crack in the eggs, cover and cook for 6 minutes.',
        timer: 360,
      },
      'Scatter with feta and coriander and serve with bread.',
    ],
  },
  {
    title: 'Banana bread',
    description: 'For the bananas nobody wanted.',
    servings: 10,
    prepMinutes: 15,
    cookMinutes: 55,
    tags: ['baking', 'dessert'],
    visibility: 'public',
    ingredients: [
      '3 very ripe bananas, mashed',
      '75 g butter, melted',
      '150 g light brown sugar',
      '1 egg, beaten',
      '1 tsp vanilla extract',
      '1 tsp bicarbonate of soda',
      'Pinch of salt',
      '190 g plain flour',
      '50 g walnuts, chopped (optional)',
    ],
    steps: [
      'Heat the oven to 180°C (160°C fan) and line a 900 g loaf tin.',
      'Mix the bananas, butter, sugar, egg and vanilla.',
      'Stir in the bicarb, salt and flour, then the walnuts.',
      {
        text: 'Bake for 55 minutes, until a skewer comes out clean.',
        timer: 3300,
      },
    ],
  },
  {
    title: 'Pea, mint and feta soup',
    servings: 4,
    prepMinutes: 5,
    cookMinutes: 15,
    tags: ['lunch', 'vegetarian', 'soup'],
    ingredients: [
      '1 tbsp butter',
      '1 onion, chopped',
      '900 g frozen peas',
      '1 litre vegetable stock',
      'Handful of mint leaves',
      '100 g feta, crumbled',
    ],
    steps: [
      'Soften the onion in the butter for 5 minutes.',
      { text: 'Add the peas and stock and simmer for 5 minutes.', timer: 300 },
      'Add the mint, blend until smooth and serve with feta on top.',
    ],
  },
  {
    title: 'Sticky salmon, rice and greens',
    servings: 2,
    prepMinutes: 10,
    cookMinutes: 15,
    cuisine: 'Japanese',
    tags: ['dinner', 'fish'],
    ingredients: [
      '2 salmon fillets',
      '2 tbsp soy sauce',
      '1 tbsp honey',
      '1 tsp sesame oil',
      '150 g jasmine rice',
      '1 head pak choi, quartered',
      '1 spring onion, sliced',
    ],
    steps: [
      {
        text: 'Cook the rice following the packet, about 12 minutes.',
        timer: 720,
      },
      'Mix the soy, honey and sesame oil and brush over the salmon.',
      {
        text: 'Grill the salmon for 8 minutes, brushing with more glaze halfway.',
        timer: 480,
      },
      'Steam the pak choi for 3 minutes and serve everything with spring onion.',
    ],
  },
  {
    title: 'Overnight oats',
    servings: 1,
    prepMinutes: 5,
    tags: ['breakfast', 'vegetarian'],
    ingredients: [
      '50 g rolled oats',
      '100 ml milk',
      '75 g Greek yoghurt',
      '1 tsp honey',
      'Handful of berries',
    ],
    steps: [
      'Stir the oats, milk, yoghurt and honey together in a jar.',
      'Leave in the fridge overnight and top with berries in the morning.',
    ],
  },
  {
    title: 'San Sebastian cheesecake',
    description: 'Burnt on top, barely set in the middle.',
    servings: 12,
    prepMinutes: 20,
    cookMinutes: 30,
    cuisine: 'Spanish',
    tags: ['dessert', 'baking', 'gluten-free'],
    ingredients: [
      '900 g cream cheese, at room temperature',
      '250 g caster sugar',
      '5 eggs',
      '480 ml double cream',
      '1 tbsp cornflour',
    ],
    steps: [
      'Heat the oven to 240°C (220°C fan). Line a 23 cm tin with two sheets of baking paper.',
      'Beat the cream cheese and sugar until smooth, then the eggs one at a time.',
      'Stir in the cream and cornflour and pour into the tin.',
      {
        text: 'Bake for 30 minutes until deeply browned but wobbly in the middle.',
        timer: 1800,
      },
      'Cool completely before slicing.',
    ],
  },
];

const PRIYA_RECIPES: Recipe[] = [
  {
    title: 'Chana masala',
    description: 'My mum’s, more or less. Even better with fresh chapatis.',
    servings: 4,
    prepMinutes: 10,
    cookMinutes: 30,
    cuisine: 'Indian',
    tags: ['dinner', 'vegan'],
    visibility: 'public',
    ingredients: [
      '2 tbsp vegetable oil',
      '1 tsp cumin seeds',
      '1 onion, finely chopped',
      '3 cloves garlic, crushed',
      '1 thumb ginger, grated',
      '1 green chilli, chopped',
      '2 tsp garam masala',
      '400 g tinned chopped tomatoes',
      '2 x 400 g tins chickpeas, drained',
      'Small bunch coriander',
    ],
    steps: [
      'Sizzle the cumin seeds in the oil, then soften the onion for 10 minutes.',
      'Add the garlic, ginger, chilli and garam masala for a minute.',
      {
        text: 'Add the tomatoes and chickpeas and simmer for 15 minutes.',
        timer: 900,
      },
      'Scatter with coriander.',
    ],
  },
  {
    title: 'Mango lassi',
    servings: 2,
    prepMinutes: 5,
    cuisine: 'Indian',
    tags: ['drinks', 'vegetarian'],
    visibility: 'public',
    ingredients: [
      '1 ripe mango, chopped',
      '250 g natural yoghurt',
      '100 ml milk',
      '1 tbsp honey',
      'Pinch of cardamom',
    ],
    steps: ['Blend everything until smooth and serve over ice.'],
  },
  {
    title: 'Aloo gobi',
    servings: 4,
    prepMinutes: 10,
    cookMinutes: 30,
    cuisine: 'Indian',
    tags: ['dinner', 'vegan'],
    visibility: 'public',
    ingredients: [
      '3 tbsp vegetable oil',
      '1 tsp cumin seeds',
      '1 onion, sliced',
      '2 potatoes, in chunks',
      '1 cauliflower, in florets',
      '1 tsp ground turmeric',
      '2 tsp garam masala',
      '2 tomatoes, chopped',
    ],
    steps: [
      'Fry the cumin seeds in the oil, then add the onion for 5 minutes.',
      {
        text: 'Add everything else with a splash of water, cover and cook for 25 minutes.',
        timer: 1500,
      },
    ],
  },
];

/**
 * Fills an empty database with a household (Sam, the demo login, and Alex),
 * ten recipes with sections, timers, notes and a cooking history, two
 * collections, this week's meal plan, a shared shopping list, pantry
 * staples, and Priya, another cook Sam follows. Goes through the API, so
 * everything is stored exactly as it would be for real people. Dates follow
 * the day it runs, so the demo always looks current.
 */
export async function seedDemo(app: App, origin: string, now = new Date()) {
  async function call<T = Record<string, unknown>>(
    cookie: string,
    method: string,
    path: string,
    body?: unknown,
  ): Promise<T> {
    const res = await app.request(path, {
      method,
      headers: {
        cookie,
        origin,
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!res.ok) {
      throw new Error(
        `Demo seed: ${method} ${path} answered ${res.status}: ${await res.text()}`,
      );
    }
    return res.json() as Promise<T>;
  }

  async function signUp(name: string, email: string, password: string) {
    const res = await app.request('/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin },
      body: JSON.stringify({ name, email, password }),
    });
    if (!res.ok) throw new Error(`Demo seed: sign-up answered ${res.status}`);
    const cookie = res.headers.get('set-cookie')?.split(';')[0] ?? '';
    const { user } = (await res.json()) as { user: { id: string } };
    await call(cookie, 'PATCH', '/api/me', { timezone: TIME_ZONE });
    return { id: user.id, cookie };
  }

  const create = async (cookie: string, r: Recipe) =>
    call<{ id: string; title: string }>(cookie, 'POST', '/api/recipes', {
      ...r,
      // The demo's recipes are private unless marked, whatever the default.
      visibility: r.visibility ?? 'private',
      ingredients: ingredients(r.ingredients),
      steps: steps(r.steps),
    });

  // ---- Sam, the demo login, and their household ----
  const sam = await signUp('Sam Rivera', DEMO_LOGIN.email, DEMO_LOGIN.password);
  await call(sam.cookie, 'PATCH', '/api/me', {
    bio: 'Weeknight cook, weekend baker. Mostly feeding two.',
  });
  await call(sam.cookie, 'PATCH', '/api/household', { name: 'Home' });
  const { code } = await call<{ code: string }>(
    sam.cookie,
    'POST',
    '/api/household/invites',
  );
  const alex = await signUp('Alex Okafor', 'alex@example.com', PASSWORD);
  await call(alex.cookie, 'POST', '/api/household/join', { code });

  const recipes: Record<string, string> = {};
  for (const r of SAM_RECIPES)
    recipes[r.title] = (await create(sam.cookie, r)).id;
  const id = (title: string) => recipes[title];

  // A cooking history and notes, as if Sam had been using it for a while.
  const daysAgo = (n: number) =>
    new Date(now.getTime() - n * 86_400_000).toISOString();
  const cooked: [string, number, number, string?][] = [
    ['Weeknight red lentil dal', 3, 5, 'Doubled the ginger. Do it again.'],
    ['Weeknight red lentil dal', 17, 4],
    ['Weeknight red lentil dal', 40, 5],
    ['Chorizo butter beans on toast', 6, 5],
    ['Lemony chicken traybake', 10, 4],
    ['Sunday beef ragu', 13, 5, 'Made a double batch for the freezer.'],
    ['Banana bread', 20, 4],
    ['Sticky salmon, rice and greens', 2, 4],
  ];
  for (const [title, ago, rating, note] of cooked) {
    await call(sam.cookie, 'POST', `/api/recipes/${id(title)}/cooked`, {
      cookedAt: daysAgo(ago),
      rating,
      ...(note ? { note } : {}),
    });
  }
  await call(sam.cookie, 'PUT', `/api/recipes/${id('Banana bread')}/note`, {
    text: 'Swap 50 g of the flour for wholemeal. Freezes in slices.',
  });
  await call(
    sam.cookie,
    'PUT',
    `/api/recipes/${id('San Sebastian cheesecake')}/note`,
    { text: 'Take it out when the middle still wobbles a lot. Seriously.' },
  );

  await call(sam.cookie, 'POST', '/api/collections', {
    name: 'Weeknight wins',
    recipeIds: [
      id('Weeknight red lentil dal'),
      id('Chorizo butter beans on toast'),
      id('Sticky salmon, rice and greens'),
      id('Lemony chicken traybake'),
    ],
  });
  await call(sam.cookie, 'POST', '/api/collections', {
    name: 'Baking',
    recipeIds: [id('Banana bread'), id('San Sebastian cheesecake')],
  });

  // ---- This week ----
  const week = weekStart(today(TIME_ZONE, now));
  const plan = async (body: Record<string, unknown>) =>
    call(sam.cookie, 'POST', '/api/plan', { week, ...body });
  await plan({ recipeId: id('Weeknight red lentil dal') });
  await plan({ recipeId: id('Lemony chicken traybake') });
  await plan({ recipeId: id('Chorizo butter beans on toast'), servings: 2 });
  await plan({ recipeId: id('Sunday beef ragu'), day: addDays(week, 6) });
  await plan({ recipeId: id('Shakshuka'), slot: 'breakfast', servings: 2 });
  await plan({ title: 'Pizza night' });

  // ---- The pantry and the shared list ----
  await call(sam.cookie, 'PATCH', '/api/pantry', {
    addStaples: [
      'olive oil',
      'salt',
      'black pepper',
      'garlic',
      'onions',
      'rice',
      'pasta',
      'smoked paprika',
      'ground cumin',
      'vegetable stock',
      'plain flour',
      'soy sauce',
    ],
    status: [{ item: 'olive oil', status: 'low' }],
  });
  await call(sam.cookie, 'POST', '/api/lists/ongoing/items', {
    items: ['2 l milk', 'sourdough', '6 eggs', 'bananas', 'kitchen roll'],
  });
  await call(alex.cookie, 'POST', '/api/lists/ongoing/items', {
    items: ['coffee beans', '500 g Greek yoghurt'],
  });
  // What the week's meals need, less what the household keeps in.
  await call(sam.cookie, 'POST', '/api/plan/shopping/add', {
    selection: { from: week, to: addDays(week, 6) },
  });

  // ---- Priya, another cook here, whom Sam follows ----
  const priya = await signUp('Priya Shah', 'priya@example.com', PASSWORD);
  await call(priya.cookie, 'PATCH', '/api/me', {
    bio: 'Home cooking from a Gujarati kitchen in Leicester.',
  });
  for (const r of PRIYA_RECIPES) await create(priya.cookie, r);
  await call(sam.cookie, 'PUT', `/api/cooks/${priya.id}/follow`);
}
