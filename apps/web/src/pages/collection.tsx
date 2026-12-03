import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { moveBy } from '@opencook/domain';
import type { Collection } from '@opencook/schemas';
import { FormError } from '../components/auth-card';
import { BackLink } from '../components/back-link';
import { RecipeCard, RecipeThumb } from '../components/recipe-card';
import {
  useCollection,
  useDeleteCollection,
  useRenameCollection,
  useReorderCollection,
  useToggleInCollection,
} from '../lib/collections';
import { useMe } from '../lib/queries';
import { Button, cardClass, cx, Input, Sheet, useConfirm } from '@opencook/ui';

/** One collection's recipes, in the order its owner chose. */
export function CollectionPage() {
  const [confirm, confirming] = useConfirm();
  const { id } = useParams();
  const navigate = useNavigate();
  const { data: me } = useMe();
  const { data: collection, isPending, error } = useCollection(id);
  const remove = useDeleteCollection();
  const [arranging, setArranging] = useState(false);
  const [renaming, setRenaming] = useState(false);

  if (isPending) return <p className="text-muted">Loading…</p>;
  if (error || !collection) {
    return (
      <>
        <BackLink to="/">Recipes</BackLink>
        <p>This collection doesn't exist.</p>
      </>
    );
  }

  const count = collection.recipes.length;
  return (
    <>
      <>
        <BackLink to="/">Recipes</BackLink>
        <header className="space-y-1">
          <h1 className="text-2xl font-semibold">{collection.name}</h1>
          <p className="text-sm text-muted">
            {count} {count === 1 ? 'recipe' : 'recipes'}
          </p>
        </header>
        <div className="flex flex-wrap gap-4 text-sm">
          {count > 1 && (
            <Button
              variant="link"

              aria-pressed={arranging}
              onClick={() => setArranging((a) => !a)}
            >
              {arranging ? 'Done' : 'Change order'}
            </Button>
          )}
          <Button
            variant="link"

            onClick={() => setRenaming(true)}
          >
            Rename
          </Button>
          <Button
            variant="link"
            danger

            onClick={async () => {
              if (
                await confirm({
                  title: `Delete the “${collection.name}” collection?`,
                  message: 'Its recipes stay in your recipe book.',
                  confirmLabel: 'Delete',
                  danger: true,
                })
              ) {
                remove.mutate(collection.id, {
                  onSuccess: () => navigate('/', { replace: true }),
                });
              }
            }}
          >
            Delete
          </Button>
        </div>
        {renaming && (
          <RenameSheet
            collection={collection}
            onClose={() => setRenaming(false)}
          />
        )}
        {!count ? (
          <p className={cx(cardClass(), 'text-sm text-muted')}>
            Nothing here yet. Open a recipe and choose Add to collection.
          </p>
        ) : arranging ? (
          <Arrange collection={collection} />
        ) : (
          <div className="space-y-2">
            {collection.recipes.map((r) => (
              <RecipeCard
                key={r.id}
                recipe={r}
                showOwner={r.owner.id !== me?.id}
              />
            ))}
          </div>
        )}
      </>
      {confirming}
    </>
  );
}

/** Up and down buttons for each recipe, and taking it out. */
function Arrange({ collection }: { collection: Collection }) {
  const reorder = useReorderCollection(collection.id);
  const toggle = useToggleInCollection();
  const ids = collection.recipes.map((r) => r.id);
  const move = (id: string, by: number) => reorder.mutate(moveBy(ids, id, by));

  return (
    <>
      <ol className="space-y-2">
        {collection.recipes.map((r, n) => (
          <li
            key={r.id}
            className={cx(cardClass('none'), 'flex items-center gap-3 p-2')}
          >
            <RecipeThumb
              url={r.imageUrl}
              title={r.title}
              tags={r.tags}
              className="h-12 w-12 shrink-0 rounded-lg"
            />
            <span className="min-w-0 flex-1 truncate font-medium">
              {r.title}
            </span>
            <Button
              variant="secondary"
              className="h-10 w-10 p-0"
              aria-label={`Move ${r.title} up`}
              disabled={n === 0}
              onClick={() => move(r.id, -1)}
            >
              ↑
            </Button>
            <Button
              variant="secondary"
              className="h-10 w-10 p-0"
              aria-label={`Move ${r.title} down`}
              disabled={n === ids.length - 1}
              onClick={() => move(r.id, 1)}
            >
              ↓
            </Button>
            <Button
              variant="link"
              size="sm"
              danger

              aria-label={`Take ${r.title} out`}
              disabled={toggle.isPending}
              onClick={() =>
                toggle.mutate({
                  id: collection.id,
                  recipeId: r.id,
                  add: false,
                })
              }
            >
              Remove
            </Button>
          </li>
        ))}
      </ol>
      <p className="text-center text-xs text-muted">
        Removing a recipe here keeps it in your recipe book.
      </p>
      <FormError
        message={reorder.error?.message ?? toggle.error?.message ?? null}
      />
    </>
  );
}

function RenameSheet({
  collection,
  onClose,
}: {
  collection: Collection;
  onClose: () => void;
}) {
  const rename = useRenameCollection(collection.id);
  const [name, setName] = useState(collection.name);
  return (
    <Sheet label="Rename collection" onClose={onClose}>
      <h2 className="text-lg font-semibold">Rename collection</h2>
      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          rename.mutate(name, { onSuccess: onClose });
        }}
      >
        <Input
          aria-label="Collection name"
          maxLength={60}
          required
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <FormError message={rename.error?.message ?? null} />
        <div className="flex gap-2">
          <Button
            type="submit"
            variant="primary"
            className="flex-1"
            disabled={!name.trim() || rename.isPending}
          >
            Save
          </Button>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </form>
    </Sheet>
  );
}
