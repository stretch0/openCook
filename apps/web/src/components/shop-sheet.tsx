import { useState } from 'react';
import { Link } from 'react-router-dom';
import { buyingAmount } from '@opencook/domain';
import type { ShoppingNeed } from '@opencook/schemas';
import { useAddNeeds, useShoppingPreview } from '../lib/planner';
import { FormError } from './auth-card';
import { Button, buttonClass, Sheet } from '@opencook/ui';

const GROUPS: {
  status: ShoppingNeed['status'];
  title: string;
  hint: string;
}[] = [
  { status: 'need', title: 'To buy', hint: '' },
  {
    status: 'probably_have',
    title: 'Probably got',
    hint: 'Tick anything you’re out of.',
  },
  {
    status: 'already_on_list',
    title: 'Already on the list',
    hint: 'Tick to add the extra amount.',
  },
];

/** Everything the week needs, sorted, with what to buy ticked. */
export function ShopSheet({
  from,
  to,
  recipes,
  onClose,
}: {
  from?: string;
  to?: string;
  recipes?: { recipeId: string; servings?: number }[];
  onClose: () => void;
}) {
  const selection = recipes ? { recipes } : { from, to };
  const preview = useShoppingPreview(selection);
  const add = useAddNeeds();
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const needs = preview.data ?? [];
  const chosen =
    picked ??
    new Set(needs.filter((n) => n.status === 'need').map((n) => n.key));
  const toggle = (key: string) => {
    const next = new Set(chosen);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setPicked(next);
  };

  return (
    <Sheet label="Shop for these meals" onClose={onClose}>
      <h2 className="text-lg font-semibold">Shopping for these meals</h2>
      {preview.isPending ? (
        <p className="text-muted">Working out what you need…</p>
      ) : add.isSuccess ? (
        <div className="space-y-3">
          <p>
            Added {add.data.length} item{add.data.length === 1 ? '' : 's'} to
            the list.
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
      ) : !needs.length ? (
        <p className="text-muted">
          These meals don't need anything (or have no ingredients yet).
        </p>
      ) : (
        <>
          {GROUPS.map((g) => {
            const items = needs.filter((n) => n.status === g.status);
            if (!items.length) return null;
            return (
              <section key={g.status} aria-label={g.title}>
                <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
                  {g.title}
                </h3>
                {g.hint && <p className="text-xs text-muted">{g.hint}</p>}
                <ul className="mt-1">
                  {items.map((n) => {
                    const { amount, needed } = buyingAmount(
                      n.name,
                      n.quantity,
                      n.unit,
                    );
                    return (
                      <li key={n.key}>
                        <label className="flex cursor-pointer items-start gap-3 py-1.5">
                          <input
                            type="checkbox"
                            className="mt-1 h-4 w-4 accent-accent"
                            checked={chosen.has(n.key)}
                            onChange={() => toggle(n.key)}
                          />
                          <span>
                            {amount && (
                              <strong className="font-semibold">
                                {amount}{' '}
                              </strong>
                            )}
                            {n.name}
                            {needed && (
                              <span className="text-muted"> ({needed})</span>
                            )}
                            <span className="block text-xs text-muted">
                              {[
                                n.reason,
                                `for ${n.sources.map((s) => s.title).join(', ')}`,
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </span>
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
          <FormError
            message={add.error?.message ?? preview.error?.message ?? null}
          />
          <div className="flex gap-2">
            <Button
              variant="primary"
              className="flex-1"
              disabled={!chosen.size || add.isPending}
              onClick={() => add.mutate({ selection, include: [...chosen] })}
            >
              Add {chosen.size} to list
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
