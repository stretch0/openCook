# openCook

[![CI](https://github.com/stretch0/openCook/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/stretch0/openCook/actions/workflows/ci.yml)
[![CodeQL](https://github.com/stretch0/openCook/actions/workflows/codeql.yml/badge.svg?branch=main)](https://github.com/stretch0/openCook/actions/workflows/codeql.yml)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/stretch0/openCook/badge)](https://scorecard.dev/viewer/?uri=github.com/stretch0/openCook)
[![Docker image](https://img.shields.io/badge/image-ghcr.io%2Fstretch0%2Fopencook-3e6b4e?logo=docker&logoColor=white)](https://github.com/stretch0/openCook/pkgs/container/opencook)
[![Licence: AGPL-3.0](https://img.shields.io/github/license/stretch0/openCook)](LICENSE)

**A self-hosted recipe book for home cooks**, with an AI assistant if you like.

Keep your recipes in one place, scale them to however many people you're feeding, and cook from a screen that stays on. Paste a link and openCook reads the recipe for you. Connect Claude (or any MCP client) and just ask: _"save this recipe"_, _"what can I make with chickpeas?"_, _"read me the dal for six"_.

It runs as one Docker image on your own server, a Raspberry Pi or a small [Fly.io](docs/FLY.md) machine, and installs on your phone as an app (PWA). Inspired by [openGym](https://github.com/DuarteSantos8/openGym); built like [openRun](https://github.com/stretch0/openRun).

**Try it:** [opencook-demo.fly.dev](https://opencook-demo.fly.dev) signs you in as Sam, who cooks for a household of two: recipes, this week's plan and a shared shopping list. It resets every night.

> **Status: early, and in daily use.** Recipes, cooking, the shared list, meal planning, sharing, the fediverse and the MCP server all work. Releases are tagged ([v0.1.0](https://github.com/stretch0/openCook/releases) was the first) and the image is published as `0.1` for each release line; `latest` follows `main`. See [ROADMAP.md](ROADMAP.md).

<table>
  <tr>
    <td><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/recipes-dark.png"><img src="docs/images/recipes-light.png" alt="Your recipes: this week's meals, search, filters, collections and the recipe list" width="200"></picture></td>
    <td><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/recipe-dark.png"><img src="docs/images/recipe-light.png" alt="Cooking a recipe: ingredients ticked off as you go, servings to scale, steps ticked off as you go" width="200"></picture></td>
    <td><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/plan-dark.png"><img src="docs/images/plan-light.png" alt="This week's meal plan, with a button to shop for it" width="200"></picture></td>
    <td><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/list-dark.png"><img src="docs/images/list-light.png" alt="The shared shopping list, sorted by section, saying which recipe wanted each thing" width="200"></picture></td>
  </tr>
</table>

## Why openCook?

There are good self-hosted recipe managers already (Mealie, Tandoor, KitchenOwl). openCook's focus is a household's week of cooking, with an AI assistant that can do the planning and the list for you:

- **Your AI assistant, built in.** Add openCook's address to Claude, ChatGPT or any assistant that takes MCP connectors, sign in, and choose what it may do. Then just ask: _"plan dinners for this week from my recipes and put what we need on the list"_, or _"save this recipe"_ with a link or a social media post. You can disconnect it any time.
- **From the plan to the shop.** "Shop for this week" turns the meal plan into the shopping list, leaving out what you've probably got and saying why. The household shares one live list that works without signal, merges "Mouthwash" and "mouth wash", adds amounts up, follows each shop's layout and suggests what you're running low on.
- **It's on the fediverse.** Follow cooks on other openCook servers and copy their recipes into your book; people on Mastodon can follow your public recipes.
- **Anyone can try it without signing up**, as a guest, and keep everything when they do.

## What it does today

- **Recipes that scale.** Ingredients are stored as amounts and units, so changing the servings rescales everything (in the method too) and shows it the way a cook would write it: 6 tsp becomes 2 tbsp, ⅓ cup stays ⅓ cup. Choose metric or US measures once, in Settings.
- **Write recipes the easy way.** Paste or type ingredients one per line ("2-3 cloves garlic, crushed") and openCook works out the amount, unit and preparation.
- **Import from a link.** Most recipe sites publish their recipe in a structured form, and openCook reads it directly, photo included. For social media posts, your AI assistant reads the caption and saves the recipe.
- **Cook from the recipe.** Switch on **Keep screen on** so it doesn't go dark while you cook; and tick off ingredients and steps as you go (kept if you reload).
- **Photos** from your camera or files, resized and stripped of location data. No photo? A drawing that suits the dish stands in, or add a free [Pexels](https://www.pexels.com/api/) key and pick one from "Find a photo" (the photographer is credited).
- **Find the right recipe.** Search by name or ingredient, and filter by meal (breakfast to desserts), main ingredient (chicken, beef, fish, beans…), diet (from your tags) and time, worked out from each recipe so you don't have to tag everything.
- **Notes and history.** Private notes on any recipe, and a record of when you cooked it.
- **Collections.** Group recipes into shelves like "Weeknight", "Christmas" or "Batch cook", in the order you choose, including your household's and public recipes.
- **A shopping list you share.** Invite your partner into your household and you both see one ongoing list, live. "mouth wash" and "Mouthwash" are the same thing, amounts add up ("200 g" + "1 kg" mince is "1.2 kg"), shopping mode groups everything by section in the order of your shop, and close spellings get a "Did you mean…?". Add your own sections ("Deli counter") and keep a section order for each shop you use; everyone picks the shop they're at. In the shop, Shop turns the list into a checklist with the screen kept on; ticks stay put until you finish the shop, when they're bought. Regulars puts the things you usually buy back on the list in a tap. Make extra lists for a barbecue or a party: they're just yours until you share them with your household. It works without signal: changes are kept on your phone, even if you close the app, and sync when you're back online. Add a recipe's ingredients at the servings you're cooking. Ticking things off builds a history of what you buy and when.
- **Plan the week, shop for it.** On the Plan tab, pick meals from your recipe book (decide which on the night), then "Shop for this week" adds up everything they need and sorts it into what to buy, what you've probably got (your staples, or something bought recently, with the reason) and what's already on the list. Mark it cooked from the plan.
- **Knows when you're running low.** From what you tick off, openCook learns how often you buy things and suggests them when they're about due ("milk: every 6 days, it's been 7").
- **Share and copy.** Share a recipe by link with anyone, no account needed: it opens in openCook, scales, shows a preview in chats, and can be imported into any recipe app (another openCook included). Make recipes public to list them in Discover, find cooks on your server by name and follow them for a feed of their new public recipes, follow cooks on other openCook servers by their handle (their recipes arrive in full, scale on your server and copy into your book), let people on Mastodon and the fediverse follow you (`@you@your-server`) and see your public recipes in their timelines, and copy someone's to make your own variation (it remembers where it came from).
- **Take your recipes with you.** Download them all, with photos, notes and cooking history, as one file, and import from openCook, Paprika, Mealie or any JSON of schema.org recipes.
- **AI assistants over MCP.** Search, read (scaled), save, edit, note and import recipes; organise collections, follow cooks; read and change the shopping list, meal plan and pantry ("plan dinners for this week from my recipes, then put what we need on the list"). Add its address from Settings to Claude, ChatGPT or any assistant that takes MCP connectors, and sign in; you choose what it may do and can disconnect it any time. See [docs/MCP.md](docs/MCP.md).
- **Try it without signing up.** Anyone can open openCook and start saving recipes, list items and plans straight away, as a guest. Sign up later and keep everything; sign in to an account you already have and what you saved as a guest is added to it. Connecting AI assistants, sharing recipes publicly, the fediverse and household invites need an account.
- Passkeys or passwords, invite-only sign-up, light and dark themes, works offline for recipes you've opened.

**Coming next:** likes and replies between servers. See [ROADMAP.md](ROADMAP.md) for more.

## Self-hosting with Docker

```bash
mkdir opencook && cd opencook
curl -O https://raw.githubusercontent.com/stretch0/openCook/main/docker-compose.yml
curl -o .env https://raw.githubusercontent.com/stretch0/openCook/main/.env.example
```

Set `BETTER_AUTH_SECRET` (`openssl rand -base64 32`) and `ORIGIN` (the URL people will use) in `.env`, then:

```bash
docker compose up -d
```

Open the URL. The first account you create becomes the admin. Everything is stored in `./data` (see [Backups](#backups)).

No server of your own? [docs/RAILWAY.md](docs/RAILWAY.md) deploys it on Railway in a few clicks, and [docs/FLY.md](docs/FLY.md) runs it on Fly.io; each costs a few dollars a month.

Anyone who opens your openCook can use it as a guest, without signing up, until they choose to. Guests nobody uses are deleted: after a day if they saved nothing, after 90 days otherwise. Set `GUEST_ACCESS=false` to turn this off. It's off already with `INVITE_ONLY=true`.

Passkeys need HTTPS (or `localhost`), so put openCook behind a reverse proxy such as Caddy or Traefik for anything beyond local use. When you do, set `TRUST_PROXY=true`. All settings are listed in [.env.example](.env.example). To run a public demo with sample data instead, see [docs/DEMO.md](docs/DEMO.md).

### Upgrading

Back up first, then:

```bash
docker compose pull
docker compose up -d
```

Database changes are applied when openCook starts; `docker compose logs opencook` shows how many. There's no way back to an older version except restoring the backup you made before upgrading.

### Backups

Everything lives in two places: the `./data` folder and your `.env`. Keep `.env` safe as well, because `BETTER_AUTH_SECRET` signs everyone's sessions. A database restored without it works, but everyone has to sign in again.

`./data` holds:

| Path                                   | What it is                                                                     |
| -------------------------------------- | ------------------------------------------------------------------------------ |
| `opencook.db` (plus `-wal` and `-shm`) | The database: accounts, recipes, notes, lists, plans, settings, fediverse keys |
| `uploads/`                             | Recipe photos                                                                  |
| `backups/`                             | Copies made by `backup.js`                                                     |

The simplest backup is to stop openCook, copy the folder and start it again:

```bash
docker compose stop
tar czf opencook-$(date +%F).tar.gz data .env
docker compose start
```

To back up without stopping, copy the database with the built-in command first (copying `opencook.db` itself while openCook runs can miss recent changes), then archive the folder:

```bash
docker compose exec opencook node backup.js
tar czf opencook-$(date +%F).tar.gz --exclude='data/opencook.db*' data .env
```

The archive then holds the database copy from `data/backups/`. Delete old copies from `data/backups/` now and then.

To restore, stop openCook, unpack the archive, and if it came from `backup.js`, put that copy in place as `opencook.db`:

```bash
docker compose stop
tar xzf opencook-2026-12-01.tar.gz
rm -f data/opencook.db-wal data/opencook.db-shm
cp data/backups/opencook-2026-12-01T0915.db data/opencook.db   # only for backup.js copies
docker compose start
```

A backup from an older version is upgraded when openCook starts. Each person can also download their own recipes, with photos and notes, from Settings.

### Forgotten passwords

There's no password reset by email, and admins can't reset passwords from inside the app. Whoever runs the server can:

```bash
docker compose exec opencook node reset-password.js someone@example.com
```

It prints a temporary password and signs that person out everywhere. Send it to them privately; they can change it in Settings.

## Your data and privacy

- People on your server can find you by name to follow you (they only see your public recipes); turn that off in Settings if you'd rather not be found.
- New recipes you write, import from a link or add through an AI assistant are public: in Discover, by share link, and to followers on other servers if you turn the fediverse on. Choose "Only me" or "Anyone with the link" in Settings to change that for new recipes, or change any one recipe from its share sheet. Copies you save from other cooks, and recipes imported from a file, stay private to you and your household.
- Your household shares a shopping list (and any other lists you choose to share), a meal plan and a pantry, and can open each other's private recipes. Notes, collections and your cooking history are yours alone.
- AI assistants only get what you allow when you connect them, and you can disconnect them in Settings at any time.
- Admins manage invites; they can't see other people's private recipes in the app.
- Whoever runs the server can read what's stored on it, as with any server. Set `INSTANCE_CONTACT` so members know who that is, and only host data for people who trust you.

## Development

You need Node 22 or later.

```bash
npm install
npm run dev
```

The API runs on http://localhost:3000 and the PWA on http://localhost:4200, which proxies `/api` to the API. The development database is created at `./data/opencook.db`.

| Command                                        | What it does                                             |
| ---------------------------------------------- | -------------------------------------------------------- |
| `npm run dev`                                  | API and web app in watch mode                            |
| `npm run lint`                                 | ESLint and type checks                                   |
| `npm test`                                     | Unit tests (Vitest)                                      |
| `npm run e2e`                                  | Playwright tests against the production build            |
| `npm run db:generate -- --name=<description>`  | Generate a migration after changing `libs/db/src/schema` |
| `npx nx affected -t lint typecheck test build` | Only what your change affects                            |

The repo is an [Nx](https://nx.dev) monorepo. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how it fits together, and [docs/DESIGN.md](docs/DESIGN.md) for the design system (also at `/design` in the app). To retake the screenshots above, run the demo and `node scripts/screenshots.mjs`, then `node scripts/social-preview.mjs` for the repository's social preview card (see [docs/DEMO.md](docs/DEMO.md)).

Want to help? See [CONTRIBUTING.md](CONTRIBUTING.md).

## Supporting openCook

openCook is free and always will be, with every feature in the version you host. If it's useful to you, you can [sponsor it on GitHub](https://github.com/sponsors/stretch0). Deploying through the Railway template also helps: Railway shares part of what it earns from it with the project.

## Licence

[AGPL-3.0-or-later](LICENSE). If you run a modified openCook for other people, you must share your changes.
