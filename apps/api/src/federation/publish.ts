import type { Db } from '@opencook/db';
import type { Config } from '../config.js';
import {
  onRecipeChange,
  type RecipeChange,
} from '../services/recipe-events.js';
import { sharedRecipe } from '../services/public-page.js';
import { federatedUser, type OpenCookFederation } from './federation.js';
import { recipeCreate, recipeDelete, recipeUpdate } from './notes.js';

/**
 * Posts public recipes to their owner's followers elsewhere: a recipe made
 * public is a Create, a change to a public recipe an Update, and one made
 * private or deleted a Delete. Only for people who've turned federation on.
 */
export function publishRecipes(
  fed: OpenCookFederation,
  db: Db,
  config: Config,
): () => void {
  return onRecipeChange((change) => {
    if (change.db !== db) return;
    publish(fed, db, config, change).catch((e) =>
      console.warn('Could not post a recipe to the fediverse:', e),
    );
  });
}

export async function publish(
  fed: OpenCookFederation,
  db: Db,
  config: Config,
  { recipeId, ownerId, was, now }: Omit<RecipeChange, 'db'>,
) {
  const wasPublic = was === 'public';
  const isPublic = now === 'public';
  if (!wasPublic && !isPublic) return;
  if (!federatedUser(db, { id: ownerId })) return;
  const ctx = fed.createContext(new URL(config.origin));
  const activity = isPublic
    ? (wasPublic ? recipeUpdate : recipeCreate)(
        ctx,
        sharedRecipe(db, recipeId),
        ownerId,
      )
    : recipeDelete(ctx, recipeId, ownerId);
  await ctx.sendActivity({ identifier: ownerId }, 'followers', activity, {
    preferSharedInbox: true,
  });
}
