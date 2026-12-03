# Requirements

The `.feature` files here say what openCook must do, in plain language. They're run end to end against the real app: the production build, a real browser, a real database. They're also the requirements, and they're treated differently from code.

**Feature files are requirements. People own them.**

- **Agents can propose a requirement** by adding a new feature file. A person reviews it in the pull request (`CODEOWNERS` asks for a review of `features/`). New files pass CI; a person adds them to `features.lock` with `--update`, after which they're guarded like the rest.
- **Agents can't edit or delete an existing feature file.** A Claude Code hook (`.claude/hooks/guard-features.mjs`) puts back any change made during a tool call. If a requirement looks wrong, say so; don't change it.
- **Changing a requirement is a deliberate step.** Edit the file, run `node scripts/check-features.mjs --update` (from `apps/web-e2e`), and commit both. `CODEOWNERS` asks for a review of `features/` and the lock.

**Step definitions are code. Anyone changes them.** `../steps/*.ts` say how today's screens do what a feature describes. Change them freely when the screens change. Find things by role and label, the way a person would, not by CSS class or position.

## Writing a rule

Each `Rule:` is one sentence in [EARS](https://alistairmavin.com/ears/) form, with the scenarios that prove it underneath:

| Pattern                                  | Use it for                              |
| ---------------------------------------- | --------------------------------------- |
| `THE SYSTEM SHALL …`                     | Always true                             |
| `WHEN <event>, THE SYSTEM SHALL …`       | A response to something happening       |
| `WHILE <state>, THE SYSTEM SHALL …`      | While something is true                 |
| `IF <unwanted>, THEN THE SYSTEM SHALL …` | Errors and edge cases                   |
| `WHERE <feature>, THE SYSTEM SHALL …`    | Only when a feature or device allows it |

Say what a person can see or do, not how a screen does it: no buttons, classes or layouts. "Then I see the recipe" is good; "Then the third card has class active" isn't.

## Where each scenario came from

Every scenario carries a tag saying where it came from:

- **`@baseline`**: how openCook behaved before requirements were written down, confirmed by a person reading it.
- **`@issue-42`**: the GitHub issue that asked for it.
- **`@quarantine`** (alongside one of the above): the scenario is flaky. It has an issue, and it doesn't run in CI until that's fixed (`QUARANTINE=1 npx playwright test` runs it). A suite people learn to ignore is worse than none.

`scripts/check-features.mjs` runs in CI (`nx run web-e2e:check`). It fails a rule that isn't EARS or has no scenario, a scenario with no source tag, and any feature file in `features.lock` that was changed or deleted without updating the lock. New feature files pass, with a note that they aren't locked yet.

## Running them

```bash
npx nx e2e web-e2e        # bddgen turns features + steps into tests, then Playwright runs them
```

`features/accessibility.feature` runs axe on the main screens, in light and dark. The colours themselves are checked without a browser in `libs/design-tokens` (see docs/DESIGN.md).
