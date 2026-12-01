import { FACET_LABELS } from '@opencook/domain';
import type { RecipeFacetCounts } from '@opencook/schemas';
import { Sheet } from './sheet';

export type FilterGroup = keyof typeof FACET_LABELS;
export type Filters = Partial<Record<FilterGroup, string>>;

export const FILTER_GROUPS: { group: FilterGroup; title: string }[] = [
  { group: 'meal', title: 'Meal' },
  { group: 'main', title: 'Main ingredient' },
  { group: 'diet', title: 'Diet' },
  { group: 'time', title: 'Time' },
];

export const filterLabel = (group: FilterGroup, value: string) =>
  (FACET_LABELS[group] as Record<string, string>)[value] ?? value;

/**
 * Filter recipes by meal, main ingredient, diet and time: one choice per
 * group, combined. Options with no recipes are left out.
 */
export function FilterSheet({
  value,
  counts,
  onChange,
  onClose,
}: {
  value: Filters;
  counts: RecipeFacetCounts | undefined;
  onChange: (next: Filters) => void;
  onClose: () => void;
}) {
  const active = Object.values(value).filter(Boolean).length;
  return (
    <Sheet label="Filter recipes" onClose={onClose}>
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Filter</h2>
        <button type="button" className="btn-link" onClick={onClose}>
          Done
        </button>
      </div>
      {FILTER_GROUPS.map(({ group, title }) => {
        const options = Object.keys(FACET_LABELS[group]).filter(
          (k) => (counts?.[group][k] ?? 0) > 0 || value[group] === k,
        );
        if (!options.length) return null;
        return (
          <fieldset key={group} className="space-y-2">
            <legend className="label">{title}</legend>
            <div className="flex flex-wrap gap-2">
              {options.map((k) => {
                const on = value[group] === k;
                return (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={on}
                    className={
                      on ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'
                    }
                    onClick={() =>
                      onChange({ ...value, [group]: on ? undefined : k })
                    }
                  >
                    {filterLabel(group, k)}
                    <span className="opacity-70">
                      {counts?.[group][k] ?? 0}
                    </span>
                  </button>
                );
              })}
            </div>
          </fieldset>
        );
      })}
      {dietNote(counts)}
      {active > 0 && (
        <button type="button" className="btn-link" onClick={() => onChange({})}>
          Clear filters
        </button>
      )}
    </Sheet>
  );
}

function dietNote(counts: RecipeFacetCounts | undefined) {
  if (!counts || Object.keys(counts.diet).length) return null;
  return (
    <p className="text-sm text-stone-500">
      Diet filters show recipes tagged vegetarian, vegan, gluten-free or
      dairy-free.
    </p>
  );
}

/** The filters in use, each removable. */
export function ActiveFilters({
  value,
  onChange,
}: {
  value: Filters;
  onChange: (next: Filters) => void;
}) {
  const active = FILTER_GROUPS.filter(({ group }) => value[group]);
  if (!active.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {active.map(({ group }) => (
        <button
          key={group}
          type="button"
          className="btn-secondary btn-sm"
          onClick={() => onChange({ ...value, [group]: undefined })}
          aria-label={`Remove filter ${filterLabel(group, value[group] as string)}`}
        >
          {filterLabel(group, value[group] as string)} ×
        </button>
      ))}
    </div>
  );
}
