import { Link } from 'react-router-dom';
import type { CollectionSummary } from '@opencook/schemas';
import { useCollections } from '../lib/collections';
import { RecipeThumb } from './recipe-card';

/** A collection's picture: its first recipe with a photo, else a drawing. */
export function CollectionCover({
  collection,
  className = '',
}: {
  collection: Pick<CollectionSummary, 'name' | 'cover'>;
  className?: string;
}) {
  const { cover } = collection;
  return (
    <RecipeThumb
      url={cover?.imageUrl ?? null}
      title={cover?.title ?? collection.name}
      tags={cover?.tags}
      className={className}
    />
  );
}

/** The viewer's collections as a row of covers; nothing until they have one. */
export function CollectionShelves() {
  const { data } = useCollections();
  if (!data?.length) return null;
  return (
    <section aria-label="Collections">
      <h2 className="mb-2 text-sm font-semibold text-stone-500">Collections</h2>
      <ul className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-1">
        {data.map((c) => (
          <li key={c.id} className="w-28 shrink-0">
            <Link to={`/collections/${c.id}`} className="block">
              <CollectionCover
                collection={c}
                className="aspect-square w-full rounded-xl"
              />
              <span className="mt-1 block truncate text-sm font-medium">
                {c.name}
              </span>
              <span className="block text-xs text-stone-500">
                {c.recipeCount} {c.recipeCount === 1 ? 'recipe' : 'recipes'}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
