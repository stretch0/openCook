# openCook

**A self-hosted recipe book for home cooks**, with an AI assistant if you like.

Keep your recipes in one place, scale them to however many people you're feeding, and cook from a screen that stays on. Paste a link and openCook reads the recipe for you. Connect Claude (or any MCP client) and just ask: _"save this recipe"_, _"what can I make with chickpeas?"_, _"read me the dal for six"_.

It runs as one Docker image on your own server, a Raspberry Pi or a small [Fly.io](docs/FLY.md) machine, and installs on your phone as an app (PWA). Inspired by [openGym](https://github.com/DuarteSantos8/openGym); built like [openRun](https://github.com/stretch0/openRun).

**Try it:** [opencook-demo.fly.dev](https://opencook-demo.fly.dev) signs you in as Sam, who cooks for a household of two: recipes, this week's plan and a shared shopping list. It resets every night.

## What it does today

- **Recipes that scale.** Ingredients are stored as amounts and units, so changing the servings rescales everything (in the method too) and shows it the way a cook would write it: 6 tsp becomes 2 tbsp, ⅓ cup stays ⅓ cup. Choose metric or US measures once, in Settings.
- **Write recipes the easy way.** Paste or type ingredients one per line ("2-3 cloves garlic, crushed") and openCook works out the amount, unit and preparation.
- **Import from a link.** Most recipe sites publish their recipe in a structured form, and openCook reads it directly, photo included. For social media posts, your AI assistant reads the caption and saves the recipe.
- **Cook from the recipe.** Switch on **Keep screen on** so it doesn't go dark while you cook; tick off ingredients and steps as you go (kept if you reload), and start a timer from any step that has a time.
- **Photos** from your camera or files, resized and stripped of location data. No photo? A drawing that suits the dish stands in, or add a free [Pexels](https://www.pexels.com/api/) key and pick one from "Find a photo" (the photographer is credited).
- **Find the right recipe.** Search by name or ingredient, and filter by meal (breakfast to desserts), main ingredient (chicken, beef, fish, beans…), diet (from your tags) and time, worked out from each recipe so you don't have to tag everything.
- **Notes and history.** Private notes on any recipe, and a record of when you cooked it.
- **Collections.** Group recipes into shelves like "Weeknight", "Christmas" or "Batch cook", in the order you choose, including your household's and public recipes.
- **A shopping list you share.** Invite your partner into your household and you both see one ongoing list, live. "mouth wash" and "Mouthwash" are the same thing, amounts add up ("200 g" + "1 kg" mince is "1.2 kg"), everything is grouped by section in the order of your shop, and close spellings get a "Did you mean…?". Add your own sections ("Deli counter") and keep a section order for each shop you use; everyone picks the shop they're at. In the shop, shopping mode shows the whole list by section in the order you walk the shop, with the screen kept on, and works without signal: changes are kept on your phone, even if you close the app, and sync when you're back online. Add a recipe's ingredients at the servings you're cooking. Ticking things off builds a history of what you buy and when.
- **Plan the week, shop for it.** On the Plan tab, pick meals from your recipe book (decide which on the night), then "Shop for this week" adds up everything they need and sorts it into what to buy, what you've probably got (your staples, or something bought recently, with the reason) and what's already on the list. Mark it cooked from the plan.
- **Knows when you're running low.** From what you tick off, openCook learns how often you buy things and suggests them when they're about due ("milk: every 6 days, it's been 7").
- **Share and copy.** Share a recipe by link with anyone, no account needed: they get a clean page that scales, prints well, shows a preview in chats, and can be imported into any recipe app (another openCook included). Make recipes public to list them in Discover, follow other cooks for a feed of their new public recipes, follow cooks on other openCook servers by their handle (their recipes arrive in full, scale on your server and copy into your book), let people on Mastodon and the fediverse follow you (`@you@your-server`) and see your public recipes in their timelines, and copy someone's to make your own variation (it remembers where it came from).
- **Take your recipes with you.** Download them all, with photos, notes and cooking history, as one file, and import from openCook, Paprika, Mealie or any JSON of schema.org recipes.
- **AI assistants over MCP.** Search, read (scaled), save, edit, note and import recipes; organise collections, follow cooks; read and change the shopping list, meal plan and pantry ("plan dinners for this week from my recipes, then put what we need on the list"). Press **Add to Claude** in Settings (or paste the address into ChatGPT as a connector) and sign in; you choose what it may do and can disconnect it any time. See [docs/MCP.md](docs/MCP.md).
- Passkeys or passwords, invite-only sign-up, light and dark themes, works offline for recipes you've opened.

**Coming next:** likes and replies between servers. See [ROADMAP.md](ROADMAP.md) for more.

## Run it

```bash
mkdir opencook && cd opencook
curl -O https://raw.githubusercontent.com/stretch0/openCook/main/docker-compose.yml
curl -o .env https://raw.githubusercontent.com/stretch0/openCook/main/.env.example
# Set BETTER_AUTH_SECRET (openssl rand -base64 32) and ORIGIN in .env
docker compose up -d
```

Open your `ORIGIN` and create an account: the first one becomes the admin. Your data lives in `./data`.

On Fly.io instead: see [docs/FLY.md](docs/FLY.md).

### Upgrading

```bash
docker compose pull && docker compose up -d
```

Database updates are applied on start. Back up first: `docker compose exec opencook node backup.js`.

## Develop

Node 22 or later.

```bash
npm install
npm run dev        # API on :3000, web app on :4200
npx nx affected -t lint typecheck test build
npm run e2e
```

[CONTRIBUTING.md](CONTRIBUTING.md) has the conventions, [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains how it fits together, and [docs/DESIGN.md](docs/DESIGN.md) covers the design system (tokens and components, also at `/design` in the app).

## Licence

[AGPL-3.0-or-later](LICENSE).
