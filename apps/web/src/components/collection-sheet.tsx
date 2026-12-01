import { useState } from 'react';
import type { Recipe } from '@opencook/schemas';
import {
  useCollections,
  useCreateCollection,
  useToggleInCollection,
} from '../lib/collections';
import { FormError } from './auth-card';
import { Button, Input, Sheet } from '@opencook/ui';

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
        <Button variant="tertiary" size="sm" onClick={onClose}>
          Done
        </Button>
      </div>
      {collections.isPending ? (
        <p className="text-muted">Loading…</p>
      ) : (
        list.length > 0 && (
          <ul className="space-y-1">
            {list.map((c) => (
              <li key={c.id}>
                <label className="flex cursor-pointer items-center gap-3 py-1.5">
                  <input
                    type="checkbox"
                    className="h-5 w-5 accent-accent"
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
          <Input
            aria-label="Collection name"
            placeholder="Weeknight, Christmas, Batch cook…"
            maxLength={60}
            required
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <div className="flex gap-2">
            <Button
              type="submit"
              variant="primary"
              className="flex-1"
              disabled={!name.trim() || create.isPending}
            >
              Create
            </Button>
            <Button
              variant="secondary"

              onClick={() => setNaming(false)}
            >
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <Button
          variant="secondary"
          className="w-full"
          onClick={() => setNaming(true)}
        >
          New collection…
        </Button>
      )}
      <FormError
        message={create.error?.message ?? toggle.error?.message ?? null}
      />
    </Sheet>
  );
}
