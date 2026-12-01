import { FACET_LABELS } from '@opencook/domain';
import type { RecipeFacetCounts } from '@opencook/schemas';
import { Button, Checkbox, Sheet } from '@opencook/ui';

export type FilterGroup = keyof typeof FACET_LABELS;
/** The values ticked in each group. */
export type Filters = Partial<Record<FilterGroup, string[]>>;

export const FILTER_GROUPS: { group: FilterGroup; title: string }[] = [
  { group: 'meal', title: 'Meal' },
  { group: 'main', title: 'Main ingredient' },
  { group: 'diet', title: 'Diet' },
  { group: 'time', title: 'Time' },
];

export const filterLabel = (group: FilterGroup, value: string) =>
  (FACET_LABELS[group] as Record<string, string>)[value] ?? value;

export const filterCount = (value: Filters) =>
  Object.values(value).reduce((n, v) => n + (v?.length ?? 0), 0);

/** Filters in the address: ?meal=dinner,lunch&time=under-30. */
export function filtersFromParams(params: URLSearchParams): Filters {
  const filters: Filters = {};
  for (const { group } of FILTER_GROUPS) {
    const v = params.get(group)?.split(',').filter(Boolean);
    if (v?.length) filters[group] = v;
  }
  return filters;
}

export function filtersToParams(params: URLSearchParams, value: Filters) {
  const next = new URLSearchParams(params);
  for (const { group } of FILTER_GROUPS) {
    const v = value[group];
    if (v?.length) next.set(group, v.join(','));
    else next.delete(group);
  }
  return next;
}

/**
 * Filter recipes by meal, main ingredient, diet and time, in a sheet, as
 * groups of tick boxes (each a fieldset with a legend, for screen readers). Within a group a recipe matches
 * any box ticked; across groups, all of them. Choices with no recipes are
 * left out.
 */
export function FilterSheet({
  value,
  counts,
  results,
  onChange,
  onDone,
}: {
  value: Filters;
  counts: RecipeFacetCounts | undefined;
  /** How many recipes the filters show now. */
  results: number | undefined;
  onChange: (next: Filters) => void;
  onDone: () => void;
}) {
  const toggle = (group: FilterGroup, k: string, on: boolean) => {
    const current = value[group] ?? [];
    onChange({
      ...value,
      [group]: on ? [...current, k] : current.filter((v) => v !== k),
    });
  };
  return (
    <Sheet label="Filter recipes" onClose={onDone}>
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Filter</h2>
        {filterCount(value) > 0 && (
          <Button variant="link" size="sm" onClick={() => onChange({})}>
            Clear filters
          </Button>
        )}
      </div>
      <div className="space-y-5">
        {FILTER_GROUPS.map(({ group, title }) => {
          const ticked = value[group] ?? [];
          const options = Object.keys(FACET_LABELS[group]).filter(
            (k) => (counts?.[group][k] ?? 0) > 0 || ticked.includes(k),
          );
          if (!options.length) return null;
          return (
            <fieldset key={group} className="space-y-3">
              <legend className="mb-2 font-semibold">{title}</legend>
              {options.map((k) => (
                <Checkbox
                  key={k}
                  checked={ticked.includes(k)}
                  onChange={(e) => toggle(group, k, e.target.checked)}
                >
                  {filterLabel(group, k)}{' '}
                  <span className="text-muted">
                    ({counts?.[group][k] ?? 0})
                  </span>
                </Checkbox>
              ))}
            </fieldset>
          );
        })}
        {counts && !Object.keys(counts.diet).length && (
          <p className="text-sm text-muted">
            Diet filters show recipes tagged vegetarian, vegan, gluten-free or
            dairy-free.
          </p>
        )}
      </div>
      {/* Stays in view at the bottom while the groups scroll. */}
      <div className="sticky bottom-0 -mx-4 bg-surface px-4 py-2">
        <Button variant="primary" className="w-full" onClick={onDone}>
          {results === undefined
            ? 'Show recipes'
            : `Show ${results} ${results === 1 ? 'recipe' : 'recipes'}`}
        </Button>
      </div>
    </Sheet>
  );
}

/** The filters in use, each removable, and a way to clear them all. */
export function SelectedFilters({
  value,
  onChange,
}: {
  value: Filters;
  onChange: (next: Filters) => void;
}) {
  const selected = FILTER_GROUPS.flatMap(({ group }) =>
    (value[group] ?? []).map((k) => ({ group, k })),
  );
  if (!selected.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <h2 className="sr-only">Selected filters</h2>
      {selected.map(({ group, k }) => (
        <Button
          key={`${group}-${k}`}
          variant="secondary"
          size="sm"
          aria-label={`Remove filter: ${filterLabel(group, k)}`}
          onClick={() =>
            onChange({
              ...value,
              [group]: (value[group] ?? []).filter((v) => v !== k),
            })
          }
        >
          {filterLabel(group, k)}
          <span aria-hidden>✕</span>
        </Button>
      ))}
      <Button variant="link" size="sm" onClick={() => onChange({})}>
        Clear filters
      </Button>
    </div>
  );
}
