import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { formatQuantity } from '@opencook/domain';
import type { Regular } from '@opencook/schemas';
import { FormError } from '../components/auth-card';
import { formatAgo } from '../lib/format';
import { useRegulars } from '../lib/planner';
import { useAddToList, useLiveList, useShoppingList } from '../lib/shopping';
import { Button, buttonClass, cardClass, cx, Input } from '@opencook/ui';
import { listPath } from './list';

/**
 * Regulars: everything the household has bought, to put back on the list
 * in a tap, in the amount bought last time. What's about due comes first,
 * then what's bought most often.
 */
export function RegularsPage() {
  const { listId = 'ongoing' } = useParams();
  const regulars = useRegulars();
  const list = useShoppingList(listId);
  useLiveList(listId);
  const add = useAddToList(listId);
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState('');

  // Whatever changes the list (here, a partner, or a finished shop)
  // changes what's on it and what's been bought.
  const updated = list.dataUpdatedAt;
  useEffect(() => {
    void queryClient.invalidateQueries({ queryKey: ['regulars'] });
  }, [updated, queryClient]);

  const onList = new Set(
    (list.data?.items ?? []).map((i) => i.itemId).filter(Boolean),
  );
  const words = filter.trim().toLowerCase();
  const shown = (regulars.data ?? []).filter(
    (r) => !words || r.name.toLowerCase().includes(words),
  );

  return (
    <>
      <div className="flex items-center gap-2">
        <h1 className="text-2xl font-semibold">Regulars</h1>
        <Link
          to={listPath(listId)}
          className={cx(
            buttonClass({ variant: 'link', size: 'sm' }),
            'ml-auto',
          )}
        >
          Back to the list
        </Link>
      </div>
      <p className="text-sm text-muted">
        Everything you've bought. Add things back to the list in the amount you
        got last time.
      </p>
      {(regulars.data?.length ?? 0) > 6 && (
        <Input
          type="search"
          placeholder="Find something"
          aria-label="Find a regular"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      )}
      <FormError message={add.error?.message ?? null} />
      {regulars.isPending ? (
        <p className="text-muted">Loading…</p>
      ) : !regulars.data?.length ? (
        <div className={cx(cardClass(), 'text-center text-muted')}>
          <p>
            Nothing yet. Once you've finished a shop, what you bought shows up
            here.
          </p>
        </div>
      ) : (
        <ul
          aria-label="Regulars"
          className={cx(cardClass('none'), 'divide-y divide-border p-0')}
        >
          {shown.map((r) => (
            <RegularRow
              key={r.itemId}
              regular={r}
              onList={onList.has(r.itemId) || r.onList}
              onAdd={() =>
                add.mutate([
                  {
                    name: r.name,
                    itemId: r.itemId,
                    quantity: r.lastQuantity,
                    unit: r.lastUnit,
                  },
                ])
              }
            />
          ))}
          {shown.length === 0 && (
            <li className="px-4 py-3 text-muted">Nothing called that.</li>
          )}
        </ul>
      )}
    </>
  );
}

function RegularRow({
  regular: r,
  onList,
  onAdd,
}: {
  regular: Regular;
  onList: boolean;
  onAdd: () => void;
}) {
  const amount = formatQuantity(r.lastQuantity, r.lastUnit);
  const when = [
    `last ${formatAgo(r.lastBoughtAt)}`,
    r.intervalDays ? `about every ${r.intervalDays} days` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <li className="flex min-h-14 items-center gap-3 py-2.5 pl-4 pr-2">
      <span className="min-w-0 flex-1">
        <span className="block">
          {amount && <strong className="font-semibold">{amount} </strong>}
          {r.name}
          {r.due && !onList && (
            <span className="ml-2 rounded-full bg-accent-soft px-2 py-0.5 text-xs text-accent-text">
              Due
            </span>
          )}
        </span>
        <span className="block text-xs text-muted">{when}</span>
      </span>
      {onList ? (
        <span className="shrink-0 px-3 text-sm text-muted">On the list</span>
      ) : (
        <Button
          variant="secondary"
          size="sm"
          className="shrink-0"
          aria-label={`Add ${r.name} to the list`}
          onClick={onAdd}
        >
          + Add
        </Button>
      )}
    </li>
  );
}
