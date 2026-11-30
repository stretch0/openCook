import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { servingsFactor } from '@opencook/domain';
import type { MeasurePreference } from '@opencook/domain';
import { FormError } from '../components/auth-card';
import { BackLink } from '../components/back-link';
import { RecipeThumb } from '../components/recipe-card';
import { formatMinutes } from '../lib/format';
import { useMe } from '../lib/queries';
import { useCopyRemote, useRemoteRecipe } from '../lib/remote';
import {
  IngredientList,
  MeasureToggle,
  ServingsStepper,
  StepText,
} from './recipe';

/**
 * A recipe from a cook on another server: read it here, scaled to your
 * servings, or copy it into your own book.
 */
export function RemoteRecipePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data: me } = useMe();
  const { data: recipe, isPending, error } = useRemoteRecipe(id);
  const copy = useCopyRemote();
  const [servings, setServings] = useState<number | null>(null);
  const [measure, setMeasure] = useState<MeasurePreference | undefined>();

  if (isPending) return <p className="text-stone-500">Loading…</p>;
  if (error || !recipe) {
    return (
      <>
        <BackLink to="/discover?tab=following">Following</BackLink>
        <p>This recipe isn't here any more.</p>
      </>
    );
  }

  const serves = servings ?? recipe.servings;
  const factor = servingsFactor(recipe.servings, serves);
  const preference = measure ?? me?.units;
  const owner = recipe.owner;

  return (
    <>
      <BackLink to="/discover?tab=following">Following</BackLink>
      <RecipeThumb
        url={recipe.imageUrl}
        title={recipe.title}
        tags={recipe.tags}
        className="aspect-[4/3] w-full rounded-2xl"
      />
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
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
        <p className="text-sm">
          By{' '}
          <a
            className="text-brand-600"
            href={owner.url ?? owner.uri}
            target="_blank"
            rel="noreferrer noopener"
          >
            {owner.name}
          </a>
          {owner.handle && (
            <span className="text-stone-500"> {owner.handle}</span>
          )}{' '}
          ·{' '}
          <a
            className="text-brand-600"
            href={recipe.url}
            target="_blank"
            rel="noreferrer noopener"
          >
            Original
          </a>
        </p>
        {recipe.description && (
          <p className="whitespace-pre-line pt-1 text-stone-700 dark:text-stone-300">
            {recipe.description}
          </p>
        )}
      </header>

      <button
        type="button"
        className="btn-primary w-full"
        disabled={copy.isPending}
        onClick={() =>
          copy.mutate(recipe.id, {
            onSuccess: (r) => navigate(`/recipes/${r.id}`),
          })
        }
      >
        {copy.isPending ? 'Copying…' : 'Copy to my recipes'}
      </button>
      <FormError
        message={copy.error instanceof Error ? copy.error.message : null}
      />

      <section className="card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Ingredients</h2>
          <ServingsStepper value={serves} onChange={setServings} />
        </div>
        <div className="flex justify-end">
          <MeasureToggle value={preference ?? 'metric'} onChange={setMeasure} />
        </div>
        <IngredientList
          ingredients={recipe.ingredients}
          factor={factor}
          preference={preference}
        />
      </section>

      {recipe.steps.length > 0 && (
        <section className="card space-y-3">
          <h2 className="text-lg font-semibold">Method</h2>
          <ol className="space-y-4">
            {recipe.steps.map((text, n) => (
              <li key={n} className="flex gap-3">
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand-50 text-sm font-semibold text-brand-700 dark:bg-brand-500/15 dark:text-brand-500">
                  {n + 1}
                </span>
                <p className="whitespace-pre-line pt-0.5">
                  <StepText
                    text={text}
                    factor={factor}
                    preference={preference}
                    ingredients={recipe.ingredients}
                  />
                </p>
              </li>
            ))}
          </ol>
        </section>
      )}
    </>
  );
}
