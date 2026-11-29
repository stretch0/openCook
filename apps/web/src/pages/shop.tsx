import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  aisleOrder,
  aisleRank,
  formatQuantity,
  groupByAisle,
} from '@opencook/domain';
import type { ListItem } from '@opencook/schemas';
import { ShopPicker } from '../components/shops';
import { SyncStatus } from '../components/sync-status';
import { useListChanges } from '../lib/list-sync';
import { useLiveList, useShoppingList } from '../lib/shopping';
import { useWakeLock } from '../lib/wake-lock';

/**
 * Shopping mode: the list one section of the shop at a time, in the
 * household's order, with big targets and the screen kept on. Tick things
 * as they go in the trolley; partners' changes appear live.
 */
export function ShopPage() {
  const { listId = 'ongoing' } = useParams();
  const list = useShoppingList(listId);
  useLiveList(listId);
  useWakeLock();
  const changes = useListChanges(listId);
  const [current, setCurrent] = useState<string | null>(null);
  const [lastTicked, setLastTicked] = useState<ListItem | null>(null);

  const groups = useMemo(
    () =>
      groupByAisle(
        list.data?.items ?? [],
        list.data?.aisleOrder,
        list.data?.sections.filter((s) => s.custom),
      ),
    [list.data],
  );
  // Stay on a section until it's empty; then the next one in the shop's
  // order comes up (not the first, in case earlier ones were skipped).
  const order = aisleOrder(
    list.data?.aisleOrder,
    list.data?.sections.filter((s) => s.custom).map((s) => s.key),
  );
  const section =
    groups.find((g) => g.category === current) ??
    (current
      ? groups.find(
          (g) => aisleRank(g.category, order) > aisleRank(current, order),
        )
      : undefined) ??
    groups[0];
  const index = section ? groups.indexOf(section) : -1;
  const next = index >= 0 ? groups[index + 1] : undefined;

  const back = listId === 'ongoing' ? '/list' : `/list/${listId}`;
  const tick = (item: ListItem) => {
    setLastTicked(item);
    changes.check(item.id, true);
  };

  if (list.isPending) return <p className="p-4 text-stone-500">Loading…</p>;

  return (
    <div className="mx-auto flex min-h-svh max-w-2xl flex-col bg-stone-50 dark:bg-stone-950">
      <header className="flex items-center gap-3 border-b border-stone-200 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] dark:border-stone-800">
        <Link
          to={back}
          className="text-sm text-brand-600"
          aria-label="Leave shopping mode"
        >
          ✕ Done
        </Link>
        <h1 className="flex-1 truncate text-center font-semibold">
          {list.data?.name}
        </h1>
        <span className="text-sm text-stone-500" aria-live="polite">
          {list.data?.items.length ?? 0} left
        </span>
      </header>

      {list.data && list.data.shops.length > 0 && (
        <ShopPicker
          list={list.data}
          className="border-b border-stone-200 px-4 py-2 dark:border-stone-800"
        />
      )}

      {groups.length > 0 && (
        <nav
          className="flex gap-2 overflow-x-auto border-b border-stone-200 px-4 py-2 dark:border-stone-800"
          aria-label="Sections"
        >
          {groups.map((g) => (
            <button
              key={g.category}
              type="button"
              aria-current={g === section ? 'true' : undefined}
              onClick={() => setCurrent(g.category)}
              className={`shrink-0 rounded-full px-3 py-1 text-sm ${
                g === section
                  ? 'bg-brand-600 text-white'
                  : 'bg-stone-100 text-stone-600 dark:bg-stone-800 dark:text-stone-300'
              }`}
            >
              {g.name} · {g.items.length}
            </button>
          ))}
        </nav>
      )}

      <main className="flex-1 px-4 py-4">
        {!section ? (
          <div className="mt-16 space-y-4 text-center">
            <div className="text-6xl" aria-hidden>
              🛒
            </div>
            <h2 className="text-2xl font-semibold">All done</h2>
            <p className="text-stone-500">Everything's in the trolley.</p>
            <Link to={back} className="btn-primary">
              Back to the list
            </Link>
          </div>
        ) : (
          <section aria-label={section.name} className="space-y-3">
            <h2 className="text-2xl font-semibold">
              {section.name}{' '}
              <span className="text-base font-normal text-stone-500">
                {section.items.length} left
              </span>
            </h2>
            <ul className="space-y-2">
              {section.items.map((item) => {
                const amount = formatQuantity(item.quantity, item.unit);
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => tick(item)}
                      className="card flex w-full items-center gap-4 p-4 text-left text-lg active:bg-brand-50 dark:active:bg-brand-500/10"
                      aria-label={`Got ${item.name}`}
                    >
                      <span
                        className="h-7 w-7 shrink-0 rounded-lg border-2 border-stone-400"
                        aria-hidden
                      />
                      <span className="min-w-0 flex-1">
                        {amount && (
                          <strong className="font-semibold">{amount} </strong>
                        )}
                        {item.name}
                        {item.note && (
                          <span className="block text-sm text-stone-500">
                            {item.note}
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </main>

      <footer className="space-y-2 border-t border-stone-200 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] dark:border-stone-800">
        <SyncStatus />
        {lastTicked && (
          <div
            className="flex items-center justify-between text-sm"
            role="status"
          >
            <span className="text-stone-500">Got {lastTicked.name}</span>
            <button
              type="button"
              className="font-medium text-brand-600"
              onClick={() => {
                changes.check(lastTicked.id, false);
                setLastTicked(null);
              }}
            >
              Undo
            </button>
          </div>
        )}
        {section && next && (
          <button
            type="button"
            className="btn-secondary w-full py-3"
            onClick={() => setCurrent(next.category)}
          >
            Next: {next.name} ›
          </button>
        )}
      </footer>
    </div>
  );
}
