import { useState } from 'react';
import type { Recipe } from '@opencook/schemas';
import {
  useCollections,
  useCreateCollection,
  useToggleInCollection,
} from '../lib/collections';
import { FormError } from './auth-card';
import { Sheet } from './sheet';

/** Ticks a recipe into collections, or starts a new one with it. */
export function AddToCollectionSheet({
  recipe,
  onClose,
}: {
  recipe: Recipe;
  onClose: () => void;
}) {
  const collections = useCollections(recipe.id);
  const toggle = useToggleInCollection();
  const create = useCreateCollection();
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  // Ticks show at once; the server catches up.
  const [ticked, setTicked] = useState<Record<string, boolean>>({});
  const list = collections.data ?? [];
  const tick = (id: string, add: boolean) => {
    setTicked((t) => ({ ...t, [id]: add }));
    toggle.mutate(
      { id, recipeId: recipe.id, add },
      { onError: () => setTicked((t) => ({ ...t, [id]: !add })) },
    );
  };

  return (
    <Sheet label="Add to collection" onClose={onClose}>
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Add to collection</h2>
        <button
          type="button"
          className="text-sm text-stone-500"
          onClick={onClose}
        >
          Done
        </button>
      </div>
      {collections.isPending ? (
        <p className="text-stone-500">Loading…</p>
      ) : (
        list.length > 0 && (
          <ul className="space-y-1">
            {list.map((c) => (
              <li key={c.id}>
                <label className="flex cursor-pointer items-center gap-3 py-1.5">
                  <input
                    type="checkbox"
                    className="h-5 w-5 accent-brand-600"
                    checked={ticked[c.id] ?? !!c.hasRecipe}
                    onChange={(e) => tick(c.id, e.target.checked)}
                  />
                  <span className="flex-1">{c.name}</span>
                </label>
              </li>
            ))}
          </ul>
        )
      )}
      {naming ? (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            create.mutate(
              { name, recipeIds: [recipe.id] },
              {
                onSuccess: () => {
                  setName('');
                  setNaming(false);
                },
              },
            );
          }}
        >
          <input
            className="input"
            aria-label="Collection name"
            placeholder="Weeknight, Christmas, Batch cook…"
            maxLength={60}
            required
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <div className="flex gap-2">
            <button
              className="btn-primary flex-1"
              disabled={!name.trim() || create.isPending}
            >
              Create
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setNaming(false)}
            >
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <button
          type="button"
          className="btn-secondary w-full"
          onClick={() => setNaming(true)}
        >
          New collection…
        </button>
      )}
      <FormError
        message={create.error?.message ?? toggle.error?.message ?? null}
      />
    </Sheet>
  );
}
