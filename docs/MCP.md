# Connecting an AI assistant

openCook has an [MCP](https://modelcontextprotocol.io) server, so an AI assistant can find, save and change your recipes for you: "save this recipe", "what can I make with chickpeas?", "scale the dal for 6 and read me the method".

## Connect Claude or ChatGPT

In openCook, open **Settings → AI assistants**.

- **Claude**: press **Add to Claude**. It opens Claude's _Add custom connector_ screen with openCook's name and address filled in ([Claude's install link](https://claude.com/docs/connectors/building/directory-vs-custom)). Confirm, then Connect.
- **ChatGPT**: press **Add to ChatGPT**. ChatGPT has no link that fills in a connector, so the button copies the address (`https://<your openCook>/mcp`) and opens ChatGPT's Plugins page: choose **+ → Add custom MCP server**, name it, paste the address, create it and sign in. ChatGPT needs a plan that allows custom MCP servers (in a workspace, an admin may have to allow them).
- **Anything else**, or if a button doesn't open: copy the address and add it as a custom connector.

Either way the app sends you to openCook: sign in if you need to, check what it's asking for (untick anything you don't want it to do), and press **Allow**. You're sent back, connected.

Nobody gets in with the address alone: `/mcp` answers 401 without a token, the app only gets one after someone with an account here signs in and allows it, and it only ever sees what that person can. The app gets an access token that lasts an hour and a refresh token it swaps for a new pair each time (a replayed one ends the connection). Disconnect it any time in **Settings → AI assistants**.

This needs openCook on an `https://` address the app can reach (for example Fly.io), because the app's servers connect to it.

## For developers: tokens

Tools that can't sign in (scripts, Claude Code) can use a personal token: `POST /api/tokens` while signed in, with `{"scopes": [...], "expiresInDays": 90}` (and optionally a `name`). It returns the token once. Send it as `Authorization: Bearer ock_…` to `https://<your openCook>/mcp` (Streamable HTTP). Tokens are listed, and can be revoked, in **Settings → AI assistants**.

## What an app may do

Both kinds of connection use the same permissions (scopes): `recipes:read`, `recipes:write`, `lists:read`, `lists:write`, `plan:read`, `plan:write`, `pantry:read` and `pantry:write`. Tools an app isn't allowed to use aren't listed to it.

## Tools

| Tool                     | What it does                                                                                                                                                                                                                                                                                                                                                                  | Needs           |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| `search_recipes`         | Finds recipes by words in the title, description, tags or ingredients, and by meal, main ingredient, diet and time; yours or everyone's public                                                                                                                                                                                                                                | `recipes:read`  |
| `get_recipe`             | A whole recipe; pass `servings` to get every amount scaled                                                                                                                                                                                                                                                                                                                    | `recipes:read`  |
| `list_tags`              | Your tags, most used first                                                                                                                                                                                                                                                                                                                                                    | `recipes:read`  |
| `import_recipe_from_url` | Reads the recipe on a web page without saving it; returns the page text when there's no recipe                                                                                                                                                                                                                                                                                | `recipes:read`  |
| `create_recipe`          | Saves a recipe. Ingredients are best as `{quantity, unit, name, preparation, note}` with the base name ("ginger"); each comes back with `shops_as`, and `new_items` lists unfamiliar names with `did_you_mean`. Amounts in the other measuring system are converted into yours (Settings → Show amounts in) and rounded to amounts you can measure, unless `keep_units: true` | `recipes:write` |
| `update_recipe`          | Changes only the fields passed; `expected_revision` stops it overwriting someone else's edit                                                                                                                                                                                                                                                                                  | `recipes:write` |
| `delete_recipe`          | Deletes a recipe; needs `confirm: true`                                                                                                                                                                                                                                                                                                                                       | `recipes:write` |
| `add_recipe_note`        | Sets your private note on a recipe                                                                                                                                                                                                                                                                                                                                            | `recipes:write` |
| `log_cooked`             | Records that you cooked it, with an optional rating                                                                                                                                                                                                                                                                                                                           | `recipes:write` |
| `fork_recipe`            | Copies someone's public recipe into yours so you can change it                                                                                                                                                                                                                                                                                                                | `recipes:write` |
| `find_recipe_photos`     | Searches Pexels for pictures of a dish (only when the server has `PEXELS_API_KEY`)                                                                                                                                                                                                                                                                                            | `recipes:read`  |
| `set_recipe_photo`       | Makes one of those photos a recipe's picture, crediting the photographer                                                                                                                                                                                                                                                                                                      | `recipes:write` |
| `list_collections`       | Your collections and how many recipes each holds                                                                                                                                                                                                                                                                                                                              | `recipes:read`  |
| `get_collection`         | A collection's recipes, in order                                                                                                                                                                                                                                                                                                                                              | `recipes:read`  |
| `create_collection`      | Makes a collection, optionally with recipes                                                                                                                                                                                                                                                                                                                                   | `recipes:write` |
| `add_to_collection`      | Adds recipes to a collection (any recipe you can see)                                                                                                                                                                                                                                                                                                                         | `recipes:write` |
| `remove_from_collection` | Takes a recipe out of a collection; never deletes the recipe                                                                                                                                                                                                                                                                                                                  | `recipes:write` |
| `get_feed`               | New public recipes from cooks you follow, here and on other servers, newest first                                                                                                                                                                                                                                                                                             | `recipes:read`  |
| `find_cooks`             | Cooks on this server by name or username, with ids for `follow_cook`                                                                                                                                                                                                                                                                                                          | `recipes:read`  |
| `get_cook`               | A cook's bio, counts and public recipes                                                                                                                                                                                                                                                                                                                                       | `recipes:read`  |
| `follow_cook`            | Follows a cook (by id, or the writer of a recipe); the person followed can see it                                                                                                                                                                                                                                                                                             | `recipes:write` |
| `unfollow_cook`          | Stops following a cook                                                                                                                                                                                                                                                                                                                                                        | `recipes:write` |

| `get_shopping_lists` | The household's lists and how much is left on each | `lists:read` |
| `get_shopping_list` | What's still to buy, by section, in the order of the shop you're at; optionally what was bought this week | `lists:read` |
| `get_purchase_history` | When things were bought, newest first, for one item or everything | `lists:read` |
| `add_shopping_items` | Adds lines like "2 x milk"; reports how each name matched, and "did you mean" for new ones | `lists:write` |
| `update_shopping_item` | Changes a line's name, amount, note or section (built-in or your own) | `lists:write` |
| `remove_shopping_items` | Takes lines off without recording a purchase | `lists:write` |
| `check_off_items` | Ticks lines off (recording the purchase), or puts them back | `lists:write` |
| `add_recipe_to_shopping_list` | A recipe's ingredients, scaled to the servings, noting which recipe wanted them | `lists:write` |
| `merge_items` | Two names are the same thing; teaches openCook the household's spelling | `lists:write` |

| `get_meal_plan` | Planned meals, a week from Monday by default | `plan:read` |
| `preview_shopping` | What plan days or recipes need: need / probably_have (with the reason) / already_on_list | `plan:read` |
| `add_to_meal_plan` | Puts a recipe or a note like "Leftovers" on a day | `plan:write` |
| `update_meal_plan_entry` | Moves a meal, changes servings or note, or marks it cooked | `plan:write` |
| `remove_from_meal_plan` | Takes a meal off the plan | `plan:write` |
| `add_needed_to_shopping_list` | Adds what the meals need (only "need" lines unless you pass `include`) | `plan:read` + `lists:write` |
| `get_pantry` | Staples, things running low or run out, and staples not set up yet | `pantry:read` |
| `get_restock_suggestions` | What the household usually buys and is about due to buy again | `pantry:read` |
| `update_pantry` | Marks staples, or things running low / run out / back in | `pantry:write` |

Try: _"Plan dinners Monday to Friday from my recipes, nothing too long on weekdays. Then work out the shopping and check with me about anything we've probably got."_

## Saving recipes from social media

Recipes that aren't private come with a `share_url`: a page anyone can open without an account. Ask _"send me a link to the dal for my sister"_ and the assistant will offer to make it shareable first.

With photo search on, try _"give my recipes without a photo a nice picture"_: `search_recipes` says which have one (`has_photo`).

### Ingredient names

The shopping list adds up ingredients by the item they shop as, so "1 thumb-size piece ginger, grated" and "ginger" should both be **ginger**. The server instructions ask assistants to save ingredients as objects with a base name, putting size in `note` and cutting in `preparation`, and one ingredient per thing ("salt and pepper" is two). After `create_recipe` or `update_recipe`, each ingredient shows `shops_as`, and `new_items` lists names openCook hadn't seen, with close matches to ask the user about before calling `merge_items`.

Plain lines still work: openCook reads "Thumb-size piece fresh ginger" as 1 piece of fresh ginger, moves a leading "thinly sliced" to the preparation, and splits "spring onions and steamed rice" into two ingredients when it knows both.

Most recipe websites publish their recipe in a structured form, which `import_recipe_from_url` reads directly. Instagram, TikTok and YouTube usually don't: there, the tool returns the post's caption and page text, and the assistant reads the recipe out of it and saves it with `create_recipe`. If the page needs a login, paste the caption into the chat instead.
