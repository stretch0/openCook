import { type FormEvent, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { addDays, today, weekStart } from '@opencook/domain';
import type { PlanEntry } from '@opencook/schemas';
import { FormError } from '../components/auth-card';
import { RecipeThumb } from '../components/recipe-card';
import { Sheet } from '../components/sheet';
import { ShopSheet } from '../components/shop-sheet';
import { formatDay } from '../lib/format';
import {
  useAddPlanEntry,
  usePlan,
  useRemovePlanEntry,
  useUpdatePlanEntry,
} from '../lib/planner';
import { useMe } from '../lib/queries';
import { useRecipes } from '../lib/recipes';

/** "This week", "Next week", "Last week" or "Week of 7 Dec". */
export function weekLabel(week: string, current: string) {
  if (week === current) return 'This week';
  if (week === addDays(current, 7)) return 'Next week';
  if (week === addDays(current, -7)) return 'Last week';
  return `Week of ${formatDay(week)}`;
}

/**
 * The meals the household means to cook this week. No days to fill in:
 * decide on the night. Earlier weeks show what was planned and cooked.
 */
export function PlanPage() {
  const { data: me } = useMe();
  const now = today(me?.timezone);
  const current = weekStart(now);
  const [params, setParams] = useSearchParams();
  const week = weekStart(params.get('week') ?? now);
  const past = week < current;
  const plan = usePlan(week);
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<PlanEntry | null>(null);
  const [shopping, setShopping] = useState(false);
  const go = (weeks: number) => {
    const next = addDays(week, weeks * 7);
    setParams(next === current ? {} : { week: next }, { replace: true });
  };

  const meals = plan.data?.entries ?? [];
  const toCook = meals.filter((e) => !e.cookedAt);
  const toShop = toCook.filter((e) => e.recipeId).length;

  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          className="btn-secondary btn-sm"
          aria-label="Previous week"
          onClick={() => go(-1)}
        >
          ‹
        </button>
        <div className="text-center">
          <h1 className="text-2xl font-semibold">{weekLabel(week, current)}</h1>
          <p className="text-xs text-stone-500">
            {formatDay(week)} – {formatDay(addDays(week, 6))}
          </p>
        </div>
        <button
          type="button"
          className="btn-secondary btn-sm"
          aria-label="Next week"
          onClick={() => go(1)}
        >
          ›
        </button>
      </div>

      {!past && (
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            className="btn-secondary"
            onClick={() => setAdding(true)}
          >
            + Add meals
          </button>
          <button
            type="button"
            className="btn-primary"
            disabled={!toShop}
            onClick={() => setShopping(true)}
          >
            Shop for {toShop || ''} {toShop === 1 ? 'meal' : 'meals'}
          </button>
        </div>
      )}

      {plan.isPending ? (
        <p className="text-stone-500">Loading…</p>
      ) : meals.length === 0 ? (
        <div className="card space-y-2 text-center text-stone-500">
          {past ? (
            <p>Nothing was planned that week.</p>
          ) : (
            <>
              <p>
                What are you cooking{' '}
                {week === current ? 'this week' : 'that week'}?
              </p>
              <p className="text-sm">
                Add meals here, or tap <strong>+ This week</strong> on any
                recipe. You choose which to cook on the night.
              </p>
            </>
          )}
        </div>
      ) : (
        <ul className="space-y-2" aria-label="Meals">
          {meals.map((m) => (
            <li key={m.id}>
              <button
                type="button"
                className="card flex w-full items-center gap-3 p-2 text-left"
                onClick={() => setOpen(m)}
              >
                <RecipeThumb
                  url={m.imageUrl}
                  title={m.title}
                  className="h-14 w-14 shrink-0 rounded-xl text-2xl"
                />
                <span className="min-w-0 flex-1">
                  <span
                    className={`block truncate font-medium ${m.cookedAt ? 'text-stone-400 line-through' : ''}`}
                  >
                    {m.title}
                  </span>
                  <span className="block text-xs text-stone-500">
                    {[
                      m.day ? formatDay(m.day) : null,
                      (m.servings ?? m.recipeServings)
                        ? `for ${m.servings ?? m.recipeServings}`
                        : null,
                      m.cookedAt ? 'Cooked' : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {adding && (
        <AddMealsSheet
          week={week}
          planned={meals}
          onClose={() => setAdding(false)}
        />
      )}
      {open && (
        <MealSheet entry={open} readOnly={past} onClose={() => setOpen(null)} />
      )}
      {shopping && (
        <ShopSheet
          from={week}
          to={addDays(week, 6)}
          onClose={() => setShopping(false)}
        />
      )}
    </>
  );
}

/** Pick several recipes for the week at once, or add a note. */
function AddMealsSheet({
  week,
  planned,
  onClose,
}: {
  week: string;
  planned: PlanEntry[];
  onClose: () => void;
}) {
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const recipes = useRecipes({
    q: q.trim() || undefined,
    scope: 'mine',
    limit: 50,
  });
  const add = useAddPlanEntry();
  const already = new Set(
    planned.filter((p) => !p.cookedAt).map((p) => p.recipeId),
  );
  const [busy, setBusy] = useState(false);

  const addPicked = async () => {
    setBusy(true);
    try {
      for (const recipeId of picked) await add.mutateAsync({ week, recipeId });
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const addNote = (e: FormEvent) => {
    e.preventDefault();
    if (q.trim()) add.mutate({ week, title: q.trim() }, { onSuccess: onClose });
  };

  return (
    <Sheet label="Add meals" onClose={onClose}>
      <h2 className="text-lg font-semibold">Add meals</h2>
      <form onSubmit={addNote}>
        <input
          className="input"
          aria-label="Find a recipe"
          placeholder="Find a recipe"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </form>
      <ul className="divide-y divide-stone-100 dark:divide-stone-800">
        {(recipes.data ?? []).map((r) => (
          <li key={r.id}>
            <label className="flex cursor-pointer items-center gap-3 py-2">
              <input
                type="checkbox"
                className="h-5 w-5 accent-brand-600"
                checked={picked.has(r.id)}
                onChange={() =>
                  setPicked((p) => {
                    const next = new Set(p);
                    if (next.has(r.id)) next.delete(r.id);
                    else next.add(r.id);
                    return next;
                  })
                }
              />
              <RecipeThumb
                url={r.imageUrl}
                title={r.title}
                tags={r.tags}
                className="h-10 w-10 shrink-0 rounded-lg text-lg"
              />
              <span className="min-w-0 flex-1 truncate">{r.title}</span>
              {already.has(r.id) && (
                <span className="text-xs text-stone-500">planned</span>
              )}
            </label>
          </li>
        ))}
      </ul>
      {q.trim() && !recipes.data?.length && (
        <button
          type="button"
          className="btn-secondary w-full"
          onClick={addNote}
        >
          Add “{q.trim()}” as a note
        </button>
      )}
      <FormError message={add.error?.message ?? null} />
      <button
        type="button"
        className="btn-primary w-full"
        disabled={!picked.size || busy}
        onClick={addPicked}
      >
        Add {picked.size || ''} {picked.size === 1 ? 'meal' : 'meals'}
      </button>
    </Sheet>
  );
}

function MealSheet({
  entry,
  readOnly,
  onClose,
}: {
  entry: PlanEntry;
  readOnly: boolean;
  onClose: () => void;
}) {
  const update = useUpdatePlanEntry();
  const remove = useRemovePlanEntry();
  const [servings, setServings] = useState(
    entry.servings ?? entry.recipeServings ?? 2,
  );
  const [day, setDay] = useState(entry.day ?? '');
  const days = Array.from({ length: 7 }, (_, i) => addDays(entry.week, i));

  const save = (patch: Parameters<typeof update.mutate>[0]['patch']) =>
    update.mutate({ id: entry.id, patch }, { onSuccess: onClose });

  return (
    <Sheet label={entry.title} onClose={onClose}>
      <h2 className="text-lg font-semibold">{entry.title}</h2>
      {entry.recipeId && (
        <div className="flex gap-2">
          <Link
            className="btn-secondary flex-1"
            to={`/recipes/${entry.recipeId}`}
          >
            Open recipe
          </Link>
          {!readOnly && !entry.cookedAt && (
            <Link
              className="btn-primary flex-1"
              to={`/recipes/${entry.recipeId}/cook`}
            >
              Start cooking
            </Link>
          )}
        </div>
      )}
      {!readOnly && (
        <>
          <div className="grid grid-cols-2 gap-2">
            {entry.recipeId && (
              <div>
                <label className="label" htmlFor="meal-servings">
                  People
                </label>
                <input
                  className="input"
                  id="meal-servings"
                  type="number"
                  min={1}
                  max={500}
                  value={servings}
                  onChange={(e) =>
                    setServings(Math.max(1, Number(e.target.value) || 1))
                  }
                />
              </div>
            )}
            <div>
              <label className="label" htmlFor="meal-day">
                Day
              </label>
              <select
                className="input"
                id="meal-day"
                value={day}
                onChange={(e) => setDay(e.target.value)}
              >
                <option value="">Any day</option>
                {days.map((d) => (
                  <option key={d} value={d}>
                    {formatDay(d)}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <button
            type="button"
            className="btn-primary w-full"
            disabled={update.isPending}
            onClick={() =>
              save({
                day: day || null,
                ...(entry.recipeId ? { servings } : {}),
              })
            }
          >
            Save
          </button>
        </>
      )}
      <button
        type="button"
        className="btn-secondary w-full"
        onClick={() => save({ cooked: !entry.cookedAt })}
      >
        {entry.cookedAt ? 'Not cooked yet' : 'Mark as cooked'}
      </button>
      {!readOnly && (
        <button
          type="button"
          className="btn-link btn-sm btn-danger w-full justify-center"
          onClick={() => remove.mutate(entry.id, { onSuccess: onClose })}
        >
          Remove from plan
        </button>
      )}
      <FormError
        message={update.error?.message ?? remove.error?.message ?? null}
      />
    </Sheet>
  );
}
