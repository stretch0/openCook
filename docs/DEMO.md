# The public demo

`DEMO_MODE=true` turns an instance into a public demo. On every start, and every night at 04:00 UTC, it:

1. Empties the database and the uploaded photos under `DATA_DIR`.
2. Seeds sample data through the API (`apps/api/src/demo/seed.ts`). The dates follow the day it runs, so the demo always looks current. The sample data is:
   - Sam and Alex, a household of two.
   - Ten recipes with sections, step timers, notes and a cooking history.
   - Two collections.
   - This week's meal plan.
   - A shared shopping list.
   - Pantry staples.
   - Priya, another cook here, whose public recipes are in Sam's feed.

   Seeding takes a second or two, and the server answers once it's done.

Visitors are signed in as Sam as soon as they open the demo, with nothing to fill in; after signing out, **Try the demo** on the sign-in page signs them back in. Everyone shares that login, so demo mode turns off anything that would:

- change the login, or let a visitor keep a way back in:
  - making accounts, and every account change through Better Auth (password, email, passkeys, deleting the account);
  - API tokens;
  - connecting an AI assistant (OAuth);
  - leaving or joining a household;
  - admin tools;
- store a visitor's files: photo uploads, photo search downloads, importing a file of recipes, and pictures from imported links (the recipe itself still imports);
- reach other servers: turning on the fediverse, and following cooks elsewhere.

Everything else works and is undone by the next reset.

**Everything in the database is replaced.** Never set `DEMO_MODE` on an instance with real data.

## Running it on Fly.io

[`deploy/demo/fly.toml`](../deploy/demo/fly.toml) runs the published image with demo mode on. The demo needs no volume: the machine's disk is thrown away on every restart or deploy, which is a reset anyway.

```bash
fly apps create opencook-demo
fly secrets set -a opencook-demo BETTER_AUTH_SECRET="$(openssl rand -base64 32)"
fly deploy -c deploy/demo/fly.toml --ha=false
```

Change `app` and `ORIGIN` in the file if you use another app name or your own domain.

After that, the Docker image workflow can deploy each new image from `main` to the demo, which also resets it. Give it the app's name and a deploy token for it:

```bash
gh variable set FLY_DEMO_APP -R stretch0/openCook --body opencook-demo
fly tokens create deploy -a opencook-demo | gh secret set FLY_DEMO_API_TOKEN -R stretch0/openCook
```

Keep it to **one machine, always on**:

- Each machine has its own database. Two machines would show visitors different demos, and they'd lose their sign-in as requests moved between them.
- A stopped machine would seed again when it woke, resetting the demo in the middle of someone's visit.

## README screenshots

`scripts/screenshots.mjs` signs in to a running demo and saves light and dark screenshots to `docs/images/`:

```bash
docker build -t opencook .
docker run --rm -p 3000:3000 -e DEMO_MODE=true -e BETTER_AUTH_SECRET="$(openssl rand -base64 32)" opencook
node scripts/screenshots.mjs http://localhost:3000
```

It needs Playwright's Chromium (`npx playwright install chromium`), or set `CHROMIUM_PATH`.

The repository's social preview card comes from the same screenshots. After retaking them, run `node scripts/social-preview.mjs` and upload `docs/images/social-preview.png` under Settings → General → Social preview (GitHub has no API for it).
