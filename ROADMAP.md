# Roadmap

openCook is a self-hosted recipe app for home cooks: track, find and create recipes; plan the week; shop together; and let an AI assistant do the typing over MCP.

## Decisions

- **Architecture:** the same as [openRun](https://github.com/stretch0/openRun). An Nx monorepo with npm workspaces, Hono + SQLite/Drizzle, a React PWA, one Docker image and Fly.io. Databases and logic live in libs, so `nx affected` builds and tests only what changed.
- **AI goes through the user's own assistant (MCP).** The server holds no LLM keys. Websites are imported by reading their schema.org data; the assistant handles social media posts and judgement calls.
- **Federation later, but designed for it now.** Recipes have stable URLs and copies record their `origin` (author, instance, revision), so ActivityPub can be added without changing the model.
- **Item identity:** a small starter catalogue, plus items each household learns as it types. Names are compared by a normal key ("mouth wash" = "Mouthwash"); close spellings are only ever suggested, never merged silently. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#items-knowing-two-names-are-the-same-thing).

## M0 – Foundation ✅

- Nx workspace mirroring openRun: `api`, `web`, `web-e2e`, `schemas`, `db`, `db-migrations`, `domain`
- Better Auth (passwords, passkeys, first user is admin, invite-only), PWA shell, one Docker image, docker-compose, Fly.io config, CI with `nx affected`

## M1 – Recipes ✅

- ✅ Ingredient model built for scaling: amount, range, unit code, item, preparation, scaling rule; parsing from plain lines
- ✅ Recipe editor (ingredients and method as text, sections, tags, visibility), photos from camera or files
- ✅ Servings toggle that rescales ingredients and the amounts in steps; metric/US display
- ✅ Cooking mode: step by step, wake lock, swipe, timers detected from the text
- ✅ Private notes, "I cooked this" history
- ✅ Import from a link (schema.org JSON-LD), safe against private-network fetches
- ✅ Discover public recipes on the instance; copy ("fork") with provenance
- ✅ MCP server at `/mcp` with scoped, revocable API tokens and recipe tools
- ✅ Starter item catalogue (~400 groceries and household things with aisles and aliases), item matching

## M2 – Households and the shared shopping list ✅

- ✅ Invite someone into your household with a link (single use, 7 days); leave for a household of your own
- ✅ **One ongoing list per household**, plus optional named lists ("BBQ Saturday")
- ✅ Items resolve through the item catalogue: same key or alias joins the existing line and adds the amounts when the units are compatible ("200 g" + "1 kg" → "1.2 kg"), aisles group the list, "Did you mean…?" for close spellings, and "these are the same" merges teach the household's aliases (moving its lines and purchase history across)
- ✅ Moving an item to another aisle is remembered for the household
- ✅ Regulars: everything the household has bought, due things first, back on the list in a tap (replaced "Recently bought")
- ✅ Live updates between phones (Server-Sent Events); ticks show at once and are sent in the background
- ✅ Every tick-off writes a **purchase event** (item, amount, when, who); unticking removes it
- ✅ Add a recipe's ingredients at the chosen servings, picking which ones (to-taste and optional ones start unticked); lines say which recipes wanted them
- ✅ MCP: `get_shopping_lists`, `get_shopping_list`, `add_shopping_items`, `update_shopping_item`, `remove_shopping_items`, `check_off_items`, `add_recipe_to_shopping_list`, `merge_items`, `get_purchase_history`, behind new `lists:read` / `lists:write` scopes
- ✅ Changes made with no signal are kept across restarts of the app (a persistent offline queue) and synced once, safely, when the connection is back

## M3 – Meal planner and pantry

- ✅ Week planner shared by the household: recipes (at chosen servings) or notes like "Leftovers" per day and meal; move, remove, mark cooked (logs it on the recipe); "Add to meal plan" from a recipe
- ✅ "Shop for this week": the week's ingredients added up across recipes and sorted into **to buy**, **probably got** (with the reason) and **already on the list**, reviewed before anything is added; each line names its recipes
- ✅ Pantry: staples you always have (a common-staples checklist to start), things marked running low or run out (buying them clears it)
- ✅ **Running low** from purchase history: median gap between purchases (once bought three times); suggested at 85% of the usual gap, on the list page and in the pantry
- ✅ Household members can see each other's recipes (only the owner edits), so either can plan and shop for them
- ✅ MCP: `get_meal_plan`, `add_to_meal_plan`, `update_meal_plan_entry`, `remove_from_meal_plan`, `preview_shopping`, `add_needed_to_shopping_list`, `get_pantry`, `update_pantry`, `get_restock_suggestions`, with `plan:*` and `pantry:*` scopes
- ✅ **Sign in from claude.ai and ChatGPT**: openCook is its own OAuth 2.1 server for `/mcp` (protected resource and server discovery, dynamic client registration and client ID metadata documents, PKCE S256 only, tokens for the `/mcp` resource, a consent screen that lets you untick permissions, hour-long access tokens and rotating refresh tokens where a replayed one ends the connection, revocation, and "Connected apps" in Settings)

## Planning by the week ✅

- ✅ The plan is the meals you mean to cook this week, not a timetable: decide on the night. A day is optional ("Sunday roast")
- ✅ "Plan the week" on the recipes list: a picking mode where tapping a recipe ticks it for this week (the list stays clean otherwise), and a bar showing how many meals are planned with the way to shop for them
- ✅ The Plan tab opens on this week; next weeks to plan ahead, earlier weeks to look back (read-only)

## Shopping by section ✅

- ✅ The household's own section order (the order you walk round your shop), set from the list and shared
- ✅ Shopping mode: a checklist by section, the screen kept on, live with a partner's changes; ticks are kept on the phone and bought together when the shop is finished
- ✅ New items get a section guessed from known items ("cherry vine tomatoes" goes in Fruit & veg) instead of Other
- ✅ Your own sections (e.g. "Deli counter") and several shops, each with its own section order; everyone picks the shop they're at, on the list

## Recipe pictures ✅

- ✅ Recipes without a photo get a drawing that suits the dish (soup, stew, pasta, salad, bake, bread, breakfast, fish, meat, drinks), guessed from the title and tags
- ✅ "Find a photo" from Pexels with an optional free key: a copy is kept on your server, the photographer is credited under it; from the recipe page or the editor
- ✅ MCP: `find_recipe_photos`, `set_recipe_photo`, and `has_photo` in search results, so an assistant can fill in pictures for you

## Sharing recipes by link ✅

- ✅ `/r/<id>`: a page for recipes shared with "anyone with the link" or public, readable signed out, rendered by the server (fast, works without JavaScript, prints cleanly), with a servings stepper
- ✅ schema.org Recipe JSON-LD, so any openCook or recipe app imports it by link; Open Graph tags for previews in chats; "anyone with the link" pages ask search engines not to index them
- ✅ Share sheet: choose who can open the link, then share, copy or preview it; "Stop sharing" makes the link stop working
- ✅ MCP: `share_url` on recipes that aren't private

## Collections ✅

- ✅ Personal, ordered collections of any recipe you can see, shown as shelves on the Recipes page; add from a recipe; MCP tools

## Export and import ✅

- ✅ openCook export (a versioned zip with photos, notes and cook history) that round-trips; import from openCook, Paprika, Mealie and schema.org JSON, skipping duplicates, with a summary of what happened to each recipe; limits against zip and gzip bombs

## M4 – Social

- ✅ Profiles (bio, follower counts) and following on one instance, a Following feed of public recipes in Discover, and `get_feed` / `get_cook` / `follow_cook` / `unfollow_cook` for assistants. The follow model already allows remote ActivityPub actors, ready for M5
- Compare a copy with its original

## M5 – Federation

ActivityPub via [Fedify](https://fedify.dev).

- ✅ **Publish** (step 1): turn it on in Settings and pick a handle; people on Mastodon and other fediverse apps follow `@you@cook.example` and see your public recipes as posts (title, description, timings, photo, hashtags and a link to the full recipe). Editing a public recipe updates the post; making it private or deleting it removes it. Follows are accepted and listed with your followers; a public profile at `/@you`; WebFinger and NodeInfo; deliveries queued in the database so they survive restarts
- ✅ **Follow** (step 2): follow a cook on another openCook server by their handle (Discover → Following); their server accepts, their recent recipes are fetched, and new, changed and unshared recipes follow along. Recipes arrive in full (read from their shared page's JSON-LD), scale on your server, and copy into your own book with a link back
- Later: likes and replies from Mastodon shown on the recipe

## Later

- Nutrition estimates, collections, push reminders ("defrost the chicken"), translations
