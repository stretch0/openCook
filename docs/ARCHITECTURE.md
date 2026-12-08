# Architecture

## Overview

openCook ships as **one Docker image**. A Node API built with [Hono](https://hono.dev) serves `/api`, the MCP endpoint at `/mcp` and the built PWA, all from one origin, so passkeys and cookies just work. Data lives in **SQLite** at `/data/opencook.db`, with uploaded photos in `/data/uploads`.

```
browser / installed PWA ──► api (Hono, Node 22) ──► SQLite (/data)
AI assistant (MCP) ───────►   ├─ /api/auth/*   Better Auth (password, passkeys)
                              ├─ /api/*        app routes (REST + Zod)
                              ├─ /mcp          MCP server (Streamable HTTP, API tokens)
                              └─ /*            built PWA (apps/web/dist)
```

The layout copies [openRun](https://github.com/stretch0/openRun) on purpose: the same Nx setup, the same lib split and the same image and Fly deploy, so `nx affected` only builds and tests what a change touches.

## Monorepo layout

| Project              | Purpose                                                                                        |
| -------------------- | ---------------------------------------------------------------------------------------------- |
| `apps/api`           | Hono server. Bundled with esbuild into one file; third-party packages stay external.           |
| `apps/web`           | React 19 + Vite PWA (`vite-plugin-pwa`), React Router, TanStack Query, Tailwind CSS 4          |
| `apps/web-e2e`       | The requirements (Gherkin feature files) run end to end against the production build           |
| `libs/schemas`       | Zod schemas and types shared by the API, the web app and the MCP server                        |
| `libs/db`            | Drizzle schema and database client                                                             |
| `libs/db-migrations` | Generated SQL migrations and the `generate` / `check` / `migrate` targets                      |
| `libs/domain`        | Pure, unit-tested cooking logic: units, ingredient parsing, scaling, item identity             |
| `libs/recipe-import` | Reads recipes from web pages (schema.org JSON-LD), with a fetch that refuses private networks  |
| `libs/mcp`           | The MCP server: tools, instructions and the Streamable HTTP handler                            |
| `libs/design-tokens` | Colours, type, spacing and radii as data; generates the web theme CSS ([DESIGN.md](DESIGN.md)) |
| `libs/ui`            | React components (Button, Card, fields, Sheet…) built from the tokens                          |

Libraries are not buildable. They export TypeScript source (`package.json` `exports` → `src/index.ts`), and the consuming app's bundler compiles it. Projects are configured in each `package.json`'s `"nx"` key; there are no `project.json` files.

`libs/mcp` doesn't import the API. It declares `OpenCookServices`, and `apps/api/src/routes/mcp.ts` implements it with the same service functions the REST routes use, so the tools and the app can't drift apart.

## Database and migrations

- The schema lives in `libs/db/src/schema`, one file per area (`auth`, `households`, `items`, `recipes`).
- Migrations live in their own Nx project, `libs/db-migrations`. Because of that:
  - `nx affected -t check` only runs when the schema or the migrations change, and fails CI if the schema changed without a migration.
  - `apps/api` has an implicit dependency on `db-migrations`, so a new migration also rebuilds the image.
- On startup the API applies pending migrations, then adds any missing items from the starter catalogue (`seedCatalogue`). Upgrading a self-hosted instance is just pulling a new image.
- Never edit a migration once it has been released.

## Recipes and amounts

The part that makes scaling work is how amounts are stored. Each `recipe_ingredient` has:

- `quantity` and `quantity_max` (for "2–3"), as numbers;
- `unit`: a code from `UNITS` in `libs/domain/src/units.ts`. Mass and volume units convert through grams and millilitres; everything else (`clove`, `can`, `pinch`…) only combines with itself;
- `name`, `preparation` ("finely chopped"), `note` ("400g"), `optional`;
- `scaling`: `linear` (most things), `fixed` (1 bay leaf whatever the servings) or `to_taste`;
- `raw_text`, the line as it was written;
- `item_id`, the item it is (see below).

`parseIngredientLine` reads lines such as "1 ½ cups plain flour, sifted", "2-3 cloves garlic", "200g butter" and "2 x 400g tins chickpeas"; `ingredientLine` writes an ingredient back as a line that parses the same way, which is how the editor round-trips ingredients as plain text. It also reads the name as the thing you'd buy: a sized piece ("thumb-size piece of ginger", "2 cm piece", "small knob of butter") becomes 1 piece or knob with the size as the note, and a leading preparation ("thinly sliced spring onions") moves to the preparation, except for products named that way ("chopped tomatoes", "minced beef"). When a line with no amount names two things the household already knows ("salt and pepper"), saving splits it in two (`splitCompoundIngredient`). The recipe editor shows what each line shops as, using `POST /api/items/preview`, which matches names without creating items. On start, `tidyIngredients` re-reads saved lines whose name still came from their line, merges household items whose name now reads as another item, and combines the list lines that leaves duplicated; a second run changes nothing.

Showing an amount is `displayAmount(ingredient, factor, preference)`: scale by `target servings ÷ recipe servings`, pick a sensible unit (`bestUnit`: 6 tsp → 2 tbsp, 1500 g → 1.5 kg, metric ↔ US on request) and round to what a cook would write (`⅓ cup`, `235 g`).

**Steps scale too.** `scaleStep` finds weights and volumes written in a step ("add 200 g flour") and scales them, leaving times, temperatures and counts alone. Agents can also write `{{ing:<ingredient id>}}` (shows that ingredient's scaled amount and name) or `{{qty:2 cups}}`. Ingredient ids are kept across edits so these keep pointing at the right thing.

Each recipe has a `revision`. Edits may send `expectedRevision`; a mismatch is a 409, so an agent and a person editing at once can't silently overwrite each other.

## Items: knowing two names are the same thing

`item` is the catalogue of things you cook with or buy: shared rows (`household_id` null) come from `libs/domain/src/catalogue.ts`; households add their own the first time a name is typed. `item_alias` holds other names.

Two names are the same item when they share a **normal key** (`normalItemKey`): lowercase, accents folded, punctuation and spaces removed, the last word made singular, and descriptions like "large" or "fresh" dropped. So "Mouth wash", "mouth-wash" and "Mouthwash" are all `mouthwash`, and "Large free-range eggs" is `egg`.

Matching (`matchItem`, `resolveItems`) looks for an exact key or alias, household items first. Close spellings ("mouthwsh") are **only ever suggestions** (edit distance scaled by length, plus prefixes), never merged silently. The catalogue doesn't need to be complete; it just gives good autocomplete and aisles from day one. Households teach it their own names by merging items on the shopping list (below).

## Households

- Everyone is in exactly one household (`household`, `household_member`); it's created with the account. Items, shopping lists and purchases belong to the household; recipes stay with their owner.
- `household_invite` is a single-use link valid for 7 days. Joining moves you across: whatever was still to buy on your old ongoing list is added to the new one (`carryOverList`), your recipes' ingredients are re-linked to items the new household can see (`relinkRecipeItems`), and a household left empty is deleted. Leaving gives you a fresh household of your own.

## Guests

People can use openCook without signing up. Everything lives in `apps/api/src/services/guests.ts`.

- **What a guest is.** A guest is a real user, made with Better Auth's anonymous plugin. The row has `user.is_anonymous` set, the name "Guest" and an email on `guest.opencook.invalid`, a domain that can't receive mail. A guest gets a household like anyone else, so every service works unchanged.
- **Made on the first save, not on opening the app.** Nobody becomes a guest by looking around. All of this happens in `api()` in `apps/web/src/lib/api.ts`:
  - The first non-GET request with no session waits for one shared `signIn.anonymous()` promise, then sends. Changes sent at the same moment share the same guest.
  - Reads, and `readOnly` POSTs such as the item preview, never create a guest.
  - Offline list changes wait in their queue. TanStack pauses mutations offline, so no guest is created without signal.
  - Live list updates (SSE) only open once there is a session.
  - When the guest is made, every query is invalidated and refetched as them.
- **Signed-out reads.** `routes/signed-out.ts` answers the main screens' GETs for a request with no session. These are recipes (Discover still shows public recipes), a recipe shared by link, facets, collections, the feed, lists, the ongoing list, plan, pantry, purchases, shops, sections, aisles and items. The answers are what a new user would see, using an empty viewer. Everything else still goes through `requireUser` and returns 401. The web app lets a signed-out visitor into the pages when `/api/instance` says `guestAccess`. The header shows "Sign in", and guests see a bar asking them to sign up.
- **Signing up upgrades the guest in place** (`POST /api/me/upgrade` → `upgradeGuest`). The same user row gets the name and email. A `credential` account is added, with the password hashed by Better Auth's own `password.hash`, so signing in with it works. Then `is_anonymous` is set to false. If they sign up with a passkey added as a guest, only the flag changes. The id never changes, so nothing has to move, and the household's "Guest’s kitchen" is renamed.
  - _Why not Better Auth's own sign-up?_ The anonymous plugin's sign-up makes a _new_ user and calls `onLinkAccount` to move data from the guest. That would run the whole merge for every guest who signs up, the common case. A before hook on `/sign-up/email` would have to replace Better Auth's handler and fake its response. An explicit endpoint is simple, testable, checks invites and email clashes the same way sign-up does, and covers the passkey-only case. If a guest does call `/sign-up/email`, it still works: the new user gets the guest's things through the merge below.
- **Signing in to an existing account merges** (`onLinkAccount` → `mergeGuestInto`, one transaction). Then the plugin deletes the guest. Every column that points at a user:

  | Column                                                                                             | In the merge                                                              |
  | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
  | `recipe.owner_id`, `image.owner_id`, `cook_log.user_id`                                            | moved                                                                     |
  | `recipe_note.user_id`                                                                              | moved; the account's note wins on the same recipe                         |
  | `collection.owner_id`                                                                              | moved; a collection with the same name gets the guest's recipes, appended |
  | `follow.follower_id`, `follow.followee_id`                                                         | moved; dropped if already following, or if it would be a self-follow      |
  | `shopping_list_item.added_by` / `checked_by`, `purchase_event.user_id`, `meal_plan_entry.added_by` | moved                                                                     |
  | `shop_choice.user_id`                                                                              | moved, unless the account already picked a shop                           |
  | `idempotency_key.user_id`                                                                          | moved; the account's key wins                                             |
  | `passkey.user_id`                                                                                  | moved, so a passkey added as a guest still signs in                       |
  | `invite.created_by` / `used_by`, `household_invite.created_by` / `used_by`                         | moved                                                                     |
  | `household_member.user_id`                                                                         | the guest's membership is removed                                         |
  | `session`, `account`, `api_token`, `oauth_code`, `oauth_grant`, `actor_key` (`user_id`)            | deleted with the guest; guests can't have tokens, grants or keys          |

  When the guest was the only member of their household, its contents move to the account's household. That covers list lines (onto the account's ongoing list), named lists, purchases, plan entries, pantry, item preferences, sections, shops and household items. An item with the same normal key as one of the account's becomes that item, and everything pointing at it is re-linked. Where pantry or preference rows clash, the account's row is kept. A household the guest shared with others stays with those people, and the guest's recipes are re-linked to the account's household's items.

- **Needs an account.** `needsAccount(action)` returns a 403 saying "Sign up to …". Routes use it through the `requireAccount` middleware, and services through `assertAccount`. It covers:
  - API tokens, `/mcp`, and the OAuth consent API (`/connect`)
  - fediverse opt-in, and a profile bio (a public profile)
  - unlisted or public recipes; imports by guests are made private
  - household invites

  A guest's profile is a 404 to everyone else. The web app shows `SignUpPrompt` in place of each of these.

- **Settings.** `GUEST_ACCESS` defaults to on, and to off when `INVITE_ONLY` is set. Demo mode always turns it off. There are no guests before the admin account exists. Creating a guest is limited to 20 an hour per address (`rateLimit.customRules`, Better Auth's in-memory store, active in production).
- **Cleanup.** `scheduleGuestCleanup` runs at startup and then hourly. It deletes guests over a day old who saved nothing, and any guest unused for 90 days, judged by their latest session. Sharing a household with others counts as having saved something. Sessions last 90 days from last use (`session.expiresIn` in `auth.ts`, for accounts too), because a guest whose session ends has no way back to their things. A deleted guest's photo files go too, unless an account saved the same photo (identical photos share one file).

## Shopping lists

- `shopping_list`: one `ongoing` list per household (made when first needed; can't be deleted) plus any `named` lists. The API accepts `ongoing` in place of its id. A named list starts private to whoever made it (`owner_id`, `shared` false) and they can share it with the household (`PATCH /api/lists/:id` with `shared`); the ongoing list is always shared. `loadList` is the one access check, used by every list route, the event stream and MCP: someone else's private list is a 404. Lists from before sharing was a choice have no owner and stay shared; anyone in the household can make one private, and it becomes theirs. Private lists move with their owner when they join or leave a household. `owner_id` isn't a foreign key: SQLite can't add one with `ON DELETE` to an existing table.
- `shopping_list_item` is a line: display name, `item_id`, amount, note, `sources` (which recipes wanted it, at what servings), who added it, and `checked_at`/`checked_by`.
- **Adding** (`addToList`) parses each line with `parseIngredientLine`, resolves the name to an item (`resolveItems`: exact key, alias, or a new household item with "Did you mean…?" suggestions) and, if that item already has an unticked line whose amount it can be added to (`combineAmounts`: same unit, or both weights / both volumes), adds to that line. Otherwise it's a new line.
- **Sections (aisles)**: a line's section is its item's category, overridden per household by `household_item_preference` when someone moves it. `household.aisle_order` keeps the household's order of the shop (`aisleOrder` fills in any section it hasn't placed); `groupByAisle` sorts by it, and lists carry it so the app and `get_shopping_list` both shop section by section.
- **Your own sections**: `household_section` rows. A section's id is its key, used as a line's category like the built-in keys. Moving an item into one is always kept as a `household_item_preference` (never on the item), so removing a section deletes those preferences and items fall back to their usual section. `aisleOrder(order, keys)` and `groupByAisle(items, order, sections)` take them; a section a shop hasn't placed goes just before Other.
- **Shops**: `shop` rows, each with its own `aisle_order`, starting from the household's usual order (`household.aisle_order`), which is used when no shop is picked, so households without shops work as before. `shop_choice` holds each person's pick: per person, since people in a household often shop at different places, and on the server so it follows them across devices and to MCP. Lists carry `sections`, `shop` and `shops`, and `aisleOrder` is the picked shop's. Section and shop changes call `listChanged` for every list in the household.
- **New items** get a section from `guessCategory`: the longest run of words in the name that matches a known item's name or alias (later runs first, since the end of a name says what it is: "tinned tomatoes, chopped" → tinned tomatoes → Cupboard), else Other.
- **The list and shopping mode**: the list screen is for building the list: one plain list in the order things were added, each line with a pencil to edit it. The page is for adding things: its header is just the list's name, a Shop button and the ⋯ menu. The name opens your lists, to switch or start a new one; private ones are marked "Only you". The ⋯ menu shares a list you made with the household or makes it private again. Shop opens shopping mode (`/list/shop`, full screen, screen kept on), a checklist by section in the order of the shop picked there (no editing), where ticks stay in place and are kept on the device (`lib/shop-ticks.ts`, cleared on sign-out); nothing is bought until Finish shop, which sends a `check` for each ticked line through the offline queue. Regulars (`/list/regulars`, `GET /api/pantry/regulars`) lists everything the household has bought, due things first, with + Add to put it back in last time's amount. Less-used actions (share, regulars, sharing with the household, section order, shops, pantry, invite) are in the ⋯ menu. Sheets lift above the on-screen keyboard using the visual viewport.
- **Sharing**: the plan shows who shares it ("You and Alex · Invite"; "Just you · Share this plan", which can be hidden); the list says so in its lists sheet, with Invite someone, and in its ⋯ menu. Inviting makes a household invite (`POST /api/household/invites`) and offers it to copy or send, saying what the other person gets. Settings still manages the household.
- **Sending a list**: "Share" in the list's ⋯ menu hands the list to the phone's share menu (WhatsApp, Messages…) as text, the list's name then one `- 2 x milk` line per thing (`listAsText` in `libs/domain`). Browsers without a share menu copy it instead.
- **Merging** (`mergeItems`): the old item's key and aliases become household aliases of the kept item. A household alias claims its key, so a shared catalogue item that was merged away no longer matches for that household. List lines, purchases and the household's recipe ingredients move across; a household-owned item is deleted.
- **Ticking off** sets `checked_at` and writes a `purchase_event` (household, item, name, amount, time, who, source `list`/`mcp`, the line it came from). Unticking deletes that event, so mistakes don't pollute the history.
- **Recipes to the list** (`addRecipeToList`): scaled with `scaleAmount`, a range buys the larger amount, optional and to-taste ingredients are skipped unless picked, and each line records the recipe in `sources`.
- **Live updates**: every change calls `listChanged(listId)`, an in-process event emitter (one server, so no broker is needed). `GET /api/lists/:id/events` is a Server-Sent Events stream that sends `ready`, then `changed` on each edit, with a comment every 25 s to keep proxies from closing it. The web app refetches on each event; the service worker never caches the stream.
- **Opening on the last copy.** The web app's whole query cache is saved to `localStorage` (`PersistQueryClientProvider` with the async storage persister, `apps/web/src/lib/cache.ts`), and queries stay in memory for as long as the saved copy is kept (7 days). Opening the app shows recipes, the plan and the list from the saved copy at once; once it's restored everything is marked stale, so what's on screen refetches in the background and updates if it changed. Throwaway answers (previews, photo search, suggestions, admin) and a signed-out `me` aren't saved. The cache belongs to one person: signing out empties it and the saved copy, and when someone else signs in on the device (`claimCache`, checked against the owner kept beside it) their data is dropped before anything shows.
- **Offline changes.** Adding, ticking, editing and removing lines are TanStack Query mutations under one key (`apps/web/src/lib/list-sync.ts`; the pure logic is in `list-queue.ts`). `setMutationDefaults` gives them their `mutationFn`, so they can run after a restart, and a scope, so they run one at a time in order. Without signal they pause. `persistQueryClient` with the async storage persister saves the waiting ones, the lists and the real ids of lines added offline to `localStorage`, under a key per person, and restores them when someone signs in; `resumePausedMutations()` sends them then and when the connection returns. The screen lays the waiting mutations (`useMutationState`) over the last list fetched, so they show after a restart too. Lines added offline have a temporary id; the `mutationFn` swaps it for the real one, from the saved ids, when a later change is sent. Ticking and then unticking a line before either is sent removes the waiting tick from the mutation cache rather than sending both, so it can't undo a partner's tick. A change the server will never accept (400, 403, 404, 409, 410, 422; a 404 when someone else deleted the line) is dropped quietly; anything else is retried with backoff.
- **Idempotency.** Adds send an `Idempotency-Key`, made when the change is and kept in the mutation's variables, so a resumed or retried add resends the same key. `once()` (`apps/api/src/services/idempotency.ts`) stores the key with the first response in `idempotency_key`, in the same transaction as the add, for 30 days, and answers a repeat with that response (`Idempotent-Replayed: true`), so a resend after a lost reply doesn't add "2 x milk" twice, even when the add was folded into an existing line. Ticks, edits and removals set a final state, so they need no key.

## Meal plan and pantry

- `meal_plan_entry`: a meal the household means to cook in a week. `date` is the Monday of that week, or, with `on_day`, the particular day it's planned for (YYYY-MM-DD in the household's calendar; "this week" uses the user's time zone). The API exposes this as `week` and `day` (null for any day). Also `slot` (breakfast/lunch/dinner/snack), an optional `recipe_id` plus a `title` (the recipe's title when planned, or free text), servings (the recipe's when empty), note and `cooked_at`. Marking it cooked also writes a `cook_log` row for the recipe.
- **Shopping for meals** (`shoppingNeeds`): takes plan days (meals not yet cooked) and/or recipes with servings, scales each recipe's non-optional ingredients, and adds them up with `aggregateNeeds` (same item, compatible amounts). Each line is sorted by `classifyNeed`:
  - **already on the list**: an unticked line for that item;
  - **need**: marked low or run out, or a staple that's overdue, or bought regularly and due again;
  - **probably have**: a staple ("You always have this"), bought within half its usual gap, or (with too little history to know the gap) bought in the last 3 days, with the reason in words.
    `addNeedsToList` adds the chosen lines (by default those marked need) through `addToList`, keeping every recipe in the line's `sources`. The app always shows the sorted lines for review first; nothing is left off silently.
- `pantry_item` (household, item): `staple` and `status` (`have`/`low`/`out`). Ticking an item off the list sets it back to `have`. Rows that say nothing (`have`, not a staple) are removed. `SUGGESTED_STAPLES` in `libs/domain/src/planning.ts` seeds the first-run checklist.
- **Running low** (`restockState`): purchases on the same day count as one shop; with three or more shops, the usual gap is the median gap in days, and an item is due once the time since it was last bought reaches 85% of that. `restockSuggestions` lists due items that aren't on the ongoing list, most overdue first.
- Household members can open each other's private recipes (not edit them), since a shared plan needs everyone's ingredients.

## Visibility, notes and copies

- Recipes are `private` (the owner and their household), `unlisted` (anyone signed in here with the link) or `public` (listed in Discover). Only the owner can change one.
- A recipe the cook writes, imports from a link or adds through MCP starts at their `user.new_recipe_visibility` (Settings → Profile → "Who can see new recipes", `public` by default) when the request doesn't name one. `recipeInputSchema.visibility` is optional: left out on create it means that setting, and on update it keeps the current value. Copies of other cooks' recipes (`forkRecipe`, remote copies) and recipes from an export or another app's file (`services/transfer.ts`) start `private` whatever the setting.
- `recipe_note` is one private note per person per recipe, including other people's recipes.
- `cook_log` records each time someone cooked a recipe; it feeds "last cooked".
- Forking copies a recipe with `forked_from_id` and an `origin` (author, instance, revision), so copies keep their provenance, including, later, across instances.

## Photos

`POST /api/images` takes an upload, turns it upright, shrinks it to at most 1600 px and stores it as WebP without metadata (so no location from a phone camera) at `DATA_DIR/uploads/<sha256>.webp`. Identical photos share one file. `GET /api/images/:id` serves them to anyone with the unguessable link, cached forever. A recipe can also name an `imageUrl`, which is downloaded through the safe fetch below.

Recipes without a photo show a drawing chosen by `recipeKind` (in `libs/domain`), which guesses the sort of dish (soup, stew, pasta, bake…) from the title and tags.

With `PEXELS_API_KEY` set, `GET /api/photos/search` searches [Pexels](https://www.pexels.com/api/) and `POST /api/photos/use` takes a photo id, looks the photo up again (so the browser can't hand us an arbitrary link), downloads it from `images.pexels.com` only, and stores it like an upload with the photographer's name and links, which are shown under it. Pexels' licence allows keeping a copy, so photos keep working offline. (Unsplash was considered, but its API terms require loading photos from its servers.) `PUT /api/recipes/:id/image` changes just a recipe's photo.

## Collections

`collection` (owner, name) and `collection_recipe` (collection, recipe, position) hold a person's named groups of recipes. Collections are personal, like tags and notes, so they move with their owner between households; names are unique per person, ignoring case. A collection can hold any recipe its owner can open; recipes that stop being visible (say after leaving a household) are hidden on read, not removed. Deleting a recipe removes it from every collection, and deleting a collection never deletes recipes. `reorder` in `libs/domain` applies a new order, keeping ids it doesn't mention after the ones it does. The cover is the first recipe with a photo (`coverRecipe`), else the first recipe's drawing.

## Profiles and following

Each person has a profile at `/cooks/:id`: their name, an optional bio (`user.bio`, up to 200 characters), follower and following counts, and their public recipes. `follow` links a follower to a followee; each side is either a local user (`follower_id` / `followee_id`) or, later, an ActivityPub actor (`follower_actor_uri` / `followee_actor_uri`), and CHECK constraints require exactly one per side and forbid following yourself. Follows here are `accepted` at once; a follow of a remote actor will wait as `pending` until its server's Accept arrives, and `activity_uri` keeps the Follow activity's id to match Accept, Reject and Undo. Only public recipes appear on profiles and in the feed (`getFeed`: newest first, paged by a `createdAt_id` cursor). Counts are visible to anyone signed in; only you can list your followers and who you follow.

**Finding cooks** (`searchCooks`, `GET /api/cooks?q=`, MCP `find_cooks`): anyone signed in can find anyone on this server by name or username, unless they've turned off Settings → Profile → "Let people here find me" (`user.findable`, on by default; their profile still opens from their recipes). Every word typed has to match part of one ("lopez dan" finds Danica Lopez), case-insensitively; `@name` and `@name@this-host` look for a username. Results say how many public recipes each has and whether you follow them. Another cook's recipe (here, or from a server you follow) has **Save to my recipes**, which makes a private copy that remembers where it came from (`forkRecipe`).

**Discover** has two tabs:

- **Recipes**: one search box for other cooks' public recipes, here (`GET /api/recipes?scope=all&q=`) and from other servers (`searchRemoteRecipes`, `GET /api/remote/recipes?q=`). With nothing typed it shows new recipes from the cooks you follow (the feed), then new public recipes from everyone here.
- **People**: one **Find cooks** box. Plain text searches cooks here and, as you type, cooks on other servers that someone here follows (`searchKnownRemoteCooks`, `GET /api/remote/cooks?q=`). A handle (`@name@their-server`) or a profile URL is looked up on that server instead (see Following elsewhere). Below it are **Following** and **Followers**, the five newest of each, with "See all N" links to `/following` and `/followers`. Those pages list everyone, with a filter by name or handle that runs in the browser, since the lists are small. Followers have a **Follow back** button, and only you can see the list.

ActivityPub has no shared search, so searching other servers reaches only what this server already knows: recipes from cooks someone here follows (`remote_recipe`), and those cooks themselves. Cooks elsewhere who only _follow_ people here aren't searchable, so who follows whom stays private.

## Export and import

`GET /api/transfer/export` writes every recipe you own as a zip with `opencook.json` (`{format: "opencook-recipes", version: 1, exportedAt, recipes}`, Zod in `libs/schemas/src/transfer.ts`) and photos under `images/`. Each recipe carries its structured ingredients (ids kept, so `{{ing:…}}` still works) and each as a plain `line` for other apps, steps with sections and timers, tags, servings, times, source, visibility, your private note, your cook log and its photo with credit. Importing an export into a fresh account reproduces the recipes.

`POST /api/transfer/import` takes an openCook export, a Paprika `.paprikarecipes`, a Mealie recipe JSON or export zip, or a JSON file of schema.org Recipes. The parsers live in `libs/recipe-import/src/files` and read one recipe at a time; `services/transfer.ts` creates each through `createRecipe` (so lines are parsed like any other), stores photos through `saveImage`, skips likely duplicates (same title and source link) and reports what was imported, skipped and failed, per recipe.

The file is untrusted. `libs/recipe-import/src/zip.ts` is a small zip reader on `node:zlib`: it refuses encrypted, split and ZIP64 archives, skips unsafe paths (absolute, `..`), checks CRCs, and enforces 200 MB per upload, 10,000 entries, 25 MB per entry and 400 MB in total. Sizes are checked from the central directory before anything is decompressed, and decompression is capped at each entry's declared size, so zip and gzip bombs stop at once.

## Federation (ActivityPub)

openCook speaks ActivityPub through [Fedify](https://fedify.dev) (`apps/api/src/federation/`), mounted as Hono middleware that answers only its own paths. It's opt-in per person: Settings → Fediverse sets `user.federated` and a `user.username` (lowercase letters, digits, underscores; it can't change once people elsewhere follow it). Until then nothing about them is served.

- **Discovery**: WebFinger maps `acct:username@host` (and `https://host/@username`) to the actor `/ap/users/<user id>`, a `Person` with RSA and Ed25519 keys (made on first use, kept in `actor_key`), inbox, outbox and followers. `/@username` is a server-rendered public profile listing their public recipes; the actor URL opened in a browser redirects there. NodeInfo is at `/nodeinfo/2.1`.
- **Following**: the inbox (`/ap/users/<id>/inbox`, shared `/ap/inbox`; HTTP signatures checked by Fedify) accepts `Follow` at once, keeps the follower in `remote_actor` and a `follow` row with `follower_actor_uri`, and replies `Accept`. `Undo(Follow)` and an account's `Delete` remove them. The followers collection is used only for delivery and isn't served (who follows whom is private).
- **Publishing**: recipe services emit a change (`services/recipe-events.ts`) with the visibility before and after; `federation/publish.ts` turns it into `Create` (made public), `Update` (a public recipe changed) or `Delete` (made private or deleted) of a `Note` at `/ap/recipes/<id>`, sent to followers' shared inboxes. The Note's HTML has the title, description, servings and time, a link to the recipe (`/recipes/<id>`, whose JSON-LD lets another openCook import it), the photo as an attachment and tags as hashtags. Imports from a backup don't announce.
- **Following elsewhere** (`federation/remote.ts`, `/api/remote`): someone with federation on looks a cook up by handle (`lookupObject`: WebFinger, then the actor) and follows: a `follow` row with `followee_actor_uri`, `pending` until their server's `Accept` (matched by the Follow's id), then `accepted`; `Reject` or unfollowing (which sends `Undo`) removes it. On Accept we read their outbox's recent posts so the feed doesn't start empty.
- **Their recipes**: a `Create`/`Update` of a `Note` from someone followed here, whose `url` is on their own server, is read from that page with the importer (its schema.org JSON-LD, through `safeFetch`) and kept in `remote_recipe` (lines, steps, servings, times, tags, photo link); other posts, like Mastodon toots, are ignored. `Delete` removes it, and so does nobody here following them any more. The feed merges them with local follows by time; `/remote/:id` shows one with ingredients parsed so it scales, and "Save to my recipes" makes a private recipe with the original as its source (the photo is downloaded).
- Tested end to end with two openCook servers in one process (`federation-instances.spec.ts`), with real HTTP signatures.
- **Storage**: Fedify's key–value store and message queue are tables in our SQLite (`fedify_kv`, `fedify_queue`; `federation/store.ts`), so deliveries and their retries survive Fly stopping the machine.
- Turning it off removes followers elsewhere and makes the actor, profile and posts 404.

## Shared recipe pages

A recipe has one address, `/recipes/:id`, in the app and to share (`routes/shared.ts`). `/r/:id`, the old share address, redirects to it.

- **Signed in, or signed out where guests are allowed:** the app. When the recipe is unlisted or public, its HTML carries the recipe's link preview (Open Graph), schema.org `Recipe` JSON-LD and a canonical link, and the app reads it without a session (`signed-out.ts`). So chat apps preview it, `libs/recipe-import` (and other recipe apps) import it by link, and a visitor can save it or add it to their list as a guest. `/recipes/new` is the app too.
- **Signed out, guests off (`GUEST_ACCESS=false`, invite-only, demo):** `services/public-page.ts` renders an unlisted or public recipe as plain HTML, with the same preview and JSON-LD. `?servings=` scales it without JavaScript.
- **Private, or no such recipe, signed out:** a 404 with a link to sign in, giving nothing of it away.

Unlisted recipes send `noindex`. Everything people typed is HTML-escaped, and the JSON-LD escapes `<` so a title can't close its script tag. The response varies by cookie, and the service worker leaves `/r/` to the server. A test checks the import round trip.

## Importing recipes

`libs/recipe-import` fetches a page and reads its schema.org `Recipe` (inside `@graph`, arrays, `HowToSection`s…). Nearly every recipe site publishes one, so no AI is needed for websites. When there isn't one (often social media), it returns the page's caption and text for an AI assistant to read; the assistant then calls `create_recipe`.

`safeFetch` only allows http(s), resolves the host and refuses loopback, private, link-local and other non-public addresses (checking every redirect hop), and limits time and size. `ALLOW_PRIVATE_IMPORTS=true` lifts the address check for people with recipe sites on their own network.

## MCP

- `/mcp` is a stateless Streamable HTTP endpoint (`WebStandardStreamableHTTPServerTransport`, JSON responses). Each request builds a server for the token's user.
- Auth is a personal API token (`ock_…`, created in Settings → AI assistants). Only its SHA-256 is stored. Tokens have scopes (`recipes:read`, `recipes:write`) and an optional expiry; tools a token can't use aren't listed.
- Recipe tools: `search_recipes`, `get_recipe` (scaled to any servings), `list_tags`, `import_recipe_from_url`, `create_recipe`, `update_recipe` (partial, with `expected_revision`), `delete_recipe` (needs `confirm: true`), `add_recipe_note`, `log_cooked`, `fork_recipe`.
- List tools (`libs/mcp/src/list-tools.ts`, scopes `lists:read` / `lists:write`): `get_shopping_lists`, `get_shopping_list`, `get_purchase_history`, `add_shopping_items`, `update_shopping_item`, `remove_shopping_items`, `check_off_items`, `add_recipe_to_shopping_list`, `merge_items`. Purchases ticked off by an assistant are recorded with source `mcp`.
- The server's instructions tell the assistant to search before creating, ask before deleting, check "did you mean" suggestions with the user, and ask about things they probably already have before adding a recipe's ingredients.
- **Sign-in for apps (OAuth 2.1, `apps/api/src/services/oauth.ts`).** openCook is its own authorization server, following the MCP authorization spec:
  - `/mcp` answers unauthenticated requests with `401` and `WWW-Authenticate: Bearer resource_metadata=…`, pointing to `/.well-known/oauth-protected-resource/mcp` (RFC 9728), which names this origin as the authorization server; `/.well-known/oauth-authorization-server` (RFC 8414) lists the endpoints.
  - Clients register at `/oauth/register` (RFC 7591; public clients only, https redirects or http on localhost). Discovery says `client_id_metadata_document_supported: false`, so apps such as Claude register rather than give a URL for us to fetch (claude.ai refuses fetches from servers with 403). A client that sends an https URL as its `client_id` anyway still works: the client ID metadata document is fetched through `safeFetch`, must repeat its own URL as `client_id`, and is cached for a day (`oauth_client`).
  - `/oauth/authorize` hands the request to the web app's `/connect` page, which needs the person's session. It checks the request through `/api/oauth/request`: problems with the client or redirect URI are shown on the page (never redirected), and anything else goes back to the app as an OAuth error. PKCE with S256 is required, and the `resource`, when given, must be this server's `/mcp`.
  - Allowing creates a single-use code (stored hashed, 10 minutes, bound to the client, redirect URI, PKCE challenge, scopes and resource). `/oauth/token` swaps it for an access token (an `ock_` API token that expires in an hour, linked to an `oauth_grant`) and a refresh token (`ocr_`, stored hashed on the grant).
  - Refreshing rotates the refresh token and deletes the grant's earlier access tokens. Presenting the previous refresh token again means it leaked, so the whole grant is deleted.
  - `/oauth/revoke` (RFC 7009) ends a grant (refresh token) or a single access token. Settings lists grants as Connected apps; disconnecting deletes the grant and its tokens. Because the `api_token.grant_id` column was added with `ALTER TABLE`, which can't cascade in SQLite, grant tokens are deleted explicitly first.
  - Discovery, registration, token and revocation endpoints and `/mcp` allow any origin (CORS), since none of them use cookies.

See [MCP.md](MCP.md) for connecting an assistant.

## Testing

- Vitest everywhere; `*.spec.ts` next to the code.
- API tests run `createApp` against an in-memory database (`apps/api/src/test-utils.ts`). The MCP tests connect the real MCP client to the app through `app.request`.
- `apps/api/src/routes.spec.ts` lists every Hono route (`app.routes`) and calls each one with no session. A mutating route must answer 401 (or be on its list of public routes), never 500, and must write no rows. Every GET must avoid a 500 and write nothing, and the main screens' GETs must answer 200. A new route is covered automatically. `guests.spec.ts` covers guests, upgrading, and the merge, with one test per area.
- End to end (`apps/web-e2e`), with [playwright-bdd](https://vitalets.github.io/playwright-bdd/):
  - **Requirements:** feature files in `features/`, one EARS rule per requirement with the scenarios that prove it. See `features/README.md`.
  - **Steps:** step definitions in `steps/`, code that finds things by role and label.
  - **Running:** `bddgen` turns both into Playwright tests, which run against the production bundle with a fresh `DATA_DIR` on port 3100 (or `E2E_PORT`). `0-first-run.feature` runs first and sets up the admin.
  - **Accounts:** every other scenario signs up a fresh cook through the API and seeds what it needs from there. `guests.feature` starts signed out instead, and becomes a guest in the browser. The test server runs with `TRUST_PROXY=true`, and each sign-up comes from a made-up `X-Forwarded-For`, so the per-address sign-up limit doesn't slow the run.
  - **Accessibility:** `accessibility.feature` runs axe (WCAG 2.2 AA) on the main screens in light and dark.
  - **Checks:** `nx run web-e2e:check` checks each rule's form and each scenario's source tag.
