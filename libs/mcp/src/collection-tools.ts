import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import type {
  Collection,
  CollectionSummary,
  CreateCollection,
} from '@opencook/schemas';

/** The collection operations the tools need; see OpenCookServices. */
export type CollectionServices = {
  listCollections(): CollectionSummary[];
  getCollection(id: string): Collection;
  createCollection(input: CreateCollection): Collection;
  addToCollection(id: string, recipeIds: string[]): Collection;
  removeFromCollection(id: string, recipeIds: string[]): Collection;
};

type Ctx = {
  services: CollectionServices;
  scopes: readonly string[];
  origin: string;
};

const recipeIds = z.array(z.string()).min(1).max(100);

export function registerCollectionTools(
  server: McpServer,
  ctx: Ctx,
  run: (fn: () => unknown) => Promise<CallToolResult>,
) {
  const can = (scope: string) => ctx.scopes.includes(scope);
  const s = ctx.services;
  const present = (c: Collection) => ({
    id: c.id,
    name: c.name,
    url: `${ctx.origin}/collections/${c.id}`,
    recipes: c.recipes.map((r) => ({
      id: r.id,
      title: r.title,
      total_minutes: r.totalMinutes,
      servings: r.servings,
      tags: r.tags,
      owner: r.owner.name,
    })),
  });

  if (can('recipes:read')) {
    server.registerTool(
      'list_collections',
      {
        title: 'List collections',
        description:
          'The user\'s recipe collections (like "Weeknight" or "Christmas"), with how many recipes each holds.',
        annotations: { readOnlyHint: true },
      },
      () =>
        run(() =>
          s.listCollections().map((c) => ({
            id: c.id,
            name: c.name,
            recipe_count: c.recipeCount,
          })),
        ),
    );

    server.registerTool(
      'get_collection',
      {
        title: 'Get a collection',
        description:
          "A collection's recipes, in the user's order. Use get_recipe for a recipe's ingredients and method.",
        inputSchema: { id: z.string() },
        annotations: { readOnlyHint: true },
      },
      (args) => run(() => present(s.getCollection(args.id))),
    );
  }

  if (can('recipes:write')) {
    server.registerTool(
      'create_collection',
      {
        title: 'Make a collection',
        description:
          'Makes a new collection of recipes, optionally with some recipes in it. Check list_collections first: names must be different.',
        inputSchema: {
          name: z.string().min(1).max(60),
          recipe_ids: z.array(z.string()).max(100).optional(),
        },
      },
      (args) =>
        run(() =>
          present(
            s.createCollection({ name: args.name, recipeIds: args.recipe_ids }),
          ),
        ),
    );

    server.registerTool(
      'add_to_collection',
      {
        title: 'Add recipes to a collection',
        description:
          "Adds recipes to the end of a collection. Any recipe the user can see works, not just their own. Recipes already in it don't move.",
        inputSchema: { collection_id: z.string(), recipe_ids: recipeIds },
      },
      (args) =>
        run(() =>
          present(s.addToCollection(args.collection_id, args.recipe_ids)),
        ),
    );

    server.registerTool(
      'remove_from_collection',
      {
        title: 'Take recipes out of a collection',
        description:
          'Takes recipes out of a collection. The recipes themselves are kept.',
        inputSchema: { collection_id: z.string(), recipe_ids: recipeIds },
      },
      (args) =>
        run(() =>
          present(s.removeFromCollection(args.collection_id, args.recipe_ids)),
        ),
    );
  }
}
