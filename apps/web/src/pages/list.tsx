import { type FormEvent, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  buyingAmount,
  formatQuantity,
  groupByAisle,
  inTrolley,
  parseIngredientLine,
} from '@opencook/domain';
import type { AddedListItem, ListItem, Section } from '@opencook/schemas';
import { FormError } from '../components/auth-card';
import { SectionOrderSheet, ShopPicker, ShopsSheet } from '../components/shops';
import { InviteSheet, SharedWith } from '../components/invite-sheet';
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
import { canKeepScreenOn, useWakeLock } from '../lib/wake-lock';
import {
  Button,
  buttonClass,
  cardClass,
  cx,
  Icon,
  Input,
  Label,
  Select,
  Sheet,
  Switch,
} from '@opencook/ui';

/**
 * The household's shopping list, and what you shop from: add things, then in
 * the shop tap a line to put it in the trolley. Sections follow the walk round
 * the shop picked. Changes from anyone else in the household appear live.
 */
export function ListPage() {
  const { listId = 'ongoing' } = useParams();
  const list = useShoppingList(listId);
  useLiveList(listId);
  const [editing, setEditing] = useState<ListItem | null>(null);
  const [showBought, setShowBought] = useState(false);
  const [ordering, setOrdering] = useState(false);
  const [menu, setMenu] = useState(false);
  const [inviting, setInviting] = useState(false);
  const changes = useListChanges(listId);
  const [editingShops, setEditingShops] = useState(false);
  const [screenOn, setScreenOn] = useState(false);
  useWakeLock(screenOn);
  const navigate = useNavigate();
  const create = useCreateList();
  const remove = useDeleteList();

  if (list.isPending) return <p className="text-muted">Loading…</p>;
  if (list.error || !list.data) return <p>This list doesn't exist.</p>;
  const data = list.data;
  const groups = groupByAisle(
    data.items,
    data.aisleOrder,
    data.sections.filter((s) => s.custom),
  );
  const now = new Date();
  const trolley = data.recentlyBought.filter((i) =>
    inTrolley(i.checkedAt, now),
  );
  const earlier = data.recentlyBought.filter(
    (i) => !inTrolley(i.checkedAt, now),
  );

  const menuItems: { label: string; run: () => void; danger?: boolean }[] = [
    {
      label: 'New list',
      run: () => {
        const listName = window.prompt(
          'Name for the new list (e.g. BBQ Saturday)',
        );
        if (listName?.trim()) {
          create.mutate(listName.trim(), {
            onSuccess: (l) => navigate(`/list/${l.id}`),
          });
        }
      },
    },
    { label: 'Section order', run: () => setOrdering(true) },
    {
      label: data.shops.length > 0 ? 'Edit shops' : 'Add a shop',
      run: () => setEditingShops(true),
    },
    { label: 'Pantry', run: () => navigate('/pantry') },
    { label: 'Share this list', run: () => setInviting(true) },
    ...(data.kind === 'named'
      ? [
          {
            label: 'Delete list',
            danger: true,
            run: () => {
              if (window.confirm(`Delete “${data.name}”?`)) {
                remove.mutate(data.id, {
                  onSuccess: () => navigate('/list'),
                });
              }
            },
          },
        ]
      : []),
  ];

  return (
    <>
      <div className="flex items-center gap-2">
        <ListSwitcher current={data.id} name={data.name} />
        <Button
          variant="secondary"
          size="sm"
          className="ml-auto"
          aria-haspopup="dialog"
          aria-label="List options"
          onClick={() => setMenu(true)}
        >
          <Icon name="more" className="h-5 w-5" />
        </Button>
      </div>
      <SharedWith what="list" />
      <SyncStatus />
      <AddBox listId={listId} />
      {(data.items.length > 0 || data.shops.length > 0) && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          {data.shops.length > 0 && <ShopPicker list={data} />}
          {canKeepScreenOn() && data.items.length > 0 && (
            <Switch
              className="ml-auto text-sm"
              checked={screenOn}
              onChange={(e) => setScreenOn(e.target.checked)}
            >
              Keep screen on
            </Switch>
          )}
        </div>
      )}
      {data.kind === 'ongoing' && <RestockBanner />}

      {data.items.length === 0 ? (
        trolley.length > 0 ? (
          <div className={cx(cardClass(), 'space-y-1 text-center')}>
            <p className="text-4xl" aria-hidden>
              🛒
            </p>
            <h2 className="text-xl font-semibold">All done</h2>
            <p className="text-muted">Everything's in the trolley.</p>
          </div>
        ) : (
          <div className={cx(cardClass(), 'text-center text-muted')}>
            <p className="text-4xl" aria-hidden>
              🛒
            </p>
            <p className="mt-2">
              Nothing to buy. Add something above, or add a recipe's ingredients
              from its page.
            </p>
          </div>
        )
      ) : (
        <div className="space-y-3" aria-label="To get" role="group">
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

      {trolley.length > 0 && (
        <section aria-label="In the trolley" className="space-y-2">
          <h2 className="text-sm font-semibold text-muted">
            In the trolley ({trolley.length})
          </h2>
          <ul className={cx(cardClass('none'), 'divide-y divide-border p-0')}>
            {trolley.map((item) => (
              <BoughtRow
                key={item.id}
                item={item}
                action="Undo"
                onPutBack={() => changes.check(item.id, false)}
              />
            ))}
          </ul>
        </section>
      )}

      {earlier.length > 0 && (
        <section className="space-y-2">
          <Button
            variant="tertiary"
            size="sm"
            aria-expanded={showBought}
            onClick={() => setShowBought((v) => !v)}
          >
            {showBought ? '▾' : '▸'} Recently bought ({earlier.length})
          </Button>
          {showBought && (
            <ul className={cx(cardClass('none'), 'divide-y divide-border p-0')}>
              {earlier.map((item) => (
                <BoughtRow
                  key={item.id}
                  item={item}
                  action="Put back"
                  when={item.checkedAt ? formatAgo(item.checkedAt) : ''}
                  onPutBack={() => changes.check(item.id, false)}
                />
              ))}
            </ul>
          )}
        </section>
      )}

      {menu && (
        <Sheet label="List options" onClose={() => setMenu(false)}>
          <div className="flex flex-col">
            {menuItems.map((item) => (
              <Button
                key={item.label}
                variant="tertiary"
                danger={item.danger}
                className="justify-start"
                onClick={() => {
                  setMenu(false);
                  item.run();
                }}
              >
                {item.label}
              </Button>
            ))}
          </div>
        </Sheet>
      )}
      {inviting && <InviteSheet onClose={() => setInviting(false)} />}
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

function BoughtRow({
  item,
  action,
  when,
  onPutBack,
}: {
  item: ListItem;
  action: string;
  when?: string;
  onPutBack: () => void;
}) {
  return (
    <li className="flex items-center gap-3 px-4 py-2">
      <span className="flex-1 text-muted line-through">
        {buyingAmount(item.name, item.quantity, item.unit).amount} {item.name}
      </span>
      {when && <span className="text-xs text-muted">{when}</span>}
      <Button
        variant="link"
        size="sm"
        aria-label={`Put back ${item.name}`}
        onClick={onPutBack}
      >
        {action}
      </Button>
    </li>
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
      {due.length > 3 && (
        <Link
          to="/pantry"
          className={cx(buttonClass({ variant: 'link' }), 'ml-auto')}
        >
          {due.length - 3} more running low
        </Link>
      )}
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
  const { amount, needed } = buyingAmount(item.name, item.quantity, item.unit);
  return (
    <li className="flex items-stretch">
      {/* The whole line ticks it off: easy to hit with a basket in hand. */}
      <label className="flex min-h-12 min-w-0 flex-1 cursor-pointer items-center gap-3 py-2.5 pl-4 active:bg-accent-soft">
        <input
          type="checkbox"
          className="h-6 w-6 shrink-0 accent-accent"
          aria-label={`Bought ${item.name}`}
          checked={false}
          onChange={onToggle}
        />
        <span className="min-w-0 flex-1">
          <span className="block">
            {amount && <strong className="font-semibold">{amount} </strong>}
            {item.name}
            {needed && <span className="text-muted"> ({needed})</span>}
            {item.note && <span className="text-muted"> · {item.note}</span>}
          </span>
          {item.sources.length > 0 && (
            <span className="block truncate text-xs text-muted">
              for {item.sources.map((s) => s.title).join(', ')}
            </span>
          )}
        </span>
      </label>
      <button
        type="button"
        className="shrink-0 px-4 text-sm text-muted hover:text-text"
        aria-label={`Edit ${item.name}`}
        onClick={onEdit}
      >
        Edit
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
    <Sheet label={`Edit ${item.name}`} onClose={onClose}>
      <form onSubmit={onSave} className="space-y-3">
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
    </Sheet>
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

function ListSwitcher({ current, name }: { current: string; name: string }) {
  const lists = useLists();
  const navigate = useNavigate();
  const others = lists.data ?? [];

  return (
    <div className="flex min-w-0 items-center gap-2">
      {/* The ongoing list is just "the list"; a named one says which. */}
      <h1
        className={
          others.length > 1 ? 'sr-only' : 'truncate text-2xl font-semibold'
        }
      >
        {name}
      </h1>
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
    </div>
  );
}
