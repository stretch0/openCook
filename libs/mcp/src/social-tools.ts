import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import type {
  CookMatch,
  CookProfile,
  FeedPage,
  FeedQuery,
  FollowState,
  Recipe,
  RecipeSummary,
} from '@opencook/schemas';

/** Profiles, following and the feed; see OpenCookServices. */
export type SocialServices = {
  getFeed(query: FeedQuery): FeedPage;
  getCook(id: string): CookProfile;
  findCooks(q: string): CookMatch[];
  followCook(id: string): FollowState;
  unfollowCook(id: string): FollowState;
  getRecipe(id: string): Recipe;
};

type Ctx = {
  services: SocialServices;
  scopes: readonly string[];
  origin: string;
};

function summary(r: RecipeSummary, origin: string) {
  return {
    id: r.id,
    url: `${origin}/recipes/${r.id}`,
    title: r.title,
    description: r.description,
    servings: r.servings,
    total_minutes: r.totalMinutes,
    tags: r.tags,
    cook: { id: r.owner.id, name: r.owner.name },
    has_photo: r.imageUrl !== null,
  };
}

const followState = (f: FollowState) => ({
  following: f.followedByMe,
  followers: f.followers,
});

const who = {
  cook_id: z.string().max(100).optional().describe("The cook's id."),
  recipe_id: z
    .string()
    .max(100)
    .optional()
    .describe('Or a recipe of theirs, to mean whoever wrote it.'),
};

export function registerSocialTools(
  server: McpServer,
  ctx: Ctx,
  run: (fn: () => unknown) => Promise<CallToolResult>,
) {
  const can = (scope: string) => ctx.scopes.includes(scope);
  const s = ctx.services;
  const cookId = (args: { cook_id?: string; recipe_id?: string }) => {
    if (args.cook_id) return args.cook_id;
    if (args.recipe_id) return s.getRecipe(args.recipe_id).owner.id;
    throw new Error('Give a cook_id or a recipe_id.');
  };

  if (can('recipes:read')) {
    server.registerTool(
      'get_feed',
      {
        title: 'Recipes from cooks the user follows',
        description:
          'New public recipes from the cooks the user follows on this instance, newest first. Pass next as before for more.',
        inputSchema: {
          limit: z.number().int().min(1).max(50).optional(),
          before: z.string().max(100).optional(),
        },
        annotations: { readOnlyHint: true },
      },
      (args) =>
        run(() => {
          const page = s.getFeed({
            limit: args.limit ?? 20,
            before: args.before,
          });
          return {
            recipes: page.recipes.map((r) => summary(r, ctx.origin)),
            next: page.next,
          };
        }),
    );

    server.registerTool(
      'find_cooks',
      {
        title: 'Find cooks by name',
        description:
          'Cooks on this server whose name (or username) has every word given, e.g. "danica lopez" or "lopez". Use it to get a cook_id for get_cook or follow_cook. People on other servers are found by handle in the app, not here.',
        inputSchema: {
          name: z
            .string()
            .trim()
            .min(1)
            .max(100)
            .describe('Their name, or part of it.'),
        },
        annotations: { readOnlyHint: true },
      },
      (args) =>
        run(() =>
          s.findCooks(args.name).map((c) => ({
            id: c.id,
            url: `${ctx.origin}/cooks/${c.id}`,
            name: c.name,
            username: c.username,
            bio: c.bio,
            public_recipes: c.publicRecipes,
            following: c.followedByMe,
          })),
        ),
    );

    server.registerTool(
      'get_cook',
      {
        title: "A cook's profile",
        description:
          "A cook's name, bio, follower counts, whether the user follows them, and their public recipes.",
        inputSchema: who,
        annotations: { readOnlyHint: true },
      },
      (args) =>
        run(() => {
          const p = s.getCook(cookId(args));
          return {
            id: p.id,
            url: `${ctx.origin}/cooks/${p.id}`,
            name: p.name,
            bio: p.bio,
            followers: p.followers,
            following: p.following,
            is_the_user: p.isMe,
            user_follows_them: p.followedByMe,
            recipes: p.recipes.map((r) => summary(r, ctx.origin)),
          };
        }),
    );
  }

  if (can('recipes:write')) {
    server.registerTool(
      'follow_cook',
      {
        title: 'Follow a cook',
        description:
          "Follows a cook so their public recipes show in the user's feed. They can see who follows them. Check with the user first.",
        inputSchema: who,
        annotations: { idempotentHint: true },
      },
      (args) => run(() => followState(s.followCook(cookId(args)))),
    );

    server.registerTool(
      'unfollow_cook',
      {
        title: 'Unfollow a cook',
        description: 'Stops following a cook; their recipes leave the feed.',
        inputSchema: who,
        annotations: { idempotentHint: true },
      },
      (args) => run(() => followState(s.unfollowCook(cookId(args)))),
    );
  }
}
