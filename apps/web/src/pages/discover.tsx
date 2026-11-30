import { useState } from 'react';
import { FollowElsewhere } from '../components/follow-elsewhere';
import { useSearchParams } from 'react-router-dom';
import { RecipeCard } from '../components/recipe-card';
import { useMe } from '../lib/queries';
import { useRecipes } from '../lib/recipes';
import { useFeed } from '../lib/social';

type Tab = 'everyone' | 'following';

/** Public recipes from everyone on this instance, or from cooks you follow. */
export function DiscoverPage() {
  const [params, setParams] = useSearchParams();
  const tab: Tab = params.get('tab') === 'following' ? 'following' : 'everyone';
  const choose = (t: Tab) =>
    setParams(t === 'everyone' ? {} : { tab: t }, { replace: true });
  return (
    <>
      <h1 className="text-2xl font-semibold">Discover</h1>
      <div
        role="tablist"
        aria-label="Whose recipes"
        className="flex gap-1 rounded-xl bg-stone-100 p-1 dark:bg-stone-800"
      >
        {(['everyone', 'following'] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => choose(t)}
            className={`flex-1 rounded-lg py-1.5 text-sm font-medium ${
              tab === t
                ? 'bg-white text-stone-900 shadow-sm dark:bg-stone-900 dark:text-stone-100'
                : 'text-stone-500'
            }`}
          >
            {t === 'everyone' ? 'Everyone' : 'Following'}
          </button>
        ))}
      </div>
      {tab === 'everyone' ? <Everyone /> : <Following />}
    </>
  );
}

function Everyone() {
  const { data: me } = useMe();
  const [q, setQ] = useState('');
  const recipes = useRecipes({ q: q.trim() || undefined, scope: 'all' });
  const others = (recipes.data ?? []).filter((r) => r.owner.id !== me?.id);
  return (
    <>
      <p className="text-sm text-stone-500">
        Recipes other cooks here have made public. Copy one to make it your own.
      </p>
      <input
        className="input"
        type="search"
        placeholder="Search public recipes"
        aria-label="Search public recipes"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      {recipes.isPending ? (
        <p className="text-stone-500">Loading…</p>
      ) : others.length ? (
        <div className="space-y-2">
          {others.map((r) => (
            <RecipeCard key={r.id} recipe={r} showOwner />
          ))}
        </div>
      ) : (
        <p className="text-stone-500">
          Nothing public yet. When someone shares a recipe, it shows up here.
        </p>
      )}
    </>
  );
}

function Following() {
  const feed = useFeed();
  const recipes = feed.data?.pages.flatMap((p) => p.recipes) ?? [];
  return (
    <>
      <p className="text-sm text-stone-500">
        New public recipes from cooks you follow, here and on other servers,
        newest first.
      </p>
      <FollowElsewhere />
      {feed.isPending ? (
        <p className="text-stone-500">Loading…</p>
      ) : feed.isError ? (
        <p className="text-stone-500">Couldn't load your feed. Try again.</p>
      ) : recipes.length ? (
        <div className="space-y-2">
          {recipes.map((r) => (
            <RecipeCard key={r.id} recipe={r} showOwner />
          ))}
          {feed.hasNextPage && (
            <button
              type="button"
              className="btn-secondary w-full"
              disabled={feed.isFetchingNextPage}
              onClick={() => void feed.fetchNextPage()}
            >
              {feed.isFetchingNextPage ? 'Loading…' : 'Show more'}
            </button>
          )}
        </div>
      ) : (
        <p className="text-stone-500">
          Nothing here yet. Tap a cook's name on a recipe to see their profile
          and follow them.
        </p>
      )}
    </>
  );
}
