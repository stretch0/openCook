# openCook

Self-hosted recipe app: recipes that scale, cooking mode, an MCP server for AI assistants, and (next) a shared shopping list and meal plan. Read `docs/ARCHITECTURE.md` first; `ROADMAP.md` has the milestones. The workspace mirrors stretch0/openRun's structure; keep it that way.

## Project conventions

- Shared request/response shapes go in `libs/schemas` (Zod) and are used by `apps/api`, `apps/web` and `libs/mcp`.
- Pure logic (units, parsing, scaling, item matching) goes in `libs/domain` with unit tests, not in routes or components.
- Business logic lives in `apps/api/src/services`; REST routes and MCP tools both call it. New MCP tools go in `libs/mcp` behind `OpenCookServices`, implemented in `apps/api/src/routes/mcp.ts`.
- Schema changes: edit `libs/db/src/schema`, then run `npx nx run db-migrations:generate --name=<description>` and commit the generated SQL. Never hand-edit or change released migrations. `npx nx run db-migrations:check` must pass.
- Relative imports in Node/TS libs use `.js` extensions (`nodenext`).
- Fetching anything a user gave us goes through `safeFetch` in `libs/recipe-import`.
- E2E tests run against the production build; locally pass `CHROMIUM_PATH` if Playwright's bundled browser isn't installed.
- Feature files in `apps/web-e2e/features/` are requirements, owned by people. You can add a new one to propose a requirement, and change step definitions (`apps/web-e2e/steps/`) freely. Never edit or delete an existing feature file or `features.lock`: a hook puts them back. If one looks wrong, tell the user, and don't work around the hook. See `apps/web-e2e/features/README.md`.

# General Guidelines for working with Nx

- For navigating/exploring the workspace, invoke the `nx-workspace` skill first - it has patterns for querying projects, targets, and dependencies
- When running tasks (for example build, lint, test, e2e, etc.), always prefer running the task through `nx` (i.e. `nx run`, `nx run-many`, `nx affected`) instead of using the underlying tooling directly
- Prefix nx commands with the workspace's package manager (e.g., `npx nx build`) - avoids using globally installed CLI
- For Nx plugin best practices, check `node_modules/@nx/<plugin>/PLUGIN.md`. Not all plugins have this file - proceed without it if unavailable.
- NEVER guess CLI flags - always check nx_docs or `--help` first when unsure

## Scaffolding & Generators

- For scaffolding tasks (creating apps, libs, project structure, setup), ALWAYS invoke the `nx-generate` skill FIRST before exploring or calling MCP tools
