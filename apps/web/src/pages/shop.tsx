import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { groupByAisle } from '@opencook/domain';
import type { ListItem } from '@opencook/schemas';
import { EditItemButton, EditSheet, ItemText } from '../components/list-item';
import { ShopPicker } from '../components/shops';
import { SyncStatus } from '../components/sync-status';
import { useListChanges } from '../lib/list-sync';
import { useShopTicks } from '../lib/shop-ticks';
import { useLiveList, useShoppingList } from '../lib/shopping';
import { canKeepScreenOn, useWakeLock } from '../lib/wake-lock';
import { Button, buttonClass, cardClass, cx, Switch } from '@opencook/ui';
import { listPath } from './list';

/**
 * Shopping mode: the list as a checklist, by section in the order you walk
 * the shop. Ticks stay where they are (tap again to untick) and are kept on
 * this device; nothing counts as bought until the shop is finished, when
 * the ticked lines leave the list together. Partners' changes appear live.
 */
export function ShopPage() {
  const { listId = 'ongoing' } = useParams();
  const list = useShoppingList(listId);
  useLiveList(listId);
  const [screenOn, setScreenOn] = useState(true);
  useWakeLock(screenOn);
  const changes = useListChanges(listId);
  const navigate = useNavigate();
  const [editing, setEditing] = useState<ListItem | null>(null);
  const items = list.data?.items;
  const { ticked, toggle, clear } = useShopTicks(
    listId,
    items?.map((i) => i.id),
  );
  const inTrolley = new Set(ticked);

  const groups = useMemo(
    () =>
      groupByAisle(
        items ?? [],
        list.data?.aisleOrder,
        list.data?.sections.filter((s) => s.custom),
      ),
    [items, list.data],
  );
  const total = items?.length ?? 0;
  const got = items?.filter((i) => inTrolley.has(i.id)).length ?? 0;
  const back = listPath(listId);

  const finish = () => {
    // Sent once each, even offline; the list moves them to bought.
    for (const id of ticked) changes.check(id, true);
    clear();
    navigate(back, { state: { bought: got } });
  };

  if (list.isPending) return <p className="p-4 text-muted">Loading…</p>;
  if (list.error || !list.data)
    return <p className="p-4">This list doesn't exist.</p>;

  return (
    <div className="mx-auto flex min-h-svh max-w-2xl flex-col bg-bg">
      <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-border bg-bg px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <Link
          to={back}
          className={buttonClass({ variant: 'link', size: 'sm' })}
        >
          <span aria-hidden>‹</span> List
        </Link>
        <h1 className="flex-1 truncate text-center font-semibold">Shopping</h1>
        <span className="text-sm text-muted" aria-live="polite">
          {got} of {total}
        </span>
      </header>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border px-4 py-2 text-sm">
        {list.data.shops.length > 0 && <ShopPicker list={list.data} />}
        {canKeepScreenOn() && (
          <Switch
            className="ml-auto text-sm"
            checked={screenOn}
            onChange={(e) => setScreenOn(e.target.checked)}
          >
            Keep screen on
          </Switch>
        )}
      </div>

      <main className="flex-1 space-y-3 px-4 py-4">
        {total > 0 && got === total && (
          <div className={cx(cardClass(), 'space-y-1 text-center')}>
            <p className="text-4xl" aria-hidden>
              🛒
            </p>
            <h2 className="text-xl font-semibold">All done</h2>
            <p className="text-muted">Everything's in the trolley.</p>
          </div>
        )}
        {total === 0 ? (
          <div className={cx(cardClass(), 'text-center text-muted')}>
            <p>Nothing left on the list.</p>
          </div>
        ) : (
          <div className="space-y-3" role="group" aria-label="To get">
            {groups.map((g) => (
              <section
                key={g.category}
                className={cx(cardClass('none'), 'p-0')}
                aria-label={g.name}
              >
                <h2 className="border-b border-border px-4 py-2 text-xs font-semibold uppercase tracking-wide text-muted">
                  {g.name}
                </h2>
                <ul className="divide-y divide-border">
                  {g.items.map((item) => {
                    const on = inTrolley.has(item.id);
                    return (
                      <li key={item.id} className="flex items-stretch">
                        {/* The whole line ticks it: easy with a basket in hand. */}
                        <label
                          className={cx(
                            'flex min-h-14 min-w-0 flex-1 cursor-pointer items-center gap-3 py-3 pl-4 text-lg active:bg-accent-soft',
                            on && 'text-muted',
                          )}
                        >
                          <input
                            type="checkbox"
                            className="h-6 w-6 shrink-0 accent-accent"
                            aria-label={`Got ${item.name}`}
                            checked={on}
                            onChange={(e) => toggle(item.id, e.target.checked)}
                          />
                          <span
                            className={cx('min-w-0 flex-1', on && 'opacity-60')}
                          >
                            <ItemText item={item} />
                          </span>
                        </label>
                        <EditItemButton
                          item={item}
                          onEdit={() => setEditing(item)}
                        />
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        )}
      </main>

      <footer className="sticky bottom-0 space-y-2 border-t border-border bg-bg px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <SyncStatus />
        <Button
          variant="primary"
          className="w-full"
          disabled={got === 0}
          onClick={finish}
        >
          Finish shop{got > 0 ? ` (${got})` : ''}
        </Button>
        {got > 0 && got < total && (
          <p className="text-center text-xs text-muted">
            Anything not ticked stays on the list.
          </p>
        )}
      </footer>

      {editing && (
        <EditSheet
          listId={listId}
          item={editing}
          sections={list.data.sections}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}
