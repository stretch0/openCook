/**
 * Everything the site says about openCook, in one place. The pages, the
 * structured data and llms.txt all read from here, so search engines, AI
 * assistants and people get the same facts. Keep it true to the README:
 * no claims the app can't back up.
 */

export const product = {
  name: 'openCook',
  tagline: 'A self-hosted recipe book for home cooks',
  /** One sentence: what it is, who it's for, how it runs. */
  summary:
    'openCook is a free, open-source, self-hosted recipe manager for home cooks and households: recipes that scale, a cooking mode that keeps the screen on, a shared shopping list, a weekly meal plan, and an optional AI assistant over MCP. It runs as one Docker image on your own server, a Raspberry Pi or a small Fly.io machine.',
  repo: 'https://github.com/stretch0/openCook',
  demo: 'https://opencook-demo.fly.dev',
  image: 'ghcr.io/stretch0/opencook',
  licence: 'AGPL-3.0-or-later',
  licenceUrl: 'https://github.com/stretch0/openCook/blob/main/LICENSE',
  issues: 'https://github.com/stretch0/openCook/issues',
  author: { name: 'stretch0', url: 'https://github.com/stretch0' },
  /** Honest about where it is. */
  status:
    'Early development: recipes, cooking, the shared list, meal planning, sharing, the fediverse and the MCP server all work, and it is in daily use. There is no tagged release yet; the latest image follows the main branch.',
  keywords: [
    'self-hosted recipe manager',
    'recipe app',
    'meal planner',
    'shared shopping list',
    'Docker',
    'Raspberry Pi',
    'open source',
    'MCP',
    'fediverse',
    'ActivityPub',
  ],
};

export type Feature = {
  id: string;
  title: string;
  /** One line for cards and lists. */
  short: string;
  /** The detail, for the features page and llms-full.txt. */
  detail: string[];
};

export const features: Feature[] = [
  {
    id: 'scaling',
    title: 'Recipes that scale',
    short:
      'Change the servings and every amount rescales, in the method too, written the way a cook would.',
    detail: [
      'Ingredients are stored as amounts and units, so changing the servings rescales everything, including amounts mentioned in the steps.',
      'Amounts are shown the way a cook writes them: 6 tsp becomes 2 tbsp, ⅓ cup stays ⅓ cup.',
      'Choose metric or US measures once, in Settings.',
      'Type or paste ingredients one per line ("2-3 cloves garlic, crushed") and openCook works out the amount, unit and preparation.',
    ],
  },
  {
    id: 'import',
    title: 'Import from a link',
    short:
      'Paste a recipe link and openCook reads it, photo included. An AI assistant can save recipes from social media posts.',
    detail: [
      'Most recipe sites publish their recipe in structured form (schema.org), and openCook reads it directly, photo included.',
      'For social media posts, an AI assistant connected over MCP reads the caption and saves the recipe.',
      'Bring your recipes from Paprika, Mealie or any JSON of schema.org recipes, and download everything, with photos, notes and cooking history, as one file.',
    ],
  },
  {
    id: 'cooking',
    title: 'Cook from the screen',
    short:
      'Keep the screen on, tick off ingredients and steps as you go, and start timers from the steps.',
    detail: [
      'Switch on Keep screen on so the phone or tablet does not go dark while you cook.',
      'Tick off ingredients and steps as you go; they stay ticked if you reload.',
      'Start a timer from any step that mentions a time.',
    ],
  },
  {
    id: 'finding',
    title: 'Find the right recipe',
    short:
      'Search by name or ingredient, filter by meal, main ingredient, diet and time, and keep collections.',
    detail: [
      'Search by name or ingredient.',
      'Filter by meal (breakfast to desserts), main ingredient (chicken, beef, fish, beans…), diet (from your tags) and time, worked out from each recipe.',
      'Group recipes into collections like "Weeknight" or "Christmas", in the order you choose.',
      'Keep private notes on any recipe and a record of when you cooked it.',
      'Photos from your camera or files, resized and stripped of location data. No photo? A drawing that suits the dish stands in, or, with a free Pexels key on the server, pick a photo by searching.',
    ],
  },
  {
    id: 'shopping',
    title: 'A shopping list you share',
    short:
      'One live list for the household that adds up amounts, sorts by the sections of your shop and works without signal.',
    detail: [
      'Invite your partner or housemates into your household and you all see one ongoing list, updated live.',
      'Amounts add up ("200 g" and "1 kg" mince is "1.2 kg"), "mouth wash" and "Mouthwash" are the same thing, and close spellings get a "Did you mean…?".',
      'Shopping mode groups the list by section in the order you walk round your shop, with a section order for each shop you use.',
      'Works with no signal: changes are kept on your phone, even if you close the app, and sync when you are back online.',
      'Regulars puts the things you usually buy back on the list in a tap, and extra lists ("BBQ Saturday") stay private until you share them.',
    ],
  },
  {
    id: 'planning',
    title: 'Plan the week, shop for it',
    short:
      'Pick this week’s meals, then add up what they need, minus what you probably have.',
    detail: [
      'Pick the meals you mean to cook this week from your recipe book; a day is optional, so you can decide on the night.',
      '"Shop for this week" adds up everything the meals need and sorts it into what to buy, what you have probably got (with the reason) and what is already on the list.',
      'openCook learns how often you buy things from what you tick off, and suggests them when they are about due ("milk: every 6 days, it has been 7").',
      'A pantry of staples you always have, and things marked running low.',
    ],
  },
  {
    id: 'ai',
    title: 'An AI assistant, if you like',
    short:
      'Connect Claude, ChatGPT or any MCP client and ask: “save this recipe”, “plan dinners this week”.',
    detail: [
      'openCook has a Model Context Protocol (MCP) server, so an AI assistant can search, read (scaled), save, edit and import recipes, and read and change the shopping list, meal plan and pantry.',
      'Press Add to Claude or Add to ChatGPT in Settings and sign in. You choose what it may do, and can disconnect it at any time.',
      'The server holds no AI keys and sends nothing to an AI company on its own: the assistant is yours, and optional.',
    ],
  },
  {
    id: 'sharing',
    title: 'Share, follow and the fediverse',
    short:
      'Share a recipe by link with anyone, follow cooks on your server and others, and be followed from Mastodon.',
    detail: [
      'Share a recipe by link with anyone, no account needed: a clean page that scales, prints well, previews in chats and imports into other recipe apps.',
      'Make recipes public to list them in Discover; find cooks on your server by name and follow them for a feed of their new recipes.',
      'Follow cooks on other openCook servers by their handle: their recipes arrive in full, scale on your server and copy into your book.',
      'Turn on the fediverse (ActivityPub) and people on Mastodon can follow you as @you@your-server and see your public recipes in their timelines.',
    ],
  },
  {
    id: 'yours',
    title: 'Private, and yours',
    short:
      'Your server, your data. Passkeys, invite-only sign-up, installs on your phone, light and dark.',
    detail: [
      'Recipes are private to you and your household unless you choose otherwise.',
      'Passkeys or passwords, invite-only sign-up, and an admin who manages invites but cannot see private recipes in the app.',
      'Installs on your phone as an app (PWA), works offline for recipes you have opened, in light and dark themes.',
      'Free and open source under the AGPL-3.0 licence.',
    ],
  },
];

export const screenshots = [
  {
    name: 'recipes',
    alt: 'Your recipes: this week’s meals, search, filters, collections and the recipe list',
    caption: 'Your recipe book',
  },
  {
    name: 'recipe',
    alt: 'Cooking a recipe: ingredients ticked off as you go, servings to scale, steps with timers',
    caption: 'Cooking, scaled to six',
  },
  {
    name: 'plan',
    alt: 'This week’s meal plan, with a button to shop for it',
    caption: 'This week’s meals',
  },
  {
    name: 'list',
    alt: 'The shared shopping list, sorted by section, saying which recipe wanted each thing',
    caption: 'The shared list',
  },
] as const;

export const install = {
  requirements: [
    'Any machine that runs Docker: a Linux server, a home server or NAS, or a Raspberry Pi with a 64-bit OS (the image is built for amd64 and arm64).',
    'An address people can reach, with HTTPS for anything beyond local use (passkeys need it). Put openCook behind a reverse proxy such as Caddy or Traefik.',
    'No database to set up: data lives in SQLite in one folder, with photos beside it.',
  ],
  steps: [
    {
      name: 'Download the compose file and settings',
      text: 'Make a folder and download docker-compose.yml and an example .env.',
      code: `mkdir opencook && cd opencook
curl -O https://raw.githubusercontent.com/stretch0/openCook/main/docker-compose.yml
curl -o .env https://raw.githubusercontent.com/stretch0/openCook/main/.env.example`,
    },
    {
      name: 'Set the two required settings',
      text: 'In .env, set BETTER_AUTH_SECRET to a random secret (openssl rand -base64 32) and ORIGIN to the URL people will use. Behind a reverse proxy, also set TRUST_PROXY=true.',
      code: `BETTER_AUTH_SECRET=<output of: openssl rand -base64 32>
ORIGIN=https://recipes.example.com`,
    },
    {
      name: 'Start it',
      text: 'Start openCook with Docker Compose.',
      code: 'docker compose up -d',
    },
    {
      name: 'Create the first account',
      text: 'Open the address. The first account you create becomes the admin, who can invite everyone else.',
      code: null,
    },
  ],
  upgrade: `docker compose pull
docker compose up -d`,
  backup: `docker compose stop
tar czf opencook-$(date +%F).tar.gz data .env
docker compose start`,
  fly: 'No server of your own? openCook runs on Fly.io as one small machine (shared CPU, 512 MB) with a 1 GB volume, for a few dollars a month. It takes about ten minutes.',
  flyGuide: 'https://github.com/stretch0/openCook/blob/main/docs/FLY.md',
};

export const assistant = {
  examples: [
    'Save this recipe: (a link, or a caption from a social media post)',
    'What can I make with chickpeas?',
    'Read me the dal for six.',
    'Plan dinners Monday to Friday from my recipes, nothing too long on weekdays. Then work out the shopping and check with me about anything we’ve probably got.',
    'Send me a link to the dal for my sister.',
  ],
  clients: [
    {
      name: 'Claude',
      how: 'Settings → AI assistants → Add to Claude opens Claude’s Add custom connector screen with openCook filled in. Confirm, then sign in to openCook and choose what it may do.',
    },
    {
      name: 'ChatGPT',
      how: 'Add to ChatGPT copies your server’s MCP address (https://your-server/mcp) and opens ChatGPT, where you add it as a custom MCP server and sign in. Needs a ChatGPT plan that allows custom MCP servers.',
    },
    {
      name: 'Any MCP client',
      how: 'Add https://your-server/mcp as a custom connector. Scripts and tools that cannot sign in can use a personal token instead.',
    },
  ],
  permissions: [
    [
      'Recipes',
      'search, read scaled, save, edit, import, notes, collections, follow cooks',
    ],
    ['Shopping lists', 'read, add, tick off, merge names, purchase history'],
    ['Meal plan', 'read, plan meals, work out the shopping for them'],
    ['Pantry', 'staples, running low, restock suggestions'],
  ],
  security: [
    'Sign-in is OAuth 2.1 with PKCE: the assistant only gets in after you sign in to your openCook and press Allow.',
    'You can untick any permission, and the assistant only ever sees what you can.',
    'Access tokens last an hour; disconnect any assistant in Settings at any time.',
    'Your openCook needs an https:// address the assistant’s servers can reach, such as one on Fly.io.',
  ],
  docs: 'https://github.com/stretch0/openCook/blob/main/docs/MCP.md',
};

export const fediverse = {
  points: [
    {
      title: 'Follow cooks on other openCook servers',
      text: 'Look a cook up by handle (@name@their-server) and follow them. Their public recipes arrive in full, scale on your server, and can be saved into your own recipe book, remembering where they came from.',
    },
    {
      title: 'Be followed from Mastodon',
      text: 'Turn on the fediverse in Settings and pick a username. People on Mastodon and other ActivityPub servers can follow @you@your-server and see your public recipes in their timelines.',
    },
    {
      title: 'Opt-in, and private by default',
      text: 'Nothing is published until you turn it on, and only recipes you make public are ever shared. Who follows you is visible only to you.',
    },
    {
      title: 'Search what your server knows',
      text: 'Discover searches recipes and cooks on your server, and on other servers that people on your server follow. The fediverse has no shared search, so anyone else is a handle away.',
    },
  ],
};

export type Faq = { q: string; a: string };

export const faqs: Faq[] = [
  {
    q: 'What is openCook?',
    a: 'openCook is a free, open-source recipe manager you host yourself. It keeps your recipes in one place, scales them to however many people you are feeding, keeps the screen on while you cook, and gives your household a shared shopping list and a weekly meal plan. An AI assistant such as Claude or ChatGPT can use it over MCP if you want one to.',
  },
  {
    q: 'Is openCook free?',
    a: 'Yes. openCook is open source under the AGPL-3.0-or-later licence and costs nothing. You run it on your own hardware, or on a small Fly.io machine for a few dollars a month in hosting.',
  },
  {
    q: 'What do I need to self-host openCook?',
    a: 'Docker. openCook ships as one Docker image (ghcr.io/stretch0/opencook, for amd64 and arm64) with SQLite built in, so there is no separate database. It runs on a Linux server, a home server or NAS, a Raspberry Pi with a 64-bit OS, or Fly.io. Use HTTPS behind a reverse proxy such as Caddy or Traefik for anything beyond local use.',
  },
  {
    q: 'Can I try openCook before installing it?',
    a: 'Yes. The demo at opencook-demo.fly.dev signs you in as Sam, who cooks for a household of two, with recipes, a meal plan and a shared shopping list. It resets every night.',
  },
  {
    q: 'Does openCook work on my phone?',
    a: 'Yes. openCook installs on your phone as an app (a progressive web app) from the browser, works offline for recipes you have opened, and keeps shopping list changes made without signal until you are back online.',
  },
  {
    q: 'Can I import recipes from websites, Paprika or Mealie?',
    a: 'Yes. Paste a link and openCook reads the recipe most sites publish in structured form (schema.org), photo included. You can import exports from Paprika, Mealie, another openCook or any JSON of schema.org recipes, and download all your own recipes, with photos, notes and history, as one file.',
  },
  {
    q: 'Does openCook use AI or send my recipes to an AI company?',
    a: 'Not on its own. The server holds no AI keys. AI is optional: if you connect your own assistant (Claude, ChatGPT or any MCP client), it can only do what you allow when you connect it, and you can disconnect it at any time.',
  },
  {
    q: 'Which AI assistants work with openCook?',
    a: 'Any assistant that supports the Model Context Protocol (MCP). Settings has Add to Claude and Add to ChatGPT buttons, and any other MCP client can use your server’s /mcp address. Your openCook needs an https:// address the assistant can reach.',
  },
  {
    q: 'Can my household share a shopping list and meal plan?',
    a: 'Yes. Invite people into your household with a link. You share one live shopping list (and any extra lists you choose to share), a weekly meal plan and a pantry, and can open each other’s private recipes. Notes, collections and cooking history stay personal.',
  },
  {
    q: 'Does openCook support metric and US measurements?',
    a: 'Yes. Choose metric or US measures once in Settings. Amounts scale and are shown the way a cook would write them, so 6 tsp becomes 2 tbsp.',
  },
  {
    q: 'Can I share recipes with people who don’t use openCook?',
    a: 'Yes. Any recipe you share by link opens as a clean public page, with no account needed, that scales, prints well and shows a preview in chats. Other recipe apps can import it from that page.',
  },
  {
    q: 'Does openCook work with Mastodon and the fediverse?',
    a: 'Yes, if you turn it on. openCook speaks ActivityPub: people on Mastodon can follow you as @you@your-server and see your public recipes, and you can follow cooks on other openCook servers and get their recipes in full.',
  },
  {
    q: 'How do I back up openCook?',
    a: 'Everything is in two places: the data folder and your .env file. Stop openCook, archive both, and start it again, or use the built-in backup command to copy the database while it runs.',
  },
  {
    q: 'Is openCook ready to use?',
    a: 'It is in early development but in daily use: recipes, cooking, the shared list, meal planning, sharing, the fediverse and the MCP server all work. There is no tagged release yet, so back up before upgrading.',
  },
];
