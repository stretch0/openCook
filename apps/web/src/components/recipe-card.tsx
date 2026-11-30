import { Link } from 'react-router-dom';
import type { RecipeSummary } from '@opencook/schemas';
import { formatAgo, formatMinutes } from '../lib/format';
import { RecipeArt } from './recipe-art';

export type Picking = {
  picked: boolean;
  onToggle: () => void;
  disabled?: boolean;
};

export function RecipeCard({
  recipe,
  showOwner = false,
  picking,
}: {
  recipe: RecipeSummary;
  showOwner?: boolean;
  /** In picking mode the card ticks the recipe instead of opening it. */
  picking?: Picking;
}) {
  // The cook's name links to their profile (not while picking).
  const ownerLink = showOwner && !picking;
  // A recipe from a cook on another server opens its own page.
  const href = recipe.remote ? `/remote/${recipe.id}` : `/recipes/${recipe.id}`;
  const content = (
    <>
      <RecipeThumb
        url={recipe.imageUrl}
        title={recipe.title}
        tags={recipe.tags}
        className="h-20 w-20 shrink-0 rounded-xl"
      />
      <div className="min-w-0 flex-1 py-1 text-left">
        <h3 className="truncate font-semibold">
          {ownerLink ? (
            // Covers the whole card, so the cook's name can be a link too.
            <Link
              to={href}
              className="after:absolute after:inset-0 after:rounded-2xl"
            >
              {recipe.title}
            </Link>
          ) : (
            recipe.title
          )}
        </h3>
        <p className="mt-0.5 text-sm text-stone-500">
          {[
            recipe.totalMinutes ? formatMinutes(recipe.totalMinutes) : null,
            `serves ${recipe.servings}`,
            showOwner && !ownerLink ? `by ${recipe.owner.name}` : null,
            recipe.lastCookedAt
              ? `cooked ${formatAgo(recipe.lastCookedAt)}`
              : null,
          ]
            .filter(Boolean)
            .join(' · ')}
          {ownerLink && (
            <>
              {' · by '}
              {recipe.remote ? (
                <span className="relative z-10">
                  {recipe.owner.name}
                  {recipe.remote.handle && (
                    <span className="text-stone-400">
                      {' '}
                      {recipe.remote.handle}
                    </span>
                  )}
                </span>
              ) : (
                <Link
                  to={`/cooks/${recipe.owner.id}`}
                  className="relative z-10 text-brand-600 hover:underline"
                >
                  {recipe.owner.name}
                </Link>
              )}
            </>
          )}
        </p>
        {recipe.tags.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-1">
            {recipe.tags.slice(0, 4).map((t) => (
              <span
                key={t}
                className="rounded-full bg-stone-100 px-2 py-0.5 text-xs text-stone-600 dark:bg-stone-800 dark:text-stone-300"
              >
                {t}
              </span>
            ))}
          </div>
        )}
      </div>
    </>
  );

  if (picking) {
    return (
      <button
        type="button"
        aria-pressed={picking.picked}
        disabled={picking.disabled}
        onClick={picking.onToggle}
        className={`card flex w-full items-center gap-3 p-2 transition ${
          picking.picked ? 'border-brand-600 ring-2 ring-brand-600/40' : ''
        }`}
      >
        {content}
        <span
          aria-hidden
          className={`mr-2 grid h-8 w-8 shrink-0 place-items-center rounded-full border-2 text-lg ${
            picking.picked
              ? 'border-brand-600 bg-brand-600 text-white'
              : 'border-stone-300 dark:border-stone-600'
          }`}
        >
          {picking.picked ? '✓' : ''}
        </span>
      </button>
    );
  }

  if (ownerLink) {
    return (
      <div className="card relative flex gap-3 p-2 transition hover:border-brand-500">
        {content}
      </div>
    );
  }

  return (
    <Link
      to={href}
      className="card flex gap-3 p-2 transition hover:border-brand-500"
    >
      {content}
    </Link>
  );
}

export function RecipeThumb({
  url,
  title,
  tags,
  className = '',
}: {
  url: string | null;
  /** For the drawing shown when there's no photo. */
  title: string;
  tags?: readonly string[];
  className?: string;
}) {
  return url ? (
    <img
      src={url}
      alt=""
      loading="lazy"
      className={`object-cover ${className}`}
    />
  ) : (
    <RecipeArt title={title} tags={tags} className={className} />
  );
}
