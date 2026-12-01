import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CollectionShelves } from '../components/collection-shelves';
import { RecipeCard } from '../components/recipe-card';
import { useMe } from '../lib/queries';
import { useFacetCounts, useRecipes } from '../lib/recipes';
import {
  ActiveFilters,
  FILTER_GROUPS,
  FilterSheet,
  type Filters,
} from '../components/recipe-filters';
import type { RecipeListQuery } from '@opencook/schemas';
import { useAddPlanEntry, usePlan, useRemovePlanEntry } from '../lib/planner';
import { today, weekStart } from '@opencook/domain';

/** The signed-in cook's own recipes: search, and filter by meal, main ingredient, diet and time. */
export function RecipesPage() {
  const { data: me } = useMe();
  const [params, setParams] = useSearchParams();
  const filters: Filters = {};
  for (const { group } of FILTER_GROUPS) {
    const v = params.get(group);
    if (v) filters[group] = v;
  }
  const filtered = Object.keys(filters).length > 0;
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

  const setFilters = (next: Filters) => {
    const p = new URLSearchParams(params);
    for (const { group } of FILTER_GROUPS) {
      if (next[group]) p.set(group, next[group] as string);
      else p.delete(group);
    }
    setParams(p, { replace: true });
  };

  if (!me) return null;
  const list = recipes.data ?? [];

  return (
    <>
      {picking ? (
        <div
          className="sticky top-16 z-20 flex items-center gap-3 rounded-2xl bg-brand-600 px-4 py-3 text-white shadow-sm"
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
            className="rounded-xl bg-white px-4 py-2 font-medium text-brand-700"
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
          <div className="flex gap-2">
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => setPicking(true)}
            >
              Plan the week
            </button>
            <Link to="/recipes/new" className="btn-primary btn-sm">
              Add recipe
            </Link>
          </div>
        )}
      </div>
      <div className="flex gap-2">
        <input
          className="input flex-1"
          type="search"
          placeholder="Search recipes or ingredients"
          aria-label="Search recipes"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <button
          type="button"
          className="btn-secondary shrink-0"
          onClick={() => setFiltering(true)}
        >
          Filter
          {filtered ? ` · ${Object.keys(filters).length}` : ''}
        </button>
      </div>
      <ActiveFilters value={filters} onChange={setFilters} />
      {filtering && (
        <FilterSheet
          value={filters}
          counts={counts.data}
          onChange={setFilters}
          onClose={() => setFiltering(false)}
        />
      )}
      {!picking && !q && !filtered && <CollectionShelves />}
      {recipes.isPending ? (
        <p className="text-stone-500">Loading…</p>
      ) : list.length ? (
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
        <p className="text-stone-500">No recipes match.</p>
      ) : (
        <EmptyState />
      )}
    </>
  );
}

function EmptyState() {
  return (
    <div className="card space-y-3 text-center">
      <div className="text-5xl" aria-hidden>
        🧑‍🍳
      </div>
      <h2 className="font-semibold">Your recipe book is empty</h2>
      <p className="text-sm text-stone-500">
        Paste a link to a recipe you love, write one down, or ask your AI
        assistant to save recipes here (Settings → AI assistants).
      </p>
      <Link to="/recipes/new" className="btn-primary">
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
      className="flex items-center justify-between gap-2 rounded-2xl border border-brand-600/40 bg-brand-50 px-4 py-3 text-brand-700 dark:bg-brand-500/10 dark:text-brand-500"
    >
      <span>
        <strong>{count}</strong> {count === 1 ? 'meal' : 'meals'} this week
      </span>
      <span className="text-sm font-medium">See the week & shop ›</span>
    </Link>
  );
}
