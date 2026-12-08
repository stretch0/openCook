import { type FormEvent, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  compoundParts,
  displayAmount,
  ingredientLine,
  parseIngredientLine,
  splitLeadingPreparation,
} from '@opencook/domain';
import type {
  Ingredient,
  ItemPreview,
  Recipe,
  RecipeInput,
  Visibility,
} from '@opencook/schemas';
import { FormError } from '../components/auth-card';
import { PhotoChoices, PhotoSearchSheet } from '../components/photo-search';
import { BackLink } from '../components/back-link';
import { ApiError } from '../lib/api';
import { useMe } from '../lib/queries';
import {
  importRecipe,
  useItemPreview,
  useRecipe,
  useSaveRecipe,
} from '../lib/recipes';
import {
  Button,
  cardClass,
  cx,
  Input,
  Label,
  Select,
  Textarea,
} from '@opencook/ui';

type Draft = {
  title: string;
  description: string;
  servings: number;
  prepMinutes: string;
  cookMinutes: string;
  cuisine: string;
  tags: string;
  /** Null on a new recipe until the cook picks: the server uses their setting. */
  visibility: Visibility | null;
  sourceUrl: string;
  sourceName: string;
  ingredients: string;
  steps: string;
  imageId: string | null;
  imageUrl: string | null;
  /** A picture on the web to download when saving (from an import). */
  remoteImageUrl: string | null;
};

const EMPTY: Draft = {
  title: '',
  description: '',
  servings: 4,
  prepMinutes: '',
  cookMinutes: '',
  cuisine: '',
  tags: '',
  visibility: null,
  sourceUrl: '',
  sourceName: '',
  ingredients: '',
  steps: '',
  imageId: null,
  imageUrl: null,
  remoteImageUrl: null,
};

/** A line like "For the sauce:" starts a section. */
const SECTION = /^(?!\d)([^:]{1,60}):\s*$/;

function linesWithSections<T>(
  text: string,
  each: (line: string, section: string | null) => T,
): T[] {
  let section: string | null = null;
  const out: T[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const heading = line.match(SECTION);
    if (heading) {
      section = heading[1].trim();
      continue;
    }
    out.push(each(line, section));
  }
  return out;
}

function withSections<T extends { section: string | null }>(
  list: T[],
  toLine: (item: T) => string,
  separator = '\n',
) {
  let section: string | null = null;
  const out: string[] = [];
  for (const item of list) {
    if (item.section && item.section !== section) {
      if (out.length) out.push('');
      out.push(`${item.section}:`);
    }
    section = item.section;
    out.push(toLine(item));
  }
  return out.join(separator);
}

function fromRecipe(r: Recipe): Draft {
  return {
    title: r.title,
    description: r.description ?? '',
    servings: r.servings,
    prepMinutes: r.prepMinutes?.toString() ?? '',
    cookMinutes: r.cookMinutes?.toString() ?? '',
    cuisine: r.cuisine ?? '',
    tags: r.tags.join(', '),
    visibility: r.visibility,
    sourceUrl: r.sourceUrl ?? '',
    sourceName: r.sourceName ?? '',
    ingredients: withSections(r.ingredients, ingredientLine),
    steps: withSections(r.steps, (s) => s.text, '\n\n').replace(
      /:\n\n/g,
      ':\n',
    ),
    imageId: r.imageId,
    imageUrl: r.imageUrl,
    remoteImageUrl: null,
  };
}

/** The draft as a recipe to save, keeping ingredient ids for unchanged lines. */
function toInput(d: Draft, previous?: Recipe): RecipeInput {
  const unused = new Map<string, Ingredient[]>();
  for (const i of previous?.ingredients ?? []) {
    const line = ingredientLine(i);
    unused.set(line, [...(unused.get(line) ?? []), i]);
  }
  const ingredients = linesWithSections(d.ingredients, (line, section) => {
    const same = unused.get(line)?.shift();
    if (same) {
      const { itemId: _itemId, ...rest } = same;
      return { ...rest, section };
    }
    const { rawText: _raw, ...parsed } = parseIngredientLine(line);
    return { ...parsed, rawText: line, section };
  });
  const timers = new Map(
    (previous?.steps ?? []).map((s) => [s.text, s.timerSeconds]),
  );
  const steps = linesWithSections(d.steps, (text, section) => ({
    text,
    section,
    timerSeconds: timers.get(text) ?? null,
  }));
  const minutes = (s: string) =>
    s.trim() ? Math.max(0, Math.round(Number(s))) || null : null;
  return {
    title: d.title.trim(),
    description: d.description.trim() || null,
    servings: d.servings,
    prepMinutes: minutes(d.prepMinutes),
    cookMinutes: minutes(d.cookMinutes),
    cuisine: d.cuisine.trim() || null,
    tags: d.tags
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean),
    ...(d.visibility ? { visibility: d.visibility } : {}),
    sourceUrl: d.sourceUrl.trim() || null,
    sourceName: d.sourceName.trim() || null,
    imageId: d.imageId,
    imageUrl: d.imageId ? null : d.remoteImageUrl,
    ingredients,
    steps,
  };
}

export function RecipeEditPage() {
  const { id } = useParams();
  const existing = useRecipe(id);
  if (id && existing.isPending) return <p className="text-muted">Loading…</p>;
  if (id && !existing.data) return <p>This recipe doesn't exist.</p>;
  if (existing.data && !existing.data.mine) {
    return <p>Only the owner can edit this recipe.</p>;
  }
  return (
    <RecipeForm
      key={existing.data?.id ?? 'new'}
      previous={existing.data}
      initial={existing.data ? fromRecipe(existing.data) : EMPTY}
    />
  );
}

function RecipeForm({
  previous,
  initial,
}: {
  previous?: Recipe;
  initial: Draft;
}) {
  const id = previous?.id;
  const navigate = useNavigate();
  const save = useSaveRecipe(id);
  const { data: me } = useMe();
  // Sharing by link or in Discover needs an account.
  const canShare = !!me && !me.isAnonymous;
  const [draft, setDraft] = useState<Draft>(initial);
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const input = toInput(draft, previous);
    save.mutate(
      id ? { ...input, expectedRevision: previous?.revision } : input,
      {
        onSuccess: (r) => navigate(`/recipes/${r.id}`, { replace: true }),
        onError: (e) =>
          setError(
            e instanceof ApiError && e.status === 409
              ? 'Someone changed this recipe while you were editing. Reload to see their changes.'
              : e.message,
          ),
      },
    );
  };

  return (
    <>
      <BackLink to={id ? `/recipes/${id}` : '/'}>
        {id ? 'Recipe' : 'Recipes'}
      </BackLink>
      <h1 className="text-2xl font-semibold">
        {id ? 'Edit recipe' : 'Add a recipe'}
      </h1>
      {!id && <ImportBox onImported={(d) => setDraft({ ...EMPTY, ...d })} />}

      <form onSubmit={onSubmit} className="space-y-4">
        <section className={cx(cardClass(), 'space-y-3')}>
          <PhotoPicker
            url={draft.imageUrl}
            title={draft.title}
            onChange={(imageId, imageUrl) =>
              setDraft((d) => ({
                ...d,
                imageId,
                imageUrl,
                remoteImageUrl: null,
              }))
            }
          />
          <Field label="Title" id="title">
            <Input
              id="title"
              value={draft.title}
              onChange={(e) => set('title', e.target.value)}
              required
              maxLength={200}
            />
          </Field>
          <Field label="Description" id="description">
            <Textarea
              className="min-h-20"
              id="description"
              value={draft.description}
              onChange={(e) => set('description', e.target.value)}
            />
          </Field>
          <div className="grid grid-cols-3 gap-2">
            <Field label="Serves" id="servings">
              <Input
                id="servings"
                type="number"
                min={1}
                max={500}
                value={draft.servings}
                onChange={(e) =>
                  set('servings', Math.max(1, Number(e.target.value) || 1))
                }
                required
              />
            </Field>
            <Field label="Prep (min)" id="prep">
              <Input
                id="prep"
                type="number"
                min={0}
                value={draft.prepMinutes}
                onChange={(e) => set('prepMinutes', e.target.value)}
              />
            </Field>
            <Field label="Cook (min)" id="cook">
              <Input
                id="cook"
                type="number"
                min={0}
                value={draft.cookMinutes}
                onChange={(e) => set('cookMinutes', e.target.value)}
              />
            </Field>
          </div>
        </section>

        <section className={cx(cardClass(), 'space-y-2')}>
          <Field
            label="Ingredients"
            id="ingredients"
            hint="One per line, amount first: “200 g butter, softened”. A line ending in a colon (“For the sauce:”) starts a section."
          >
            <Textarea
              className="min-h-48 font-mono text-sm"
              id="ingredients"
              value={draft.ingredients}
              onChange={(e) => set('ingredients', e.target.value)}
            />
          </Field>
          <IngredientPreview
            text={draft.ingredients}
            onChange={(text) => set('ingredients', text)}
          />
        </section>

        <section className={cardClass()}>
          <Field
            label="Method"
            id="steps"
            hint="One step per line. Amounts with units (“add 200 g flour”) scale with the servings."
          >
            <Textarea
              className="min-h-48"
              id="steps"
              value={draft.steps}
              onChange={(e) => set('steps', e.target.value)}
            />
          </Field>
        </section>

        <section className={cx(cardClass(), 'space-y-3')}>
          <Field
            label="Tags"
            id="tags"
            hint="Separated by commas: quick, vegetarian, weeknight"
          >
            <Input
              id="tags"
              value={draft.tags}
              onChange={(e) => set('tags', e.target.value)}
            />
          </Field>
          <Field label="Cuisine" id="cuisine">
            <Input
              id="cuisine"
              value={draft.cuisine}
              onChange={(e) => set('cuisine', e.target.value)}
            />
          </Field>
          <Field label="Who can see it" id="visibility">
            <Select
              id="visibility"
              value={
                draft.visibility ??
                (canShare ? (me?.newRecipeVisibility ?? 'public') : 'private')
              }
              onChange={(e) => set('visibility', e.target.value as Visibility)}
            >
              <option value="private">Only me</option>
              <option value="unlisted" disabled={!canShare}>
                Anyone with the link (no account needed)
              </option>
              <option value="public" disabled={!canShare}>
                Anyone, and listed in Discover
              </option>
            </Select>
            {!canShare && (
              <p className="mt-1 text-sm text-muted">
                Sign up to share recipes by link or in Discover.
              </p>
            )}
          </Field>
          <Field label="Source" id="sourceUrl">
            <Input
              id="sourceUrl"
              type="url"
              placeholder="https://"
              value={draft.sourceUrl}
              onChange={(e) => set('sourceUrl', e.target.value)}
            />
          </Field>
        </section>

        <FormError message={error} />
        <Button
          type="submit"
          variant="primary"
          className="w-full"
          disabled={save.isPending}
        >
          {save.isPending ? 'Saving…' : 'Save recipe'}
        </Button>
      </form>
    </>
  );
}

function Field({
  label,
  id,
  hint,
  children,
}: {
  label: string;
  id: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}

/** `value`, once it has stopped changing for a moment. */
function useSettled<T>(value: T, ms = 400): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return settled;
}

type PreviewLine = {
  /** Index into the text's lines, for rewriting it. */
  index: number;
  line: string;
  parsed: ReturnType<typeof parseIngredientLine>;
  /** "Salt and pepper": the two things it would be saved as, if both known. */
  halves: [string, string] | null;
};

/**
 * Shows how each ingredient line was understood and the shopping item it
 * counts as, so "thumb-size piece ginger" and "ginger" add up on the list.
 * A name openCook hasn't seen gets "Did you mean…?" to use a known one.
 */
function IngredientPreview({
  text,
  onChange,
}: {
  text: string;
  onChange: (text: string) => void;
}) {
  const lines = useMemo(() => {
    const out: PreviewLine[] = [];
    text.split('\n').forEach((raw, index) => {
      const line = raw.trim();
      if (!line || SECTION.test(line)) return;
      const parsed = parseIngredientLine(line);
      const parts =
        parsed.quantity === null ? compoundParts(parsed.name) : null;
      out.push({
        index,
        line,
        parsed,
        halves: parts
          ? [
              splitLeadingPreparation(parts[0]).name,
              splitLeadingPreparation(parts[1]).name,
            ]
          : null,
      });
    });
    return out;
  }, [text]);
  const names = useSettled(
    useMemo(
      () => lines.flatMap((l) => [l.parsed.name, ...(l.halves ?? [])]),
      [lines],
    ),
  );
  const { data } = useItemPreview(names);
  const preview = useMemo(
    () => new Map((data ?? []).map((p) => [p.name, p])),
    [data],
  );
  const bothKnown = (l: PreviewLine) =>
    !!l.halves && l.halves.every((h) => preview.get(h)?.item);
  const suggestions = lines.filter(
    (l) => !bothKnown(l) && preview.get(l.parsed.name)?.suggestions.length,
  ).length;
  if (!lines.length) return null;

  const rewrite = (l: PreviewLine, name: string) => {
    const all = text.split('\n');
    const at = all[l.index].toLowerCase().indexOf(l.parsed.name.toLowerCase());
    all[l.index] =
      at < 0
        ? name
        : all[l.index].slice(0, at) +
          name +
          all[l.index].slice(at + l.parsed.name.length);
    onChange(all.join('\n'));
  };

  return (
    <details className="text-sm" open={suggestions > 0 || undefined}>
      <summary className="cursor-pointer text-muted">
        How openCook reads these
        {suggestions > 0 && ` · ${suggestions} to check`}
      </summary>
      <ul className="mt-2 space-y-2">
        {lines.map((l) => {
          const p = l.parsed;
          const halves = bothKnown(l) ? l.halves : null;
          return (
            <li key={l.index} className="flex gap-2">
              <span className="w-24 shrink-0 text-right font-medium text-accent-text">
                {displayAmount(p) ||
                  (p.scaling === 'to_taste' ? 'to taste' : '—')}
              </span>
              <span className="min-w-0">
                {p.name}
                {p.preparation && (
                  <span className="text-muted"> · {p.preparation}</span>
                )}
                {halves ? (
                  <ShopsAs
                    text={`two things: ${halves
                      .map((h) => preview.get(h)?.item?.name)
                      .join(' and ')}`}
                  />
                ) : (
                  <ShopsAsItem
                    preview={preview.get(p.name)}
                    onPick={(name) => rewrite(l, name)}
                  />
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </details>
  );
}

function ShopsAs({ text }: { text: string }) {
  return (
    <span className="block text-xs text-muted">
      shops as <strong className="font-semibold text-text">{text}</strong>
    </span>
  );
}

function ShopsAsItem({
  preview,
  onPick,
}: {
  preview: ItemPreview | undefined;
  onPick: (name: string) => void;
}) {
  if (!preview) return null;
  if (preview.item) return <ShopsAs text={preview.item.name} />;
  return (
    <span className="block text-xs text-muted">
      a new item
      {preview.suggestions.length > 0 && (
        <>
          {' · Did you mean '}
          {preview.suggestions.map((s, n) => (
            <span key={s.id}>
              {n > 0 && ' or '}
              <button
                type="button"
                className="font-semibold text-accent-text underline underline-offset-2"
                onClick={() => onPick(s.name)}
              >
                {s.name}
              </button>
            </span>
          ))}
          ?
        </>
      )}
    </span>
  );
}

function PhotoPicker({
  url,
  title,
  onChange,
}: {
  url: string | null;
  /** To start a photo search with. */
  title: string;
  onChange: (imageId: string | null, url: string | null) => void;
}) {
  const [searching, setSearching] = useState(false);
  return (
    <div className="space-y-2">
      {url ? (
        <img
          src={url}
          alt=""
          className="aspect-[4/3] w-full rounded-xl object-cover"
        />
      ) : (
        <div className="grid aspect-[4/3] w-full place-items-center rounded-xl border-2 border-dashed border-border-strong text-muted">
          No photo yet
        </div>
      )}
      <PhotoChoices
        hasPhoto={!!url}
        onChange={(image) => onChange(image?.id ?? null, image?.url ?? null)}
        onFind={() => setSearching(true)}
      />
      {searching && (
        <PhotoSearchSheet
          initialQuery={title}
          onPicked={(image) => onChange(image.id, image.url)}
          onClose={() => setSearching(false)}
        />
      )}
    </div>
  );
}

function ImportBox({
  onImported,
}: {
  onImported: (draft: Partial<Draft>) => void;
}) {
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const onImport = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const result = await importRecipe(url.trim());
      if (!result.found || !result.recipe) {
        setMessage(
          "There's no recipe openCook can read on that page (social media posts often hide it). Ask your AI assistant to read the link and save the recipe, or type it in below.",
        );
        return;
      }
      const r = result.recipe;
      onImported({
        title: r.title,
        description: r.description ?? '',
        servings: r.servings,
        prepMinutes: r.prepMinutes?.toString() ?? '',
        cookMinutes: r.cookMinutes?.toString() ?? '',
        cuisine: r.cuisine ?? '',
        tags: r.tags.join(', '),
        sourceUrl: r.sourceUrl ?? url,
        sourceName: r.sourceName ?? '',
        ingredients: r.ingredients.join('\n'),
        steps: r.steps.join('\n\n'),
        imageUrl: result.imageUrl,
        remoteImageUrl: result.imageUrl,
      });
      setMessage(`Found “${r.title}”. Check it over, then save.`);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Import failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={onImport} className={cx(cardClass(), 'space-y-2')}>
      <Label htmlFor="import-url">Import from a link</Label>
      <div className="flex gap-2">
        <Input
          id="import-url"
          type="url"
          placeholder="https://…"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          required
        />
        <Button
          type="submit"
          variant="primary"
          className="shrink-0"
          disabled={busy}
        >
          {busy ? 'Reading…' : 'Import'}
        </Button>
      </div>
      {message && <p className="text-sm text-muted">{message}</p>}
    </form>
  );
}
