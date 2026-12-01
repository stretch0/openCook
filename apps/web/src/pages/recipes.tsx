import { useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CollectionShelves } from '../components/collection-shelves';
import { RecipeCard } from '../components/recipe-card';
import { useMe } from '../lib/queries';
import { useFacetCounts, useRecipes } from '../lib/recipes';
import {
  FilterPanel,
  type Filters,
  SelectedFilters,
  filterCount,
  filtersFromParams,
  filtersToParams,
} from '../components/recipe-filters';
import type { RecipeListQuery } from '@opencook/schemas';
import { useAddPlanEntry, usePlan, useRemovePlanEntry } from '../lib/planner';
import { today, weekStart } from '@opencook/domain';
import {
  Button,
  buttonClass,
  cardClass,
  cx,
  Icon,
  Input,
  Label,
} from '@opencook/ui';

/** The signed-in cook's own recipes: search, and filter by meal, main ingredient, diet and time. */
export function RecipesPage() {
  const { data: me } = useMe();
  const [params, setParams] = useSearchParams();
  const filters = filtersFromParams(params);
  const active = filterCount(filters);
  const filtered = active > 0;
  // Picking this week's meals; in the address so Back leaves it.
  const picking = params.get('plan') === '1';
  const setPicking = (on: boolean) => {
    const next = new URLSearchParams(params);
    if (on) next.set('plan', '1');
    else next.delete('plan');
    setParams(next, { replace: !on });
  };
  const week = useThisWeekPicks();
  const [q, setQ] = useState(params.get('q') ?? '');
  const recipes = useRecipes({
    q: q.trim() || undefined,
    scope: 'mine',
    ...(filters as RecipeListQuery),
  });
  const counts = useFacetCounts();
  const [filtering, setFiltering] = useState(false);
  const resultsRef = useRef<HTMLParagraphElement>(null);

  const setFilters = (next: Filters) =>
    setParams(filtersToParams(params, next), { replace: true });

  if (!me) return null;
  const list = recipes.data ?? [];

  return (
    <>
      {picking ? (
        <div
          className="sticky top-16 z-20 flex items-center gap-3 rounded-2xl bg-accent px-4 py-3 text-on-accent shadow-sm"
          role="status"
        >
          <span className="flex-1">
            <strong className="block">Pick this week's meals</strong>
            <span className="text-sm">
              {week.count} {week.count === 1 ? 'meal' : 'meals'} picked · decide
              which on the night
            </span>
          </span>
          <button
            type="button"
            className="rounded-xl bg-surface px-4 py-2 font-medium text-accent-text"
            onClick={() => setPicking(false)}
          >
            Done
          </button>
        </div>
      ) : (
        <ThisWeekBar count={week.count} />
      )}
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Recipes</h1>
        {!picking && (
          <Link
            to="/recipes/new"
            className={buttonClass({ variant: 'primary', size: 'sm' })}
          >
            Add recipe
          </Link>
        )}
      </div>
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          // Results update as you type; this puts the keyboard away.
          (document.activeElement as HTMLElement | null)?.blur();
        }}
      >
        <Label htmlFor="recipe-search">Search your recipes</Label>
        <div className="flex gap-2">
          <Input
            id="recipe-search"
            className="flex-1"
            type="search"
            enterKeyHint="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <Button type="submit" variant="secondary" aria-label="Search">
            <Icon name="discover" className="h-5 w-5" />
          </Button>
        </div>
        <p className="mt-1 text-sm text-muted">
          By name, tag or ingredient, like “chicken”
        </p>
      </form>
      <div className="space-y-3">
        <Button
          variant="secondary"
          size="sm"
          aria-expanded={filtering}
          aria-controls="recipe-filters"
          onClick={() => setFiltering(!filtering)}
        >
          {filtering ? 'Hide filters' : 'Filter'}
          {active > 0 && ` (${active} selected)`}
          <span
            aria-hidden
            className={cx('transition', filtering && 'rotate-180')}
          >
            ▾
          </span>
        </Button>
        {filtering && (
          <FilterPanel
            id="recipe-filters"
            value={filters}
            counts={counts.data}
            results={recipes.isPending ? undefined : list.length}
            onChange={setFilters}
            onDone={() => {
              setFiltering(false);
              resultsRef.current?.focus();
            }}
          />
        )}
        <SelectedFilters value={filters} onChange={setFilters} />
      </div>
      {!picking && !q && !filtered && <CollectionShelves />}
      <p
        ref={resultsRef}
        tabIndex={-1}
        role="status"
        className="font-semibold outline-none"
      >
        {recipes.isPending
          ? 'Loading…'
          : list.length || q || filtered
            ? `${list.length} ${list.length === 1 ? 'recipe' : 'recipes'}`
            : ''}
      </p>
      {recipes.isPending ? null : list.length ? (
        <div className="space-y-2">
          {list.map((r) => (
            <RecipeCard
              key={r.id}
              recipe={r}
              picking={
                picking
                  ? {
                      picked: week.isPicked(r.id),
                      onToggle: () => week.toggle(r.id),
                      disabled: week.busy,
                    }
                  : undefined
              }
            />
          ))}
        </div>
      ) : q || filtered ? (
        <p className="text-muted">
          No recipes match. Try fewer words or{' '}
          {filtered ? (
            <Button variant="link" onClick={() => setFilters({})}>
              clear the filters
            </Button>
          ) : (
            'another word'
          )}
          .
        </p>
      ) : (
        <EmptyState />
      )}
    </>
  );
}

function EmptyState() {
  return (
    <div className={cx(cardClass(), 'space-y-3 text-center')}>
      <div className="text-5xl" aria-hidden>
        🧑‍🍳
      </div>
      <h2 className="font-semibold">Your recipe book is empty</h2>
      <p className="text-sm text-muted">
        Paste a link to a recipe you love, write one down, or ask your AI
        assistant to save recipes here (Settings → AI assistants).
      </p>
      <Link to="/recipes/new" className={buttonClass({ variant: 'primary' })}>
        Add your first recipe
      </Link>
    </div>
  );
}

/** This week's planned meals, and picking recipes for it. */
function useThisWeekPicks() {
  const { data: me } = useMe();
  const week = weekStart(today(me?.timezone));
  const plan = usePlan(week);
  const add = useAddPlanEntry();
  const remove = useRemovePlanEntry();
  const toCook = (plan.data?.entries ?? []).filter((e) => !e.cookedAt);
  const entryFor = (recipeId: string) =>
    toCook.find((e) => e.recipeId === recipeId);
  return {
    count: toCook.length,
    busy: add.isPending || remove.isPending || plan.isPending,
    isPicked: (recipeId: string) => !!entryFor(recipeId),
    toggle: (recipeId: string) => {
      const entry = entryFor(recipeId);
      if (entry) remove.mutate(entry.id);
      else add.mutate({ week, recipeId });
    },
  };
}

/** How many meals are planned this week, with the way to shop for them. */
function ThisWeekBar({ count }: { count: number }) {
  if (!count) return null;
  return (
    <Link
      to="/plan"
      className="flex items-center justify-between gap-2 rounded-2xl border border-accent/40 bg-accent-soft px-4 py-3 text-accent-text"
    >
      <span>
        <strong>{count}</strong> {count === 1 ? 'meal' : 'meals'} this week
      </span>
      <span className="text-sm font-medium">See the week & shop ›</span>
    </Link>
  );
}
