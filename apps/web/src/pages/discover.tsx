import { type ReactNode, useDeferredValue, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { RecipeSummary } from '@opencook/schemas';
import { Button, cardClass, cx, Input } from '@opencook/ui';
import { FindCooks } from '../components/find-cooks';
import {
  FollowedCooksList,
  FollowersList,
  followedCooks,
  useFollowers,
} from '../components/followed-cooks';
import { RecipeCard } from '../components/recipe-card';
import { useMe } from '../lib/queries';
import { useRecipes } from '../lib/recipes';
import { useRemoteFollowing, useRemoteRecipeSearch } from '../lib/remote';
import { useFeed, useFollowing } from '../lib/social';

type Tab = 'recipes' | 'people';

/** How many cooks each People list shows before "See all". */
const PREVIEW = 5;
/** How many recipes "New on this server" shows before "Show more". */
const NEWEST = 10;

/**
 * Recipes: other cooks' recipes, searched or browsed. People: finding
 * cooks, who you follow and who follows you.
 */
export function DiscoverPage() {
  const [params, setParams] = useSearchParams();
  const tab: Tab = params.get('tab') === 'people' ? 'people' : 'recipes';
  const choose = (t: Tab) =>
    setParams(t === 'recipes' ? {} : { tab: t }, { replace: true });
  return (
    <>
      <h1 className="sr-only">Discover</h1>
      <div
        role="tablist"
        aria-label="Discover"
        className="flex gap-1 rounded-xl bg-surface-muted p-1"
      >
        {(['recipes', 'people'] as const).map((t) => (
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
            {t === 'recipes' ? 'Recipes' : 'People'}
          </button>
        ))}
      </div>
      {tab === 'recipes' ? <Recipes /> : <People />}
    </>
  );
}

function Recipes() {
  const [q, setQ] = useState('');
  const query = useDeferredValue(q.trim());
  return (
    <>
      <Input
        type="search"
        placeholder="Search recipes"
        aria-label="Search recipes"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      {query ? <RecipeResults q={query} /> : <Browse />}
    </>
  );
}

/** Public recipes from cooks here, and from cooks elsewhere followed here. */
function RecipeResults({ q }: { q: string }) {
  const { data: me } = useMe();
  const here = useRecipes({ q, scope: 'all' });
  const elsewhere = useRemoteRecipeSearch(q);
  const found = [
    ...(here.data ?? []).filter((r) => r.owner.id !== me?.id),
    ...(elsewhere.data ?? []),
  ];
  if (here.isPending || elsewhere.isPending) {
    return <p className="text-muted">Searching…</p>;
  }
  return found.length ? (
    <RecipeList recipes={found} label="Recipes found" />
  ) : (
    <p className="text-muted">
      No public recipes match “{q}”, here or from cooks on other servers that
      people here follow.
    </p>
  );
}

function Browse() {
  const feed = useFeed();
  const followed = feed.data?.pages.flatMap((p) => p.recipes) ?? [];
  const { data: me } = useMe();
  const everyone = useRecipes({ scope: 'all' });
  const others = (everyone.data ?? []).filter((r) => r.owner.id !== me?.id);
  const [newest, setNewest] = useState(NEWEST);
  const followingHere = useFollowing();
  const followingElsewhere = useRemoteFollowing();
  const followsAnyone =
    (followingHere.data?.length ?? 0) + (followingElsewhere.data?.length ?? 0) >
    0;
  return (
    <>
      <Section title="From cooks you follow">
        {feed.isPending ? (
          <p className="text-muted">Loading…</p>
        ) : feed.isError ? (
          <p className="text-muted">Couldn't load them. Try again.</p>
        ) : followed.length ? (
          <>
            <RecipeList recipes={followed} label="From cooks you follow" />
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
          </>
        ) : (
          <p className="text-muted">
            {followsAnyone
              ? 'No recipes yet from the cooks you follow. Their public recipes show up here when they share them.'
              : 'Follow cooks to see their new recipes here. '}
            {!followsAnyone && (
              <Link
                to="/discover?tab=people"
                className="text-accent-text underline"
              >
                Find people
              </Link>
            )}
          </p>
        )}
      </Section>
      <Section title="New on this server">
        {everyone.isPending ? (
          <p className="text-muted">Loading…</p>
        ) : others.length ? (
          <>
            <RecipeList
              recipes={others.slice(0, newest)}
              label="New on this server"
            />
            {others.length > newest && (
              <Button
                variant="secondary"
                className="w-full"
                onClick={() => setNewest((n) => n + NEWEST)}
              >
                Show more
              </Button>
            )}
          </>
        ) : (
          <p className="text-muted">
            Nothing public yet. When someone here shares a recipe, it shows up
            here.
          </p>
        )}
      </Section>
    </>
  );
}

function People() {
  const here = useFollowing();
  const elsewhere = useRemoteFollowing();
  const following = followedCooks(here.data ?? [], elsewhere.data ?? []);
  const followers = useFollowers();
  return (
    <>
      <FindCooks />
      <PeopleCard
        title="Following"
        count={following.length}
        seeAll="/following"
        seeAllLabel={`See all ${following.length} cooks you follow`}
        empty="You don't follow anyone yet. Find cooks above."
      >
        <FollowedCooksList cooks={following.slice(0, PREVIEW)} />
      </PeopleCard>
      <PeopleCard
        title="Followers"
        count={followers.data.length}
        seeAll="/followers"
        seeAllLabel={`See all ${followers.data.length} followers`}
        empty="Nobody follows you yet."
      >
        <FollowersList followers={followers.data.slice(0, PREVIEW)} />
      </PeopleCard>
    </>
  );
}

function PeopleCard({
  title,
  count,
  seeAll,
  seeAllLabel,
  empty,
  children,
}: {
  title: string;
  count: number;
  seeAll: string;
  seeAllLabel: string;
  empty: string;
  children: ReactNode;
}) {
  return (
    <section className={cx(cardClass('none'), 'p-0')}>
      <h2 className="px-4 pt-3 font-semibold">
        {title}
        {count > 0 && (
          <span className="font-normal text-muted"> · {count}</span>
        )}
      </h2>
      {count ? (
        <>
          {children}
          {count > PREVIEW && (
            <Link
              to={seeAll}
              aria-label={seeAllLabel}
              className="flex min-h-12 items-center border-t border-border px-4 font-medium text-accent-text"
            >
              See all {count}
            </Link>
          )}
        </>
      ) : (
        <p className="px-4 pt-1 pb-3 text-sm text-muted">{empty}</p>
      )}
    </section>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="pt-2 font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function RecipeList({
  recipes,
  label,
}: {
  recipes: RecipeSummary[];
  label: string;
}) {
  return (
    <div className="space-y-2" aria-label={label} role="list">
      {recipes.map((r) => (
        <div key={r.id} role="listitem">
          <RecipeCard recipe={r} showOwner />
        </div>
      ))}
    </div>
  );
}
