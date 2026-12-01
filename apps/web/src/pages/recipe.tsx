import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  type MeasurePreference,
  addDays,
  displayAmount,
  scaleStep,
  servingsFactor,
  today,
  weekStart,
} from '@opencook/domain';
import type { Ingredient, Recipe } from '@opencook/schemas';
import { FormError } from '../components/auth-card';
import { BackLink } from '../components/back-link';
import { AddToCollectionSheet } from '../components/collection-sheet';
import { RecipeThumb } from '../components/recipe-card';
import { formatAgo, formatMinutes } from '../lib/format';
import { useAddPlanEntry } from '../lib/planner';
import { Sheet } from '../components/sheet';
import { StepTimers, TimerBar, useTimers } from '../components/cook-timers';
import { canKeepScreenOn, useWakeLock } from '../lib/wake-lock';
import { PhotoCredit, PhotoSearchSheet } from '../components/photo-search';
import { ShareSheet } from '../components/share-sheet';
import { useInstance, useMe } from '../lib/queries';
import { useRecipeToList } from '../lib/shopping';
import {
  useDeleteRecipe,
  useForkRecipe,
  useRecipe,
  useSaveNote,
  useSetRecipeImage,
} from '../lib/recipes';

function savedServings(id: string): number | null {
  try {
    const n = Number(sessionStorage.getItem(`servings:${id}`));
    return n > 0 ? n : null;
  } catch {
    return null;
  }
}

/** The servings chosen for a recipe, remembered for this browser session. */
export function useServings(recipe: Recipe | undefined) {
  const [chosen, setChosen] = useState<Record<string, number>>({});
  const id = recipe?.id ?? '';
  const servings =
    chosen[id] ?? (recipe ? (savedServings(recipe.id) ?? recipe.servings) : 1);
  const set = (n: number) => {
    const v = Math.min(Math.max(1, n), 500);
    setChosen((c) => ({ ...c, [id]: v }));
    try {
      sessionStorage.setItem(`servings:${id}`, String(v));
    } catch {
      /* private mode */
    }
  };
  return [servings, set] as const;
}

/** Ticked ingredients and steps, kept for this tab so a reload keeps them. */
function useCookProgress(recipeId: string | undefined) {
  const key = `opencook:cooking:${recipeId}`;
  type Progress = { ingredients: string[]; steps: number[] };
  const read = (): Progress => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(key) ?? 'null');
      if (
        saved &&
        Array.isArray(saved.ingredients) &&
        Array.isArray(saved.steps)
      )
        return saved;
    } catch {
      // Nothing saved, or storage is off.
    }
    return { ingredients: [], steps: [] };
  };
  const [state, setState] = useState<Progress>(read);
  const set = (update: Progress | ((p: Progress) => Progress)) =>
    setState((p) => {
      const next = typeof update === 'function' ? update(p) : update;
      try {
        sessionStorage.setItem(key, JSON.stringify(next));
      } catch {
        // Storage is off: ticks last until the page closes.
      }
      return next;
    });
  return [state, set] as const;
}

export function RecipePage() {
  const { id } = useParams();
  const { data: me } = useMe();
  const { data: recipe, isPending, error } = useRecipe(id);
  const { data: instance } = useInstance();
  const setImage = useSetRecipeImage(id ?? '');
  const [findingPhoto, setFindingPhoto] = useState(false);
  const [servings, setServings] = useServings(recipe);
  const [measure, setMeasure] = useState<MeasurePreference | undefined>(
    undefined,
  );
  // Cooking from this page: ticks are kept, timers run, and the screen stays
  // on when you ask.
  const [screenOn, setScreenOn] = useState(false);
  useWakeLock(screenOn);
  const timers = useTimers();
  const [progress, setProgress] = useCookProgress(id);
  const tickedIngredients = new Set(progress.ingredients);
  const doneSteps = new Set(progress.steps);
  const toggleIngredient = (ingredientId: string) =>
    setProgress((p) => ({
      ...p,
      ingredients: p.ingredients.includes(ingredientId)
        ? p.ingredients.filter((x) => x !== ingredientId)
        : [...p.ingredients, ingredientId],
    }));
  const toggleStep = (n: number) =>
    setProgress((p) => ({
      ...p,
      steps: p.steps.includes(n)
        ? p.steps.filter((x) => x !== n)
        : [...p.steps, n],
    }));

  if (isPending) return <p className="text-stone-500">Loading…</p>;
  if (error || !recipe) {
    return (
      <>
        <BackLink to="/">Recipes</BackLink>
        <p>This recipe doesn't exist, or isn't shared with you.</p>
      </>
    );
  }

  const factor = servingsFactor(recipe.servings, servings);
  const preference = measure ?? me?.units;

  return (
    <>
      <BackLink to="/">Recipes</BackLink>
      <TimerBar
        timers={timers.timers}
        now={timers.now}
        onDismiss={timers.dismiss}
      />
      <div className="relative">
        <RecipeThumb
          url={recipe.imageUrl}
          title={recipe.title}
          tags={recipe.tags}
          className="aspect-[4/3] w-full rounded-2xl"
        />
        {recipe.mine && !recipe.imageUrl && instance?.photoSearch && (
          <button
            type="button"
            className="btn-secondary absolute bottom-3 right-3 shadow-sm"
            onClick={() => setFindingPhoto(true)}
          >
            Find a photo
          </button>
        )}
      </div>
      <PhotoCredit credit={recipe.imageCredit} />
      {findingPhoto && (
        <PhotoSearchSheet
          initialQuery={recipe.title}
          onPicked={async (image) => {
            await setImage.mutateAsync(image.id);
          }}
          onClose={() => setFindingPhoto(false)}
        />
      )}
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold">{recipe.title}</h1>
        <p className="text-sm text-stone-500">
          {[
            recipe.prepMinutes
              ? `Prep ${formatMinutes(recipe.prepMinutes)}`
              : null,
            recipe.cookMinutes
              ? `Cook ${formatMinutes(recipe.cookMinutes)}`
              : null,
            recipe.cuisine,
            recipe.visibility === 'unlisted'
              ? 'shared by link'
              : recipe.visibility === 'public'
                ? 'public'
                : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
        {!recipe.mine && (
          <p className="text-sm text-stone-500">
            By{' '}
            <Link className="btn-link" to={`/cooks/${recipe.owner.id}`}>
              {recipe.owner.name}
            </Link>
          </p>
        )}
        {recipe.forkedFrom && (
          <p className="text-sm text-stone-500">
            Adapted from{' '}
            <Link className="btn-link" to={`/recipes/${recipe.forkedFrom.id}`}>
              {recipe.forkedFrom.title}
            </Link>{' '}
            by{' '}
            <Link
              className="btn-link"
              to={`/cooks/${recipe.forkedFrom.owner.id}`}
            >
              {recipe.forkedFrom.owner.name}
            </Link>
          </p>
        )}
        {recipe.sourceUrl && (
          <p className="text-sm">
            <a
              className="btn-link"
              href={recipe.sourceUrl}
              target="_blank"
              rel="noreferrer noopener"
            >
              {recipe.sourceName ?? new URL(recipe.sourceUrl).hostname}
            </a>
          </p>
        )}
        {recipe.description && (
          <p className="whitespace-pre-line pt-1 text-stone-700 dark:text-stone-300">
            {recipe.description}
          </p>
        )}
      </header>

      <Actions recipe={recipe} servings={servings} />
      {canKeepScreenOn() && (
        <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl bg-stone-100 px-4 py-2.5 text-sm dark:bg-stone-900">
          <span>
            <span className="font-medium">Keep screen on</span>
            <span className="block text-stone-500">
              So it doesn't go dark while you cook
            </span>
          </span>
          <input
            type="checkbox"
            role="switch"
            className="peer sr-only"
            checked={screenOn}
            onChange={(e) => setScreenOn(e.target.checked)}
          />
          <span
            aria-hidden
            className="relative h-6 w-11 shrink-0 rounded-full bg-stone-300 transition peer-checked:bg-brand-600 peer-focus-visible:ring-2 peer-focus-visible:ring-brand-500 after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow after:transition peer-checked:after:translate-x-5 dark:bg-stone-700"
          />
        </label>
      )}

      <section className="card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Ingredients</h2>
          <ServingsStepper value={servings} onChange={setServings} />
        </div>
        <div className="flex justify-end">
          <MeasureToggle value={preference ?? 'metric'} onChange={setMeasure} />
        </div>
        <IngredientList
          ingredients={recipe.ingredients}
          factor={factor}
          preference={preference}
          ticked={tickedIngredients}
          onToggle={toggleIngredient}
        />
      </section>

      {recipe.steps.length > 0 && (
        <section className="card space-y-3" aria-label="Method">
          <h2 className="text-lg font-semibold">
            Method{' '}
            {doneSteps.size > 0 && (
              <span className="text-sm font-normal text-stone-500">
                {doneSteps.size}/{recipe.steps.length} done
              </span>
            )}
          </h2>
          <ol className="space-y-3">
            {recipe.steps.map((s, n) => {
              const done = doneSteps.has(n);
              return (
                <li key={n}>
                  {s.section &&
                    (n === 0 || recipe.steps[n - 1].section !== s.section) && (
                      <h3 className="mb-2 font-semibold">{s.section}</h3>
                    )}
                  <label className="flex cursor-pointer gap-3">
                    <input
                      type="checkbox"
                      className="mt-1 h-5 w-5 shrink-0 accent-brand-600"
                      checked={done}
                      onChange={() => toggleStep(n)}
                      aria-label={`Step ${n + 1} done`}
                    />
                    <span
                      className={`whitespace-pre-line ${done ? 'text-stone-400' : ''}`}
                    >
                      <span className="mr-1 font-semibold text-brand-700 dark:text-brand-500">
                        {n + 1}.
                      </span>
                      <StepText
                        text={s.text}
                        factor={factor}
                        preference={preference}
                        ingredients={recipe.ingredients}
                      />
                    </span>
                  </label>
                  {!done && (
                    <div className="mt-2 pl-8">
                      <StepTimers
                        text={s.text}
                        timerSeconds={s.timerSeconds}
                        onStart={(seconds) =>
                          timers.start(`Step ${n + 1}`, seconds)
                        }
                      />
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        </section>
      )}

      {(doneSteps.size > 0 || tickedIngredients.size > 0) && (
        <p className="text-center">
          <button
            type="button"
            className="btn-link btn-sm"
            onClick={() => setProgress({ ingredients: [], steps: [] })}
          >
            Clear ticks
          </button>
        </p>
      )}

      <Notes recipe={recipe} />
    </>
  );
}

export function StepText({
  text,
  factor,
  preference,
  ingredients,
}: {
  text: string;
  factor: number;
  preference?: MeasurePreference;
  ingredients: Ingredient[];
}) {
  return (
    <>
      {scaleStep(text, factor, { preference, ingredients }).map((seg, i) =>
        seg.amount ? (
          <strong
            key={i}
            className="font-semibold text-brand-700 dark:text-brand-500"
          >
            {seg.text}
          </strong>
        ) : (
          <span key={i}>{seg.text}</span>
        ),
      )}
    </>
  );
}

export function IngredientList({
  ingredients,
  factor,
  preference,
  ticked: tickedProp,
  onToggle,
}: {
  ingredients: Ingredient[];
  factor: number;
  preference?: MeasurePreference;
  /** Which are ticked, when the caller keeps track (cooking mode). */
  ticked?: Set<string>;
  onToggle?: (id: string) => void;
}) {
  const [own, setOwn] = useState<Set<string>>(new Set());
  const ticked = tickedProp ?? own;
  const toggle =
    onToggle ??
    ((id: string) =>
      setOwn((t) => {
        const next = new Set(t);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      }));
  if (!ingredients.length)
    return <p className="text-stone-500">No ingredients yet.</p>;
  return (
    <ul className="space-y-1">
      {ingredients.map((i, n) => {
        const amount = displayAmount(i, factor, preference);
        const heading =
          i.section && (n === 0 || ingredients[n - 1].section !== i.section);
        return (
          <li key={i.id}>
            {heading && (
              <h3 className="mb-1 mt-3 text-sm font-semibold uppercase text-stone-500">
                {i.section}
              </h3>
            )}
            <label className="flex cursor-pointer items-start gap-3 py-1">
              <input
                type="checkbox"
                className="mt-1 h-4 w-4 accent-brand-600"
                checked={ticked.has(i.id)}
                onChange={() => toggle(i.id)}
              />
              <span
                className={
                  ticked.has(i.id) ? 'text-stone-400 line-through' : ''
                }
              >
                {amount && <strong className="font-semibold">{amount} </strong>}
                {i.name}
                {i.preparation && (
                  <span className="text-stone-500">, {i.preparation}</span>
                )}
                {i.note && <span className="text-stone-500"> ({i.note})</span>}
                {i.scaling === 'to_taste' && !amount && (
                  <span className="text-stone-500">, to taste</span>
                )}
                {i.optional && (
                  <span className="text-stone-500"> (optional)</span>
                )}
              </span>
            </label>
          </li>
        );
      })}
    </ul>
  );
}

export function ServingsStepper({
  value,
  onChange,
}: {
  value: number;
  onChange: (n: number) => void;
}) {
  return (
    <div className="flex items-center gap-1 rounded-xl border border-stone-300 dark:border-stone-700">
      <button
        type="button"
        className="h-9 w-9 text-lg"
        aria-label="Fewer servings"
        onClick={() => onChange(value - 1)}
        disabled={value <= 1}
      >
        −
      </button>
      <span className="min-w-[5.5rem] text-center text-sm" aria-live="polite">
        Serves <strong>{value}</strong>
      </span>
      <button
        type="button"
        className="h-9 w-9 text-lg"
        aria-label="More servings"
        onClick={() => onChange(value + 1)}
      >
        +
      </button>
    </div>
  );
}

export function MeasureToggle({
  value,
  onChange,
}: {
  value: MeasurePreference;
  onChange: (v: MeasurePreference) => void;
}) {
  return (
    <div
      className="flex rounded-lg bg-stone-100 p-0.5 text-xs dark:bg-stone-800"
      role="group"
      aria-label="Measures"
    >
      {(
        [
          ['metric', 'Metric'],
          ['imperial', 'US'],
        ] as const
      ).map(([v, label]) => (
        <button
          key={v}
          type="button"
          aria-pressed={value === v}
          onClick={() => onChange(v)}
          className={`rounded-md px-2.5 py-1 ${value === v ? 'bg-white font-medium shadow-sm dark:bg-stone-700' : 'text-stone-500'}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function Actions({ recipe, servings }: { recipe: Recipe; servings: number }) {
  const navigate = useNavigate();
  const fork = useForkRecipe();
  const remove = useDeleteRecipe();
  const [shopping, setShopping] = useState(false);
  const [planning, setPlanning] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [collecting, setCollecting] = useState(false);
  const [menu, setMenu] = useState(false);

  return (
    <div className="space-y-2">
      {planning && (
        <PlanSheet
          recipe={recipe}
          servings={servings}
          onClose={() => setPlanning(false)}
        />
      )}
      {shopping && (
        <AddToListSheet
          recipe={recipe}
          servings={servings}
          onClose={() => setShopping(false)}
        />
      )}
      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          className="btn-secondary btn-sm"
          disabled={!recipe.ingredients.length}
          onClick={() => setShopping(true)}
        >
          Add to list
        </button>
        <button
          type="button"
          className="btn-secondary btn-sm"
          onClick={() => setPlanning(true)}
        >
          Add to plan
        </button>
        <button
          type="button"
          className="btn-secondary btn-sm"
          onClick={() => setMenu(true)}
          aria-haspopup="dialog"
          aria-label="More actions"
        >
          More
        </button>
      </div>
      {recipe.timesCooked > 0 && (
        <p className="text-center text-xs text-stone-500">
          Cooked {recipe.timesCooked} time
          {recipe.timesCooked === 1 ? '' : 's'}, last{' '}
          {formatAgo(recipe.lastCookedAt as string)}
        </p>
      )}
      {menu && (
        <Sheet label="More actions" onClose={() => setMenu(false)}>
          <div className="flex flex-col">
            {[
              { label: 'Add to collection', run: () => setCollecting(true) },
              ...(recipe.mine || recipe.visibility !== 'private'
                ? [{ label: 'Share', run: () => setSharing(true) }]
                : []),
              ...(recipe.mine
                ? [
                    {
                      label: 'Edit',
                      run: () => navigate(`/recipes/${recipe.id}/edit`),
                    },
                    {
                      label: 'Delete',
                      danger: true,
                      run: () => {
                        if (
                          window.confirm(
                            `Delete “${recipe.title}”? This can't be undone.`,
                          )
                        ) {
                          remove.mutate(recipe.id, {
                            onSuccess: () => navigate('/', { replace: true }),
                          });
                        }
                      },
                    },
                  ]
                : [
                    {
                      label: 'Copy to my recipes',
                      disabled: fork.isPending,
                      run: () =>
                        fork.mutate(recipe.id, {
                          onSuccess: (r) => navigate(`/recipes/${r.id}`),
                        }),
                    },
                  ]),
            ].map(
              (item: {
                label: string;
                run: () => void;
                danger?: boolean;
                disabled?: boolean;
              }) => (
                <button
                  key={item.label}
                  type="button"
                  disabled={item.disabled}
                  className={`btn-tertiary justify-start ${item.danger ? 'btn-danger' : ''}`}
                  onClick={() => {
                    setMenu(false);
                    item.run();
                  }}
                >
                  {item.label}
                </button>
              ),
            )}
          </div>
        </Sheet>
      )}
      {sharing && (
        <ShareSheet recipe={recipe} onClose={() => setSharing(false)} />
      )}
      {collecting && (
        <AddToCollectionSheet
          recipe={recipe}
          onClose={() => setCollecting(false)}
        />
      )}
    </div>
  );
}

function Notes({ recipe }: { recipe: Recipe }) {
  const save = useSaveNote(recipe.id);
  const [text, setText] = useState(recipe.note ?? '');
  const [editing, setEditing] = useState(false);
  const startEditing = () => {
    setText(recipe.note ?? '');
    setEditing(true);
  };

  return (
    <section className="card space-y-2">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">My notes</h2>
        {!editing && (
          <button
            type="button"
            className="btn-link btn-sm"
            onClick={startEditing}
          >
            {recipe.note ? 'Edit' : 'Add a note'}
          </button>
        )}
      </div>
      {editing ? (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate(text, { onSuccess: () => setEditing(false) });
          }}
        >
          <textarea
            className="input min-h-28"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Swaps, timings, what you'd do differently…"
            aria-label="My notes"
            autoFocus
          />
          <div className="flex gap-2">
            <button className="btn-primary" disabled={save.isPending}>
              Save note
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setEditing(false)}
            >
              Cancel
            </button>
          </div>
        </form>
      ) : recipe.note ? (
        <p className="whitespace-pre-line text-stone-700 dark:text-stone-300">
          {recipe.note}
        </p>
      ) : (
        <p className="text-sm text-stone-500">Only you can see your notes.</p>
      )}
    </section>
  );
}

/** Pick which ingredients to buy (things to taste and optional ones start unticked). */
function AddToListSheet({
  recipe,
  servings,
  onClose,
}: {
  recipe: Recipe;
  servings: number;
  onClose: () => void;
}) {
  const factor = servingsFactor(recipe.servings, servings);
  const [picked, setPicked] = useState(
    () =>
      new Set(
        recipe.ingredients
          .filter((i) => !i.optional && i.scaling !== 'to_taste')
          .map((i) => i.id),
      ),
  );
  const add = useRecipeToList();
  const toggle = (id: string) =>
    setPicked((p) => {
      const next = new Set(p);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center bg-black/40 sm:items-center"
      onClick={onClose}
    >
      <div
        className="max-h-[85svh] w-full max-w-md space-y-3 overflow-y-auto rounded-t-2xl bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] dark:bg-stone-900 sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Add to shopping list"
      >
        <h2 className="text-lg font-semibold">Add to shopping list</h2>
        <p className="text-sm text-stone-500">
          For {servings} {servings === 1 ? 'person' : 'people'}. Untick anything
          you already have.
        </p>
        {add.isSuccess ? (
          <div className="space-y-3">
            <p>
              Added {add.data.length} item{add.data.length === 1 ? '' : 's'}
              {add.data.some((a) => a.combined)
                ? ', adding to some already on the list'
                : ''}
              .
            </p>
            <div className="flex gap-2">
              <Link className="btn-primary" to="/list">
                View list
              </Link>
              <button type="button" className="btn-secondary" onClick={onClose}>
                Done
              </button>
            </div>
          </div>
        ) : (
          <>
            <ul className="space-y-1">
              {recipe.ingredients.map((i) => {
                const amount = displayAmount(i, factor);
                return (
                  <li key={i.id}>
                    <label className="flex cursor-pointer items-start gap-3 py-1">
                      <input
                        type="checkbox"
                        className="mt-1 h-4 w-4 accent-brand-600"
                        checked={picked.has(i.id)}
                        onChange={() => toggle(i.id)}
                      />
                      <span>
                        {amount && (
                          <strong className="font-semibold">{amount} </strong>
                        )}
                        {i.name}
                        {i.scaling === 'to_taste' && (
                          <span className="text-stone-500"> (to taste)</span>
                        )}
                        {i.optional && (
                          <span className="text-stone-500"> (optional)</span>
                        )}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
            <FormError message={add.error?.message ?? null} />
            <div className="flex gap-2">
              <button
                type="button"
                className="btn-primary flex-1"
                disabled={!picked.size || add.isPending}
                onClick={() =>
                  add.mutate({
                    recipeId: recipe.id,
                    servings,
                    ingredientIds: [...picked],
                  })
                }
              >
                Add {picked.size} item{picked.size === 1 ? '' : 's'}
              </button>
              <button type="button" className="btn-secondary" onClick={onClose}>
                Cancel
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/** Adds the recipe to this week's (or next week's) meals, at the page's servings. */
function PlanSheet({
  recipe,
  servings,
  onClose,
}: {
  recipe: Recipe;
  servings: number;
  onClose: () => void;
}) {
  const { data: me } = useMe();
  const thisWeek = weekStart(today(me?.timezone));
  const add = useAddPlanEntry();
  const [added, setAdded] = useState<string | null>(null);
  const plan = (week: string) =>
    add.mutate(
      { week, recipeId: recipe.id, servings },
      { onSuccess: () => setAdded(week) },
    );

  return (
    <Sheet label="Add to meal plan" onClose={onClose}>
      <h2 className="text-lg font-semibold">Add to meal plan</h2>
      {added ? (
        <div className="space-y-3">
          <p>
            Added to {added === thisWeek ? 'this week' : 'next week'}, for{' '}
            {servings}.
          </p>
          <div className="flex gap-2">
            <Link
              className="btn-primary"
              to={added === thisWeek ? '/plan' : `/plan?week=${added}`}
            >
              See the week
            </Link>
            <button type="button" className="btn-secondary" onClick={onClose}>
              Done
            </button>
          </div>
        </div>
      ) : (
        <>
          <p className="text-sm text-stone-500">
            For {servings}. Pick the night when you get there.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              className="btn-primary"
              disabled={add.isPending}
              onClick={() => plan(thisWeek)}
            >
              This week
            </button>
            <button
              type="button"
              className="btn-secondary"
              disabled={add.isPending}
              onClick={() => plan(addDays(thisWeek, 7))}
            >
              Next week
            </button>
          </div>
          <FormError message={add.error?.message ?? null} />
        </>
      )}
    </Sheet>
  );
}
