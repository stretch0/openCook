import { type FormEvent, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  formatQuantity,
  groupByAisle,
  parseIngredientLine,
} from '@opencook/domain';
import type { AddedListItem, ListItem, Section } from '@opencook/schemas';
import { FormError } from '../components/auth-card';
import { SectionOrderSheet, ShopPicker, ShopsSheet } from '../components/shops';
import { SyncStatus } from '../components/sync-status';
import { formatAgo } from '../lib/format';
import { useListChanges } from '../lib/list-sync';
import { useItemSuggestions } from '../lib/recipes';
import {
  useAddToList,
  useCreateList,
  useDeleteList,
  useLists,
  useLiveList,
  useMergeItems,
  useShoppingList,
} from '../lib/shopping';
import { useRestock } from '../lib/planner';
import {
  Button,
  buttonClass,
  cardClass,
  cx,
  Input,
  Label,
  Select,
} from '@opencook/ui';

/**
 * The household's shopping list: add things, tick them off in the shop.
 * Changes from anyone else in the household appear live.
 */
export function ListPage() {
  const { listId = 'ongoing' } = useParams();
  const list = useShoppingList(listId);
  useLiveList(listId);
  const [editing, setEditing] = useState<ListItem | null>(null);
  const [showBought, setShowBought] = useState(false);
  const [ordering, setOrdering] = useState(false);
  const changes = useListChanges(listId);
  const [editingShops, setEditingShops] = useState(false);

  if (list.isPending) return <p className="text-muted">Loading…</p>;
  if (list.error || !list.data) return <p>This list doesn't exist.</p>;
  const data = list.data;
  const groups = groupByAisle(
    data.items,
    data.aisleOrder,
    data.sections.filter((s) => s.custom),
  );

  return (
    <>
      <ListSwitcher current={data.id} kind={data.kind} name={data.name} />
      <SyncStatus />
      <AddBox listId={listId} />
      {data.items.length > 0 && (
        <div className="flex gap-2">
          <Link
            to={listId === 'ongoing' ? '/list/shop' : `/list/${listId}/shop`}
            className={cx(buttonClass({ variant: 'primary' }), 'flex-1')}
          >
            Start shopping
          </Link>
          <Button
            variant="secondary"

            onClick={() => setOrdering(true)}
          >
            Section order
          </Button>
        </div>
      )}
      {(data.items.length > 0 || data.shops.length > 0) && (
        <div className="flex items-center gap-2 text-sm">
          {data.shops.length > 0 && <ShopPicker list={data} />}
          <Button
            variant="link"
            className="ml-auto"
            onClick={() => setEditingShops(true)}
          >
            {data.shops.length > 0 ? 'Edit shops' : 'Add a shop'}
          </Button>
        </div>
      )}
      {data.kind === 'ongoing' && <RestockBanner />}

      {data.items.length === 0 ? (
        <div className={cx(cardClass(), 'text-center text-muted')}>
          <p className="text-4xl" aria-hidden>
            🛒
          </p>
          <p className="mt-2">
            Nothing to buy. Add something above, or add a recipe's ingredients
            from its page.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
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
                {g.items.map((item) => (
                  <ListRow
                    key={item.id}
                    item={item}
                    onToggle={() => changes.check(item.id, true)}
                    onEdit={() => setEditing(item)}
                  />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      {data.recentlyBought.length > 0 && (
        <section className="space-y-2">
          <Button
            variant="tertiary"
            size="sm"

            aria-expanded={showBought}
            onClick={() => setShowBought((v) => !v)}
          >
            {showBought ? '▾' : '▸'} Recently bought (
            {data.recentlyBought.length})
          </Button>
          {showBought && (
            <ul className={cx(cardClass('none'), 'divide-y divide-border p-0')}>
              {data.recentlyBought.map((item) => (
                <li key={item.id} className="flex items-center gap-3 px-4 py-2">
                  <span className="flex-1 text-muted line-through">
                    {amountOf(item)} {item.name}
                  </span>
                  <span className="text-xs text-faint">
                    {item.checkedAt ? formatAgo(item.checkedAt) : ''}
                  </span>
                  <Button
                    variant="link"
                    size="sm"

                    onClick={() => changes.check(item.id, false)}
                  >
                    Put back
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {ordering && (
        <SectionOrderSheet
          order={data.aisleOrder}
          sections={data.sections}
          shop={data.shop}
          onClose={() => setOrdering(false)}
        />
      )}
      {editingShops && (
        <ShopsSheet shops={data.shops} onClose={() => setEditingShops(false)} />
      )}
      {editing && (
        <EditSheet
          listId={listId}
          item={editing}
          sections={data.sections}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}

/** "You usually buy milk every 6 days; it's been 7." */
function RestockBanner() {
  const restock = useRestock();
  const add = useAddToList('ongoing');
  const due = restock.data ?? [];
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      {due.slice(0, 3).map((r) => (
        <button
          key={r.itemId}
          type="button"
          className="rounded-full border border-dashed border-accent px-3 py-1 text-accent-text"
          title={`Usually every ${r.intervalDays} days; it's been ${r.daysSince}`}
          onClick={() =>
            add.mutate(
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
          + {r.name}
          <span className="text-xs text-muted"> · {r.daysSince}d since</span>
        </button>
      ))}
      <Link
        to="/pantry"
        className={cx(buttonClass({ variant: 'link' }), 'ml-auto')}
      >
        {due.length > 3 ? `${due.length - 3} more running low · ` : ''}Pantry
      </Link>
    </div>
  );
}

function amountOf(item: ListItem) {
  return formatQuantity(item.quantity, item.unit);
}

function ListRow({
  item,
  onToggle,
  onEdit,
}: {
  item: ListItem;
  onToggle: () => void;
  onEdit: () => void;
}) {
  const amount = amountOf(item);
  return (
    <li className="flex items-center gap-3 px-4 py-2.5">
      <input
        type="checkbox"
        className="h-6 w-6 shrink-0 accent-accent"
        aria-label={`Bought ${item.name}`}
        checked={false}
        onChange={onToggle}
      />
      <button
        type="button"
        className="min-w-0 flex-1 text-left"
        onClick={onEdit}
      >
        <span className="block">
          {amount && <strong className="font-semibold">{amount} </strong>}
          {item.name}
          {item.note && <span className="text-muted"> · {item.note}</span>}
        </span>
        {item.sources.length > 0 && (
          <span className="block truncate text-xs text-muted">
            for {item.sources.map((s) => s.title).join(', ')}
          </span>
        )}
      </button>
    </li>
  );
}

function AddBox({ listId }: { listId: string }) {
  const [text, setText] = useState('');
  const changes = useListChanges(listId);
  const [error, setError] = useState<string | null>(null);
  const merge = useMergeItems(listId);
  const suggestions = useItemSuggestions(text);
  const [didYouMean, setDidYouMean] = useState<AddedListItem | null>(null);

  const submit = (value: string) => {
    const entry = value.trim();
    if (!entry) return;
    // Clear straight away so the next thing can be typed while this saves.
    setText('');
    setError(null);
    // Shows at once and is kept until it reaches the server, even offline.
    changes.add(entry).then(
      (results) => {
        const result = results?.[0];
        setDidYouMean(
          result?.match === 'new' && result.suggestions.length ? result : null,
        );
      },
      // The server refused it: put it back, unless something new was typed.
      (e: unknown) => {
        setText((t) => t || entry);
        setError(e instanceof Error ? e.message : "That couldn't be added.");
      },
    );
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    submit(text);
  };

  const typed = text.trim().toLowerCase();
  const options = (suggestions.data ?? [])
    .filter((s) => s.name.toLowerCase() !== typed)
    .slice(0, 5);

  return (
    <div className="space-y-2">
      <form onSubmit={onSubmit} className="flex gap-2">
        <Input
          placeholder="Add something: 2 x milk, 500 g mince…"
          aria-label="Add to list"
          value={text}
          onChange={(e) => setText(e.target.value)}
          autoComplete="off"
        />
        <Button
          type="submit"
          variant="primary"
          className="shrink-0"
          disabled={!text.trim()}
        >
          Add
        </Button>
      </form>
      {text.trim().length >= 2 && options.length > 0 && (
        <div className="flex flex-wrap gap-2" aria-label="Suggestions">
          {options.map((s) => (
            <button
              key={s.id}
              type="button"
              className="rounded-full border border-border-strong px-3 py-1 text-sm"
              onClick={() => submit(withAmount(text, s.name))}
            >
              {s.name}
            </button>
          ))}
        </div>
      )}
      {didYouMean && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-accent-soft px-3 py-2 text-sm">
          <span>
            Added “{didYouMean.listItem.name}”. Did you mean{' '}
            {didYouMean.suggestions.slice(0, 2).map((s, i) => (
              <span key={s.id}>
                {i > 0 && ' or '}
                <Button
                  variant="link"
                  className="underline"
                  onClick={() =>
                    merge.mutate(
                      {
                        from: didYouMean.listItem.itemId as string,
                        into: s.id,
                      },
                      { onSuccess: () => setDidYouMean(null) },
                    )
                  }
                >
                  {s.name}
                </Button>
              </span>
            ))}
            ?
          </span>
          <Button
            variant="link"
            className="ml-auto"
            onClick={() => setDidYouMean(null)}
          >
            No, keep it
          </Button>
        </div>
      )}
      <FormError message={error ?? merge.error?.message ?? null} />
    </div>
  );
}

/** Picking "milk" after typing "2 mil" keeps the amount: "2 milk". */
function withAmount(typed: string, name: string) {
  const amount = typed.match(/^\s*([\d.,/½¼¾⅓⅔]+(?: ?x)?)\s/)?.[1];
  return amount ? `${amount} ${name}` : name;
}

function EditSheet({
  listId,
  item,
  sections,
  onClose,
}: {
  listId: string;
  item: ListItem;
  sections: Section[];
  onClose: () => void;
}) {
  const changes = useListChanges(listId);
  const [name, setName] = useState(item.name);
  const [amount, setAmount] = useState(amountOf(item));
  const [note, setNote] = useState(item.note ?? '');
  const [category, setCategory] = useState(item.category);

  const onSave = (e: FormEvent) => {
    e.preventDefault();
    const parsed = parseAmount(amount);
    // Saved at once; sent when there's a connection.
    changes.update(item.id, {
      name: name.trim() || item.name,
      ...(parsed ?? {}),
      note: note.trim() || null,
      ...(category !== item.category && item.itemId ? { category } : {}),
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center bg-scrim sm:items-center"
      onClick={onClose}
    >
      <form
        onSubmit={onSave}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md space-y-3 rounded-t-2xl bg-surface p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:rounded-2xl"
        aria-label={`Edit ${item.name}`}
      >
        <h2 className="text-lg font-semibold">{item.name}</h2>
        <div>
          <Label htmlFor="edit-name">Name</Label>
          <Input
            id="edit-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <Label htmlFor="edit-amount">Amount</Label>
            <Input
              id="edit-amount"
              value={amount}
              placeholder="e.g. 2, 500 g"
              onChange={(e) => setAmount(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="edit-aisle">Section</Label>
            <Select
              id="edit-aisle"
              value={category}
              disabled={!item.itemId}
              onChange={(e) => setCategory(e.target.value)}
            >
              {sections.map(({ key: k, name: v }) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
          </div>
        </div>
        <div>
          <Label htmlFor="edit-note">Note</Label>
          <Input
            id="edit-note"
            value={note}
            placeholder="Brand, size…"
            onChange={(e) => setNote(e.target.value)}
          />
        </div>
        {item.sources.length > 0 && (
          <p className="text-sm text-muted">
            For{' '}
            {item.sources.map((s, i) => (
              <span key={s.recipeId}>
                {i > 0 && ', '}
                <Link
                  className={buttonClass({ variant: 'link' })}
                  to={`/recipes/${s.recipeId}`}
                >
                  {s.title}
                </Link>
                {s.servings ? ` (serves ${s.servings})` : ''}
              </span>
            ))}
          </p>
        )}
        <div className="flex gap-2">
          <Button type="submit" variant="primary" className="flex-1">
            Save
          </Button>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
        </div>
        <Button
          variant="link"
          size="sm"
          danger
          className="w-full justify-center"
          onClick={() => {
            changes.remove(item.id);
            onClose();
          }}
        >
          Remove from list
        </Button>
      </form>
    </div>
  );
}

/**
 * Reads the amount box with the ingredient parser ("1 ½ cups", "500g", "2").
 * Empty clears the amount; anything unreadable leaves it as it was.
 */
function parseAmount(
  text: string,
): { quantity: number | null; unit: string | null } | undefined {
  const t = text.trim();
  if (!t) return { quantity: null, unit: null };
  const p = parseIngredientLine(`${t} x`);
  return p.quantity === null
    ? undefined
    : { quantity: p.quantity, unit: p.unit };
}

function ListSwitcher({
  current,
  kind,
  name,
}: {
  current: string;
  kind: string;
  name: string;
}) {
  const lists = useLists();
  const navigate = useNavigate();
  const create = useCreateList();
  const remove = useDeleteList();
  const others = lists.data ?? [];

  return (
    <div className="flex flex-wrap items-center gap-2">
      <h1 className="mr-auto text-2xl font-semibold">{name}</h1>
      {others.length > 1 && (
        <Select
          className="w-auto py-1.5 text-sm"
          aria-label="Switch list"
          value={current}
          onChange={(e) => {
            const l = others.find((x) => x.id === e.target.value);
            navigate(
              l?.kind === 'ongoing' ? '/list' : `/list/${e.target.value}`,
            );
          }}
        >
          {others.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name} ({l.remaining})
            </option>
          ))}
        </Select>
      )}
      <Button
        variant="link"
        size="sm"

        onClick={() => {
          const listName = window.prompt(
            'Name for the new list (e.g. BBQ Saturday)',
          );
          if (listName?.trim()) {
            create.mutate(listName.trim(), {
              onSuccess: (l) => navigate(`/list/${l.id}`),
            });
          }
        }}
      >
        New list
      </Button>
      {kind === 'named' && (
        <Button
          variant="link"
          size="sm"
          danger

          onClick={() => {
            if (window.confirm(`Delete “${name}”?`)) {
              remove.mutate(current, { onSuccess: () => navigate('/list') });
            }
          }}
        >
          Delete list
        </Button>
      )}
    </div>
  );
}
