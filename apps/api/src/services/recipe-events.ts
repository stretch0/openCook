import { EventEmitter } from 'node:events';
import type { Db } from '@opencook/db';
import type { Recipe } from '@opencook/schemas';

/**
 * A recipe was made, changed or deleted, with who could see it before and
 * after. Federation listens, to post public recipes to followers elsewhere.
 * `db` says which app it happened in (tests run several in one process).
 */
export type RecipeChange = {
  db: Db;
  recipeId: string;
  ownerId: string;
  was: Recipe['visibility'] | null;
  now: Recipe['visibility'] | null;
};

const emitter = new EventEmitter();
emitter.setMaxListeners(0);

export function recipeChanged(change: RecipeChange) {
  emitter.emit('change', change);
}

export function onRecipeChange(listener: (change: RecipeChange) => void) {
  emitter.on('change', listener);
  return () => emitter.off('change', listener);
}
