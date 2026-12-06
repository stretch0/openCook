import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  type MeasurePreference,
  addDays,
  buyingAmount,
  displayAmount,
  groupIngredients,
  scaleAmount,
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
import { useAddPlanEntry, useShoppingPreview } from '../lib/planner';
import { StepTimers, TimerBar, useTimers } from '../components/cook-timers';
import { canKeepScreenOn, useWakeLock } from '../lib/wake-lock';
import {
  PhotoChoices,
  PhotoCredit,
  PhotoSearchSheet,
} from '../components/photo-search';
import { ShareSheet } from '../components/share-sheet';
import { useMe } from '../lib/queries';
import { useRecipeToList } from '../lib/shopping';
import {
  useDeleteRecipe,
  useForkRecipe,
  useRecipe,
  useSaveNote,
  useSetRecipeImage,
} from '../lib/recipes';
import {
  Button,
  Switch,
  Checkbox,
  buttonClass,
  cardClass,
  cx,
  Icon,
  Sheet,
  Textarea,
  useConfirm,
} from '@opencook/ui';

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
  const setImage = useSetRecipeImage(id ?? '');
  // The photo sheet: its choices, or the photo search.
  const [photoSheet, setPhotoSheet] = useState<'choices' | 'search' | null>(
    null,
  );
  const [servings, setServings] = useServings(recipe);
  // Cooking from this page: ticks are kept, timers run, and the screen stays
  // on when you ask.
  const [screenOn, setScreenOn] = useState(false);
  useWakeLock(screenOn);
  const timers = useTimers(`/recipes/${id}`);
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

  if (isPending) return <p className="text-muted">Loading…</p>;
  if (error || !recipe) {
    return (
      <>
        <BackLink to="/">Recipes</BackLink>
        <p>This recipe doesn't exist, or isn't shared with you.</p>
      </>
    );
  }

  const factor = servingsFactor(recipe.servings, servings);
  // Metric or US measures, from Settings.
  const preference = me?.units;

  return (
    <>
      <BackLink to="/">Recipes</BackLink>
      <TimerBar
        timers={timers.timers}
        now={timers.now}
        onDismiss={timers.dismiss}
        alerts={timers.alerts}
        onEnableAlerts={() => void timers.enableAlerts()}
      />
      <div className="relative">
        <RecipeThumb
          url={recipe.imageUrl}
          title={recipe.title}
          tags={recipe.tags}
          className="aspect-[4/3] w-full rounded-2xl"
        />
      </div>
      <PhotoCredit credit={recipe.imageCredit} />
      {photoSheet === 'choices' && (
        <Sheet
          label={recipe.imageUrl ? 'Change photo' : 'Add a photo'}
          onClose={() => setPhotoSheet(null)}
        >
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold">
              {recipe.imageUrl ? 'Change photo' : 'Add a photo'}
            </h2>
            <Button
              variant="tertiary"
              size="sm"
              onClick={() => setPhotoSheet(null)}
            >
              Close
            </Button>
          </div>
          <PhotoChoices
            hasPhoto={!!recipe.imageUrl}
            onChange={async (image) => {
              await setImage.mutateAsync(image?.id ?? null);
              setPhotoSheet(null);
            }}
            onFind={() => setPhotoSheet('search')}
          />
        </Sheet>
      )}
      {photoSheet === 'search' && (
        <PhotoSearchSheet
          initialQuery={recipe.title}
          onPicked={async (image) => {
            await setImage.mutateAsync(image.id);
          }}
          onClose={() => setPhotoSheet(null)}
        />
      )}
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold">{recipe.title}</h1>
        <p className="text-sm text-muted">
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
          <p className="text-sm text-muted">
            By{' '}
            <Link
              className={buttonClass({ variant: 'link' })}
              to={`/cooks/${recipe.owner.id}`}
            >
              {recipe.owner.name}
            </Link>
          </p>
        )}
        {recipe.forkedFrom && (
          <p className="text-sm text-muted">
            Adapted from{' '}
            <Link
              className={buttonClass({ variant: 'link' })}
              to={`/recipes/${recipe.forkedFrom.id}`}
            >
              {recipe.forkedFrom.title}
            </Link>{' '}
            by{' '}
            <Link
              className={buttonClass({ variant: 'link' })}
              to={`/cooks/${recipe.forkedFrom.owner.id}`}
            >
              {recipe.forkedFrom.owner.name}
            </Link>
          </p>
        )}
        {recipe.sourceUrl && (
          <p className="text-sm">
            <a
              className={buttonClass({ variant: 'link' })}
              href={recipe.sourceUrl}
              target="_blank"
              rel="noreferrer noopener"
            >
              {recipe.sourceName ?? new URL(recipe.sourceUrl).hostname}
            </a>
          </p>
        )}
        {recipe.description && (
          <p className="whitespace-pre-line pt-1 text-text">
            {recipe.description}
          </p>
        )}
      </header>

      <Actions
        recipe={recipe}
        servings={servings}
        onPhoto={() => setPhotoSheet('choices')}
      />
      {canKeepScreenOn() && (
        <Switch
          className="ml-auto w-fit text-sm"
          checked={screenOn}
          onChange={(e) => setScreenOn(e.target.checked)}
        >
          Keep screen on
        </Switch>
      )}

      <section className={cx(cardClass(), 'space-y-3')}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Ingredients</h2>
          <ServingsStepper value={servings} onChange={setServings} />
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
        <section className={cx(cardClass(), 'space-y-3')} aria-label="Method">
          <h2 className="text-lg font-semibold">
            Method{' '}
            {doneSteps.size > 0 && (
              <span className="text-sm font-normal text-muted">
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
                      className="mt-1 h-5 w-5 shrink-0 accent-accent"
                      checked={done}
                      onChange={() => toggleStep(n)}
                      aria-label={`Step ${n + 1} done`}
                    />
                    <span
                      className={`whitespace-pre-line ${done ? 'text-faint' : ''}`}
                    >
                      <span className="mr-1 font-semibold text-accent-text">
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
                        label={`${recipe.title}, step ${n + 1}`}
                        onStart={(seconds) =>
                          timers.start(
                            `Step ${n + 1}`,
                            seconds,
                            `${recipe.title}, step ${n + 1}`,
                          )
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
          <Button
            variant="link"
            size="sm"

            onClick={() => setProgress({ ingredients: [], steps: [] })}
          >
            Clear ticks
          </Button>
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
          <strong key={i} className="font-semibold text-accent-text">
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
    return <p className="text-muted">No ingredients yet.</p>;
  return (
    <ul className="space-y-1">
      {ingredients.map((i, n) => {
        const amount = displayAmount(i, factor, preference);
        const heading =
          i.section && (n === 0 || ingredients[n - 1].section !== i.section);
        return (
          <li key={i.id}>
            {heading && (
              <h3 className="mb-1 mt-3 text-sm font-semibold uppercase text-muted">
                {i.section}
              </h3>
            )}
            <label className="flex cursor-pointer items-start gap-3 py-1">
              <input
                type="checkbox"
                className="mt-1 h-4 w-4 accent-accent"
                checked={ticked.has(i.id)}
                onChange={() => toggle(i.id)}
              />
              <span
                className={ticked.has(i.id) ? 'text-faint line-through' : ''}
              >
                {amount && <strong className="font-semibold">{amount} </strong>}
                {i.name}
                {i.preparation && (
                  <span className="text-muted">, {i.preparation}</span>
                )}
                {i.note && <span className="text-muted"> ({i.note})</span>}
                {i.scaling === 'to_taste' && !amount && (
                  <span className="text-muted">, to taste</span>
                )}
                {i.optional && <span className="text-muted"> (optional)</span>}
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
    <div className="flex items-center gap-1 rounded-xl border border-border-strong">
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

function Actions({
  recipe,
  servings,
  onPhoto,
}: {
  recipe: Recipe;
  servings: number;
  onPhoto: () => void;
}) {
  const [confirm, confirming] = useConfirm();
  const navigate = useNavigate();
  const fork = useForkRecipe();
  const remove = useDeleteRecipe();
  const [shopping, setShopping] = useState(false);
  const [planning, setPlanning] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [collecting, setCollecting] = useState(false);
  const [menu, setMenu] = useState(false);

  return (
    <>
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
        {!recipe.mine && (
          // Someone else's recipe: the first thing to offer is keeping it.
          <>
            <Button
              variant="primary"
              className="w-full"
              disabled={fork.isPending}
              onClick={() =>
                fork.mutate(recipe.id, {
                  onSuccess: (r) => navigate(`/recipes/${r.id}`),
                })
              }
            >
              {fork.isPending ? 'Saving…' : 'Save to my recipes'}
            </Button>
            <FormError
              message={fork.error instanceof Error ? fork.error.message : null}
            />
          </>
        )}
        <div className="flex gap-2">
          <Button
            variant="secondary"
            size="sm"
            className="flex-1"
            disabled={!recipe.ingredients.length}
            onClick={() => setShopping(true)}
            aria-label="Add to shopping list"
          >
            <Icon name="list" className="h-5 w-5" />
            Shopping list
          </Button>
          <Button
            variant="secondary"
            size="sm"
            className="flex-1"
            onClick={() => setPlanning(true)}
            aria-label="Add to meal plan"
          >
            <Icon name="plan" className="h-5 w-5" />
            Meal plan
          </Button>
          <Button
            variant="secondary"
            size="sm"

            onClick={() => setMenu(true)}
            aria-haspopup="dialog"
            aria-label="More actions"
          >
            <Icon name="more" className="h-5 w-5" />
          </Button>
        </div>
        {recipe.timesCooked > 0 && (
          <p className="text-center text-xs text-muted">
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
                        label: recipe.imageUrl ? 'Change photo' : 'Add a photo',
                        run: onPhoto,
                      },
                      {
                        label: 'Edit',
                        run: () => navigate(`/recipes/${recipe.id}/edit`),
                      },
                      {
                        label: 'Delete',
                        danger: true,
                        run: async () => {
                          if (
                            await confirm({
                              title: `Delete “${recipe.title}”?`,
                              message: "This can't be undone.",
                              confirmLabel: 'Delete',
                              danger: true,
                            })
                          ) {
                            remove.mutate(recipe.id, {
                              onSuccess: () => navigate('/', { replace: true }),
                            });
                          }
                        },
                      },
                    ]
                  : []),
              ].map(
                (item: {
                  label: string;
                  run: () => void;
                  danger?: boolean;
                  disabled?: boolean;
                }) => (
                  <Button
                    key={item.label}
                    variant="tertiary"
                    danger={item.danger}
                    disabled={item.disabled}
                    className="justify-start"
                    onClick={() => {
                      setMenu(false);
                      item.run();
                    }}
                  >
                    {item.label}
                  </Button>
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
      {confirming}
    </>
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
    <section className={cx(cardClass(), 'space-y-2')}>
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">My notes</h2>
        {!editing && (
          <Button
            variant="link"
            size="sm"

            onClick={startEditing}
          >
            {recipe.note ? 'Edit' : 'Add a note'}
          </Button>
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
          <Textarea
            className="min-h-28"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Swaps, timings, what you'd do differently…"
            aria-label="My notes"
            autoFocus
          />
          <div className="flex gap-2">
            <Button type="submit" variant="primary" disabled={save.isPending}>
              Save note
            </Button>
            <Button
              variant="secondary"

              onClick={() => setEditing(false)}
            >
              Cancel
            </Button>
          </div>
        </form>
      ) : recipe.note ? (
        <p className="whitespace-pre-line text-text">{recipe.note}</p>
      ) : (
        <p className="text-sm text-muted">Only you can see your notes.</p>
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
  // One line per thing to buy: garlic in two sections is one line.
  const groups = groupIngredients(
    recipe.ingredients.map((i) => {
      const scaled = scaleAmount(i, factor);
      return {
        ...i,
        // A range means buying the larger amount.
        quantity: scaled.quantityMax ?? scaled.quantity,
      };
    }),
  );
  const add = useRecipeToList();
  // What you probably have already (pantry staples, bought lately, the
  // basics), as Shop for this week works it out: unticked to start with.
  const preview = useShoppingPreview({
    recipes: [{ recipeId: recipe.id, servings }],
  });
  const why = new Map(
    (preview.data ?? [])
      .filter((n) => n.status !== 'need')
      .map((n) => [n.key, n.reason]),
  );
  // Your own ticks and unticks, over those guesses.
  const [choices, setChoices] = useState<Map<string, boolean>>(new Map());
  const picked = new Set(
    groups
      .filter(
        (g) =>
          choices.get(g.key) ??
          (g.lines.some((i) => !i.optional && i.scaling !== 'to_taste') &&
            !why.has(g.key)),
      )
      .map((g) => g.key),
  );
  const toggle = (key: string) =>
    setChoices((c) => new Map(c).set(key, !picked.has(key)));

  return (
    <Sheet label="Add to shopping list" onClose={onClose}>
      <h2 className="text-lg font-semibold">Add to shopping list</h2>
      <p className="text-sm text-muted">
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
            <Link className={buttonClass({ variant: 'primary' })} to="/list">
              View list
            </Link>
            <Button variant="secondary" onClick={onClose}>
              Done
            </Button>
          </div>
        </div>
      ) : (
        <>
          <ul className="space-y-1">
            {groups.map((g) => {
              const { amount, needed } = buyingAmount(
                g.name,
                g.quantity,
                g.unit,
              );
              return (
                <li key={g.key}>
                  <Checkbox
                    className="py-1"
                    checked={picked.has(g.key)}
                    onChange={() => toggle(g.key)}
                  >
                    {amount && (
                      <strong className="font-semibold">{amount} </strong>
                    )}
                    {g.name}
                    {needed && <span className="text-muted"> ({needed})</span>}
                    {g.lines.every((i) => i.scaling === 'to_taste') && (
                      <span className="text-muted"> (to taste)</span>
                    )}
                    {g.lines.every((i) => i.optional) && (
                      <span className="text-muted"> (optional)</span>
                    )}
                    {why.get(g.key) && (
                      <span className="block text-sm text-muted">
                        {why.get(g.key)}
                      </span>
                    )}
                  </Checkbox>
                </li>
              );
            })}
          </ul>
          <FormError message={add.error?.message ?? null} />
          <div className="flex gap-2">
            <Button
              variant="primary"
              className="flex-1"
              disabled={!picked.size || add.isPending}
              onClick={() =>
                add.mutate({
                  recipeId: recipe.id,
                  servings,
                  ingredientIds: groups
                    .filter((g) => picked.has(g.key))
                    .flatMap((g) => g.lines.map((i) => i.id)),
                })
              }
            >
              Add {picked.size} item{picked.size === 1 ? '' : 's'}
            </Button>
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
          </div>
        </>
      )}
    </Sheet>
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
              className={buttonClass({ variant: 'primary' })}
              to={added === thisWeek ? '/plan' : `/plan?week=${added}`}
            >
              See the week
            </Link>
            <Button variant="secondary" onClick={onClose}>
              Done
            </Button>
          </div>
        </div>
      ) : (
        <>
          <p className="text-sm text-muted">
            For {servings}. Pick the night when you get there.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="primary"

              disabled={add.isPending}
              onClick={() => plan(thisWeek)}
            >
              This week
            </Button>
            <Button
              variant="secondary"

              disabled={add.isPending}
              onClick={() => plan(addDays(thisWeek, 7))}
            >
              Next week
            </Button>
          </div>
          <FormError message={add.error?.message ?? null} />
        </>
      )}
    </Sheet>
  );
}
