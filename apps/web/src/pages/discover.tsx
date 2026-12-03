import { useState } from 'react';
import { FindCooks } from '../components/find-cooks';
import { FollowedCooksList, followedCooks } from '../components/followed-cooks';
import { Link, useSearchParams } from 'react-router-dom';
import { RecipeCard } from '../components/recipe-card';
import { useMe } from '../lib/queries';
import { useRecipes } from '../lib/recipes';
import { useFeed, useFollowing } from '../lib/social';
import { useRemoteFollowing } from '../lib/remote';
import { Button, cardClass, cx, Input } from '@opencook/ui';

/** How many followed cooks the Following tab shows before "See all". */
const PREVIEW = 5;

type Tab = 'everyone' | 'following';

/** Public recipes from everyone on this instance, or from cooks you follow. */
export function DiscoverPage() {
  const [params, setParams] = useSearchParams();
  const tab: Tab = params.get('tab') === 'following' ? 'following' : 'everyone';
  const choose = (t: Tab) =>
    setParams(t === 'everyone' ? {} : { tab: t }, { replace: true });
  return (
    <>
      <h1 className="sr-only">Discover</h1>
      <div
        role="tablist"
        aria-label="Whose recipes"
        className="flex gap-1 rounded-xl bg-surface-muted p-1"
      >
        {(['everyone', 'following'] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => choose(t)}
            className={`flex-1 rounded-lg py-1.5 text-sm font-medium ${
              tab === t ? 'bg-surface text-text shadow-sm' : 'text-muted'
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
      <p className="text-sm text-muted">
        Public recipes from other cooks here. Copy one to make it yours.
      </p>
      <Input
        type="search"
        placeholder="Search public recipes"
        aria-label="Search public recipes"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      {recipes.isPending ? (
        <p className="text-muted">Loading…</p>
      ) : others.length ? (
        <div className="space-y-2">
          {others.map((r) => (
            <RecipeCard key={r.id} recipe={r} showOwner />
          ))}
        </div>
      ) : (
        <p className="text-muted">
          Nothing public yet. When someone shares a recipe, it shows up here.
        </p>
      )}
    </>
  );
}

/**
 * The cooks you follow, each a tap from their profile and recipes, then
 * their newest public recipes. Finding more cooks is at the top.
 */
function Following() {
  const feed = useFeed();
  const recipes = feed.data?.pages.flatMap((p) => p.recipes) ?? [];
  const here = useFollowing().data ?? [];
  const elsewhere = useRemoteFollowing().data ?? [];
  const cooks = followedCooks(here, elsewhere);
  const followsAnyone = cooks.length > 0;
  return (
    <>
      <FindCooks />
      {followsAnyone && (
        <section className={cx(cardClass('none'), 'p-0')}>
          <h2 className="px-4 pt-3 font-semibold">Cooks you follow</h2>
          <FollowedCooksList cooks={cooks.slice(0, PREVIEW)} />
          {cooks.length > PREVIEW && (
            <Link
              to="/following"
              className="flex min-h-12 items-center border-t border-border px-4 font-medium text-accent-text"
            >
              See all {cooks.length}
            </Link>
          )}
        </section>
      )}
      <h2 className="pt-2 font-semibold">New from cooks you follow</h2>
      {feed.isPending ? (
        <p className="text-muted">Loading…</p>
      ) : feed.isError ? (
        <p className="text-muted">Couldn't load your feed. Try again.</p>
      ) : recipes.length ? (
        <div className="space-y-2">
          {recipes.map((r) => (
            <RecipeCard key={r.id} recipe={r} showOwner />
          ))}
          {feed.hasNextPage && (
            <Button
              variant="secondary"
              className="w-full"
              disabled={feed.isFetchingNextPage}
              onClick={() => void feed.fetchNextPage()}
            >
              {feed.isFetchingNextPage ? 'Loading…' : 'Show more'}
            </Button>
          )}
        </div>
      ) : (
        <p className="text-muted">
          {followsAnyone
            ? 'No recipes yet from the cooks you follow. Their public recipes show up here when they share them.'
            : "Nothing here yet. Find someone to follow above, or tap a cook's name on a recipe to see their profile."}
        </p>
      )}
    </>
  );
}
