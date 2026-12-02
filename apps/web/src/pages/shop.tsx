import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { buyingAmount, groupByAisle } from '@opencook/domain';
import type { ListItem } from '@opencook/schemas';
import { ShopPicker } from '../components/shops';
import { SyncStatus } from '../components/sync-status';
import { useListChanges } from '../lib/list-sync';
import { useLiveList, useShoppingList } from '../lib/shopping';
import { useWakeLock } from '../lib/wake-lock';
import { Button, buttonClass, cardClass, cx } from '@opencook/ui';

/**
 * Shopping mode: the whole list in one scroll, by section in the order you
 * walk the shop, with big targets and the screen kept on. Tick things as
 * they go in the trolley; skip anything by scrolling past. What you've
 * picked up stays at the bottom so you can put it back. Partners' changes
 * appear live.
 */
export function ShopPage() {
  const { listId = 'ongoing' } = useParams();
  const list = useShoppingList(listId);
  useLiveList(listId);
  useWakeLock();
  const changes = useListChanges(listId);
  // Picked up this trip, newest first.
  const [trolley, setTrolley] = useState<ListItem[]>([]);

  const groups = useMemo(
    () =>
      groupByAisle(
        list.data?.items ?? [],
        list.data?.aisleOrder,
        list.data?.sections.filter((s) => s.custom),
      ),
    [list.data],
  );
  const left = list.data?.items.length ?? 0;

  const back = listId === 'ongoing' ? '/list' : `/list/${listId}`;
  const tick = (item: ListItem) => {
    setTrolley((t) => [item, ...t.filter((i) => i.id !== item.id)]);
    changes.check(item.id, true);
  };
  const putBack = (item: ListItem) => {
    setTrolley((t) => t.filter((i) => i.id !== item.id));
    changes.check(item.id, false);
  };

  if (list.isPending) return <p className="p-4 text-muted">Loading…</p>;

  return (
    <div className="mx-auto flex min-h-svh max-w-2xl flex-col bg-bg">
      <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-border bg-bg px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <Link
          to={back}
          className={buttonClass({ variant: 'link', size: 'sm' })}
        >
          <span aria-hidden>✕</span> Done
        </Link>
        <h1 className="flex-1 truncate text-center font-semibold">
          {list.data?.name}
        </h1>
        <span className="text-sm text-muted" aria-live="polite">
          {left} left
        </span>
      </header>

      {list.data && list.data.shops.length > 0 && (
        <ShopPicker
          list={list.data}
          className="border-b border-border px-4 py-2"
        />
      )}

      <main className="flex-1 space-y-6 px-4 py-4">
        {groups.length === 0 ? (
          <div className="mt-16 space-y-4 text-center">
            <div className="text-6xl" aria-hidden>
              🛒
            </div>
            <h2 className="text-2xl font-semibold">All done</h2>
            <p className="text-muted">Everything's in the trolley.</p>
            <Link to={back} className={buttonClass({ variant: 'primary' })}>
              Back to the list
            </Link>
          </div>
        ) : (
          groups.map((section) => (
            <section
              key={section.category}
              aria-label={section.name}
              className="space-y-2"
            >
              <h2 className="sticky top-[calc(3.5rem+env(safe-area-inset-top))] z-10 -mx-4 bg-bg/95 px-4 py-1 text-xl font-semibold backdrop-blur">
                {section.name}{' '}
                <span className="text-base font-normal text-muted">
                  {section.items.length}
                </span>
              </h2>
              <ul className={cx(cardClass('none'), 'divide-y divide-border')}>
                {section.items.map((item) => (
                  <li key={item.id}>
                    <ShopItem item={item} onTick={() => tick(item)} />
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}

        {trolley.length > 0 && (
          <section aria-label="In the trolley" className="space-y-2">
            <h2 className="text-xl font-semibold">
              In the trolley{' '}
              <span className="text-base font-normal text-muted">
                {trolley.length}
              </span>
            </h2>
            <ul className={cx(cardClass('none'), 'divide-y divide-border')}>
              {trolley.map((item) => (
                <li key={item.id} className="flex items-center gap-3 px-4 py-2">
                  <span className="flex-1 text-muted line-through">
                    {buyingAmount(item.name, item.quantity, item.unit).amount}{' '}
                    {item.name}
                  </span>
                  <Button
                    variant="link"
                    size="sm"
                    aria-label={`Put back ${item.name}`}
                    onClick={() => putBack(item)}
                  >
                    Put back
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>

      <footer className="border-t border-border px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <SyncStatus />
      </footer>
    </div>
  );
}

function ShopItem({ item, onTick }: { item: ListItem; onTick: () => void }) {
  const { amount, needed } = buyingAmount(item.name, item.quantity, item.unit);
  return (
    <button
      type="button"
      onClick={onTick}
      className="flex min-h-14 w-full items-center gap-4 px-4 py-3 text-left text-lg active:bg-accent-soft"
    >
      {/* Named "Got 2 Milk": what it does, then what's on screen, so voice
          control users can say what they see. */}
      <span className="sr-only">Got </span>
      <span
        className="h-7 w-7 shrink-0 rounded-lg border-2 border-border-strong"
        aria-hidden
      />
      <span className="min-w-0 flex-1">
        {amount && <strong className="font-semibold">{amount} </strong>}
        {item.name}
        {needed && <span className="text-muted"> ({needed})</span>}
        {item.note && (
          <span className="block text-sm text-muted">{item.note}</span>
        )}
      </span>
    </button>
  );
}
