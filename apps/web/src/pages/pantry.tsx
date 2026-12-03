import { type FormEvent, useState } from 'react';
import { BackLink } from '../components/back-link';
import { FormError } from '../components/auth-card';
import { formatQuantity } from '@opencook/domain';
import { usePantry, useRestock, useUpdatePantry } from '../lib/planner';
import { useAddToList } from '../lib/shopping';
import { Button, cardClass, cx, Input, Sheet } from '@opencook/ui';

/**
 * What the household keeps in: staples it always has (so the planner
 * doesn't add them every week), things running low, and what it's usually
 * bought by now.
 */
export function PantryPage() {
  const pantry = usePantry();
  const restock = useRestock();
  const update = useUpdatePantry();
  const addToList = useAddToList('ongoing');
  const [name, setName] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [staple, setStaple] = useState<{ itemId: string; name: string } | null>(
    null,
  );

  if (!pantry.data) return <p className="text-muted">Loading…</p>;
  const staples = pantry.data.items.filter((i) => i.staple);
  const low = pantry.data.items.filter((i) => i.status !== 'have');
  const suggested = pantry.data.suggestedStaples;

  const addStaple = (e: FormEvent) => {
    e.preventDefault();
    if (name.trim())
      update.mutate(
        { addStaples: [name.trim()] },
        { onSuccess: () => setName('') },
      );
  };

  return (
    <>
      <BackLink to="/list">Shopping list</BackLink>
      <h1 className="text-2xl font-semibold">Pantry</h1>

      {!!restock.data?.length && (
        <section
          className={cx(cardClass(), 'space-y-2')}
          aria-label="Usually bought by now"
        >
          <h2 className="font-semibold">Usually bought by now</h2>
          <ul className="divide-y divide-border">
            {restock.data.map((r) => (
              <li key={r.itemId} className="flex items-center gap-3 py-2">
                <span className="flex-1">
                  {r.name}
                  <span className="block text-xs text-muted">
                    Every {r.intervalDays} days; last bought {r.daysSince} days
                    ago
                  </span>
                </span>
                <Button
                  variant="secondary"
                  size="sm"

                  disabled={addToList.isPending}
                  onClick={() =>
                    addToList.mutate(
                      [
                        {
                          name: r.name,
                          itemId: r.itemId,
                          quantity: r.lastQuantity,
                          unit: r.lastUnit,
                        },
                      ],
                      { onSuccess: () => void restock.refetch() },
                    )
                  }
                >
                  Add {formatQuantity(r.lastQuantity, r.lastUnit)}
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {low.length > 0 && (
        <section
          className={cx(cardClass(), 'space-y-2')}
          aria-label="Running low"
        >
          <h2 className="font-semibold">Running low</h2>
          <ul className="divide-y divide-border">
            {low.map((i) => (
              <li key={i.itemId} className="flex items-center gap-3 py-2">
                <span className="flex-1">
                  {i.name}{' '}
                  <span className="text-xs text-muted">
                    {i.status === 'out' ? 'run out' : 'low'}
                  </span>
                </span>
                <Button
                  variant="link"
                  size="sm"

                  onClick={() =>
                    update.mutate({
                      status: [{ item: i.itemId, status: 'have' }],
                    })
                  }
                >
                  Got it
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className={cx(cardClass(), 'space-y-3')} aria-label="Staples">
        <h2 className="font-semibold">Staples you always have</h2>
        <p className="text-sm text-muted">
          When you shop for the week, these are put under “probably got” instead
          of on the list. Tap one when it's running low and it goes back on.
        </p>
        {staples.length > 0 && (
          <ul className="flex flex-wrap gap-2">
            {staples.map((s) => (
              <li key={s.itemId}>
                <button
                  type="button"
                  aria-haspopup="dialog"
                  className="rounded-full border border-border-strong px-3 py-1 text-sm"
                  onClick={() => setStaple(s)}
                >
                  {s.name}
                </button>
              </li>
            ))}
          </ul>
        )}
        <form onSubmit={addStaple} className="flex gap-2">
          <Input
            aria-label="Add a staple"
            placeholder="Add a staple, e.g. fish sauce"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <Button
            type="submit"
            variant="secondary"
            className="shrink-0"
            disabled={!name.trim()}
          >
            Add
          </Button>
        </form>
      </section>

      {staple && (
        <Sheet label={staple.name} onClose={() => setStaple(null)}>
          <h2 className="text-lg font-semibold">{staple.name}</h2>
          <div className="flex flex-col">
            <Button
              variant="tertiary"
              className="justify-start"
              onClick={() => {
                update.mutate({
                  status: [{ item: staple.itemId, status: 'low' }],
                });
                setStaple(null);
              }}
            >
              Running low
            </Button>
            <Button
              variant="tertiary"
              danger
              className="justify-start"
              onClick={() => {
                update.mutate({ removeStaples: [staple.itemId] });
                setStaple(null);
              }}
            >
              Not a staple
            </Button>
          </div>
        </Sheet>
      )}

      {suggested.length > 0 && (
        <section
          className={cx(cardClass(), 'space-y-3')}
          aria-label="Common staples"
        >
          <h2 className="font-semibold">Common staples</h2>
          <p className="text-sm text-muted">
            Tick the ones you always keep in.
          </p>
          <ul className="grid grid-cols-2 gap-1">
            {suggested.map((s) => (
              <li key={s.itemId}>
                <label className="flex items-center gap-2 py-1 text-sm">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-accent"
                    checked={picked.has(s.itemId)}
                    onChange={() =>
                      setPicked((p) => {
                        const next = new Set(p);
                        if (next.has(s.itemId)) next.delete(s.itemId);
                        else next.add(s.itemId);
                        return next;
                      })
                    }
                  />
                  {s.name}
                </label>
              </li>
            ))}
          </ul>
          <Button
            variant="primary"

            disabled={!picked.size || update.isPending}
            onClick={() =>
              update.mutate(
                { addStaples: [...picked] },
                { onSuccess: () => setPicked(new Set()) },
              )
            }
          >
            Save {picked.size || ''} staple{picked.size === 1 ? '' : 's'}
          </Button>
        </section>
      )}
      <FormError
        message={update.error?.message ?? addToList.error?.message ?? null}
      />
    </>
  );
}
