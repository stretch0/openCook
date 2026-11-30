import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { findDurations, formatTimer, servingsFactor } from '@opencook/domain';
import { useMe } from '../lib/queries';
import { useWakeLock } from '../lib/wake-lock';
import { useLogCooked, useRecipe } from '../lib/recipes';
import {
  IngredientList,
  ServingsStepper,
  StepText,
  useServings,
} from './recipe';

type Timer = { id: number; label: string; endsAt: number; total: number };

/** Where you are in a recipe, kept for this device so a reload doesn't lose it. */
function useCookProgress(recipeId: string | undefined) {
  const key = `opencook:cooking:${recipeId}`;
  const [state, setState] = useState<{ step: number; ticked: string[] }>(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(key) ?? 'null');
      if (saved && typeof saved.step === 'number') return saved;
    } catch {
      // Nothing saved, or storage is off.
    }
    return { step: 0, ticked: [] };
  });
  useEffect(() => {
    try {
      sessionStorage.setItem(key, JSON.stringify(state));
    } catch {
      // Storage is off: progress lasts until the page closes.
    }
  }, [key, state]);
  return [state, setState] as const;
}

/**
 * Cooking mode: the whole recipe on one page with the screen kept awake.
 * Tick ingredients off as they go in, tap the step you're on (earlier ones
 * show as done), and start timers for any time a step mentions.
 */
export function CookPage() {
  const { id } = useParams();
  const { data: me } = useMe();
  const { data: recipe } = useRecipe(id);
  const [servings, setServings] = useServings(recipe);
  const [progress, setProgress] = useCookProgress(id);
  const [timers, setTimers] = useState<Timer[]>([]);
  const cooked = useLogCooked(id ?? '');
  useWakeLock();
  const now = useNow(timers.length > 0);
  useTimerAlerts(timers, now);
  const stepRefs = useRef<(HTMLLIElement | null)[]>([]);

  const steps = recipe?.steps ?? [];
  const total = steps.length;
  const step = Math.min(progress.step, total);
  const setStep = (n: number) => {
    setProgress((p) => ({ ...p, step: Math.max(0, Math.min(n, total)) }));
    // Bring the step you're on into view.
    requestAnimationFrame(() =>
      stepRefs.current[n]?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      }),
    );
  };
  const ticked = new Set(progress.ticked);
  const toggle = (ingredientId: string) =>
    setProgress((p) => ({
      ...p,
      ticked: p.ticked.includes(ingredientId)
        ? p.ticked.filter((x) => x !== ingredientId)
        : [...p.ticked, ingredientId],
    }));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowRight')
        setProgress((p) => ({ ...p, step: Math.min(p.step + 1, total) }));
      if (e.key === 'ArrowUp' || e.key === 'ArrowLeft')
        setProgress((p) => ({ ...p, step: Math.max(p.step - 1, 0) }));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [total, setProgress]);

  if (!recipe) return <p className="p-4 text-stone-500">Loading…</p>;

  const factor = servingsFactor(recipe.servings, servings);
  const done = total > 0 && step >= total;
  const startTimer = (label: string, seconds: number) =>
    setTimers((t) => [
      ...t,
      {
        id: Date.now(),
        label,
        endsAt: Date.now() + seconds * 1000,
        total: seconds,
      },
    ]);

  return (
    <div className="mx-auto flex min-h-svh max-w-2xl flex-col bg-stone-50 dark:bg-stone-950">
      <header className="sticky top-0 z-20 border-b border-stone-200 bg-stone-50/95 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur dark:border-stone-800 dark:bg-stone-950/95">
        <div className="flex items-center gap-3">
          <Link
            to={`/recipes/${recipe.id}`}
            className="btn-link btn-sm"
            aria-label="Leave cooking mode"
          >
            ✕ Close
          </Link>
          <h1 className="flex-1 truncate text-center font-semibold">
            {recipe.title}
          </h1>
          <span className="w-14 text-right text-sm text-stone-500 tabular-nums">
            {total ? `${Math.min(step + 1, total)}/${total}` : ''}
          </span>
        </div>
        {timers.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-2">
            {timers.map((t) => {
              const left = Math.ceil((t.endsAt - now) / 1000);
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() =>
                    setTimers((all) => all.filter((x) => x.id !== t.id))
                  }
                  className={`rounded-full px-3 py-1 text-sm font-medium tabular-nums ${
                    left <= 0
                      ? 'animate-pulse bg-red-600 text-white'
                      : 'bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-500'
                  }`}
                  aria-label={`${t.label} timer, ${left <= 0 ? 'done' : formatTimer(left) + ' left'}. Tap to dismiss.`}
                >
                  ⏱ {left <= 0 ? 'Done!' : formatTimer(left)} · {t.label}
                </button>
              );
            })}
          </div>
        )}
      </header>

      <main className="space-y-4 px-4 py-4 pb-[max(2rem,env(safe-area-inset-bottom))]">
        <section className="card space-y-3" aria-label="Ingredients">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">
              Ingredients{' '}
              <span className="text-sm font-normal text-stone-500">
                {ticked.size}/{recipe.ingredients.length} ready
              </span>
            </h2>
            <ServingsStepper value={servings} onChange={setServings} />
          </div>
          <IngredientList
            ingredients={recipe.ingredients}
            factor={factor}
            preference={me?.units}
            ticked={ticked}
            onToggle={toggle}
          />
        </section>

        <section className="space-y-2" aria-label="Method">
          <h2 className="px-1 text-lg font-semibold">Method</h2>
          {total === 0 ? (
            <p className="text-stone-500">This recipe has no steps yet.</p>
          ) : (
            <ol className="space-y-2">
              {steps.map((s, n) => {
                const state =
                  n < step ? 'done' : n === step ? 'current' : 'todo';
                return (
                  <li
                    key={n}
                    ref={(el) => {
                      stepRefs.current[n] = el;
                    }}
                    aria-current={state === 'current' ? 'step' : undefined}
                    className={`rounded-2xl border p-4 transition ${
                      state === 'current'
                        ? 'border-brand-600 bg-white shadow-sm ring-2 ring-brand-600/30 dark:bg-stone-900'
                        : state === 'done'
                          ? 'border-transparent bg-transparent text-stone-400'
                          : 'border-stone-200 bg-white dark:border-stone-800 dark:bg-stone-900'
                    }`}
                  >
                    {s.section &&
                      (n === 0 || steps[n - 1].section !== s.section) && (
                        <h3 className="mb-2 text-sm font-semibold uppercase text-stone-500">
                          {s.section}
                        </h3>
                      )}
                    <button
                      type="button"
                      className="flex w-full gap-3 text-left"
                      onClick={() => setStep(n)}
                      aria-label={`Step ${n + 1}${state === 'done' ? ', done' : ''}. Tap if you're on this step.`}
                    >
                      <span
                        className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-semibold ${
                          state === 'done'
                            ? 'bg-stone-200 text-stone-500 dark:bg-stone-800'
                            : 'bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-500'
                        }`}
                      >
                        {state === 'done' ? '✓' : n + 1}
                      </span>
                      <span
                        className={`pt-0.5 ${state === 'current' ? 'text-xl leading-relaxed' : 'text-base'}`}
                      >
                        <StepText
                          text={s.text}
                          factor={factor}
                          preference={me?.units}
                          ingredients={recipe.ingredients}
                        />
                      </span>
                    </button>
                    {state === 'current' && (
                      <div className="mt-3 flex flex-wrap items-center gap-2 pl-11">
                        <StepTimers
                          text={s.text}
                          timerSeconds={s.timerSeconds}
                          onStart={(seconds) =>
                            startTimer(`Step ${n + 1}`, seconds)
                          }
                        />
                        <button
                          type="button"
                          className="btn-primary btn-sm ml-auto"
                          onClick={() => setStep(n + 1)}
                        >
                          {n === total - 1 ? 'Finish' : 'Next step'}
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
        </section>

        <section
          className={`card space-y-3 text-center ${done ? '' : 'opacity-80'}`}
        >
          {done && <p className="text-lg font-semibold">All done. Enjoy!</p>}
          <button
            type="button"
            className={done ? 'btn-primary w-full' : 'btn-secondary w-full'}
            disabled={cooked.isPending || cooked.isSuccess}
            onClick={() => cooked.mutate({ servings })}
          >
            {cooked.isSuccess ? 'Logged ✓' : 'Log that I cooked this'}
          </button>
        </section>
      </main>
    </div>
  );
}

function StepTimers({
  text,
  timerSeconds,
  onStart,
}: {
  text: string;
  timerSeconds: number | null;
  onStart: (seconds: number) => void;
}) {
  const found = findDurations(text);
  const options = timerSeconds
    ? [{ text: formatTimer(timerSeconds), seconds: timerSeconds }, ...found]
    : found;
  if (!options.length) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((d, i) => (
        <button
          key={i}
          type="button"
          className="btn-secondary btn-sm"
          onClick={() => onStart(d.seconds)}
        >
          ⏱ Start {d.text} timer
        </button>
      ))}
    </div>
  );
}

function useNow(running: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [running]);
  return now;
}

/** Buzzes and beeps once when each timer runs out. */
function useTimerAlerts(timers: Timer[], now: number) {
  const fired = useRef(new Set<number>());
  useEffect(() => {
    for (const t of timers) {
      if (t.endsAt <= now && !fired.current.has(t.id)) {
        fired.current.add(t.id);
        navigator.vibrate?.([300, 150, 300]);
        beep();
      }
    }
  }, [timers, now]);
}

function beep() {
  try {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    osc.frequency.value = 880;
    osc.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.6);
  } catch {
    /* no audio */
  }
}
