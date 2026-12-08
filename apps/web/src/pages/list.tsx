import { type FormEvent, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import type { AddedListItem, ListItem } from '@opencook/schemas';
import { FormError } from '../components/auth-card';
import { EditItemButton, EditSheet, ItemText } from '../components/list-item';
import { SectionOrderSheet, ShopsSheet } from '../components/shops';
import { InviteSheet, othersText } from '../components/invite-sheet';
import { SyncStatus } from '../components/sync-status';
import { useListChanges } from '../lib/list-sync';
import { useItemSuggestions } from '../lib/recipes';
import {
  useAddToList,
  useCreateList,
  useDeleteList,
  useHousehold,
  useLists,
  useListSharing,
  useLiveList,
  useMergeItems,
  useShoppingList,
} from '../lib/shopping';
import { useRestock } from '../lib/planner';
import { useMe } from '../lib/queries';
import { listAsText } from '@opencook/domain';
import {
  Button,
  buttonClass,
  cardClass,
  cx,
  Icon,
  Input,
  Notice,
  Sheet,
  Tag,
  useConfirm,
} from '@opencook/ui';

/** Where a list's pages live: /list for the ongoing one, /list/:id otherwise. */
export function listPath(listId: string, page = '') {
  const base = listId === 'ongoing' ? '/list' : `/list/${listId}`;
  return page ? `${base}/${page}` : base;
}

/**
 * A shopping list: one plain list to add things to and tidy up. The ongoing
 * list is the household's; a named one is private to whoever made it until
 * they share it. Start shopping shows it by section, in the order of the shop picked,
 * to tick off. Changes from anyone else in the household appear live.
 */
export function ListPage() {
  const { listId = 'ongoing' } = useParams();
  const list = useShoppingList(listId);
  useLiveList(listId);
  const [editing, setEditing] = useState<ListItem | null>(null);
  const [ordering, setOrdering] = useState(false);
  const [menu, setMenu] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [editingShops, setEditingShops] = useState(false);
  const navigate = useNavigate();
  // "Shop done: 5 bought", once, after finishing a shop.
  const finished = (useLocation().state as { bought?: number } | null)?.bought;
  const create = useCreateList();
  const remove = useDeleteList();
  const sharing = useListSharing(listId);
  const [naming, setNaming] = useState(false);
  const [shared, setShared] = useState<string | null>(null);
  const [confirm, confirming] = useConfirm();

  if (list.isPending) return <p className="text-muted">Loading…</p>;
  if (list.error || !list.data)
    return (
      <p>
        This list doesn't exist, or it's private.{' '}
        <Link to="/list" className="underline">
          Back to the shopping list
        </Link>
      </p>
    );
  const data = list.data;

  const shareList = async () => {
    const text = listAsText(data.name, data.items);
    setShared(null);
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: data.name, text });
        return;
      } catch (e) {
        if ((e as Error).name === 'AbortError') return; // closed the sheet
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      setShared('List copied. Paste it into a message.');
    } catch {
      setShared('Sharing isn’t available in this browser.');
    }
  };

  const menuItems: { label: string; run: () => void; danger?: boolean }[] = [
    ...(data.items.length > 0
      ? [{ label: 'Share', run: () => void shareList() }]
      : []),
    { label: 'Regulars', run: () => navigate(listPath(listId, 'regulars')) },
    { label: 'Section order', run: () => setOrdering(true) },
    {
      label: data.shops.length > 0 ? 'Edit shops' : 'Add a shop',
      run: () => setEditingShops(true),
    },
    { label: 'Pantry', run: () => navigate('/pantry') },
    ...(data.canChangeSharing
      ? [
          {
            label: data.shared ? 'Make private' : 'Share with household',
            run: () =>
              sharing.mutate(!data.shared, {
                onSuccess: (l) =>
                  setShared(
                    l.shared
                      ? `Everyone in your household can see “${l.name}” now.`
                      : `Only you can see “${l.name}” now.`,
                  ),
              }),
          },
        ]
      : []),
    { label: 'Invite someone', run: () => setInviting(true) },
    ...(data.kind === 'named'
      ? [
          {
            label: 'Delete list',
            danger: true,
            run: async () => {
              if (
                await confirm({
                  title: `Delete “${data.name}”?`,
                  message: 'Everything on it goes too.',
                  confirmLabel: 'Delete',
                  danger: true,
                })
              ) {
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
        <ListPicker
          current={data.id}
          name={data.name}
          onNew={() => setNaming(true)}
          onInvite={() => setInviting(true)}
        />
        {data.items.length > 0 && (
          <Link
            to={listPath(listId, 'shop')}
            className={cx(
              buttonClass({ variant: 'primary', size: 'sm' }),
              'ml-auto gap-1.5',
            )}
          >
            <Icon name="list" className="h-4 w-4" />
            Shop
          </Link>
        )}
        <Button
          variant="secondary"
          size="sm"
          className={data.items.length > 0 ? undefined : 'ml-auto'}
          aria-haspopup="dialog"
          aria-label="List options"
          onClick={() => setMenu(true)}
        >
          <Icon name="more" className="h-5 w-5" />
        </Button>
      </div>
      {shared && <Notice>{shared}</Notice>}
      <SyncStatus />
      {finished ? (
        <Notice>
          Shop done: {finished} {finished === 1 ? 'thing' : 'things'} bought.
        </Notice>
      ) : null}
      <AddBox listId={listId} />
      {data.kind === 'ongoing' && <RestockBanner />}

      {data.items.length === 0 ? (
        <div className={cx(cardClass(), 'text-center text-muted')}>
          <p className="text-4xl" aria-hidden>
            🛒
          </p>
          <p className="mt-2">
            Nothing to buy. Add something above, pick from your regulars, or add
            a recipe's ingredients from its page.
          </p>
        </div>
      ) : (
        // One plain list, in the order things were added: sections are
        // for the shop, so they're in shopping mode.
        <ul
          aria-label="To get"
          className={cx(cardClass('none'), 'divide-y divide-border p-0')}
        >
          {data.items.map((item) => (
            <li key={item.id} className="flex items-stretch">
              <div className="flex min-h-12 min-w-0 flex-1 items-center py-2.5 pl-4">
                <ItemText item={item} />
              </div>
              <EditItemButton item={item} onEdit={() => setEditing(item)} />
            </li>
          ))}
        </ul>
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
      {naming && (
        <NewListSheet
          pending={create.isPending}
          onCreate={(name) =>
            create.mutate(name, {
              onSuccess: (l) => {
                setNaming(false);
                navigate(`/list/${l.id}`);
              },
            })
          }
          onClose={() => setNaming(false)}
        />
      )}
      {confirming}
    </>
  );
}

/** Names a new list, e.g. for a barbecue, alongside the ongoing one. */
function NewListSheet({
  pending,
  onCreate,
  onClose,
}: {
  pending: boolean;
  onCreate: (name: string) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (name.trim()) onCreate(name.trim());
  };
  return (
    <Sheet label="New list" onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">New list</h2>
        <label className="flex flex-col gap-1 text-sm font-medium">
          List name
          <Input
            autoFocus
            value={name}
            placeholder="e.g. BBQ Saturday"
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <p className="text-sm text-muted">
          Only you can see it until you share it with your household.
        </p>
        <div className="flex gap-2">
          <Button
            type="submit"
            variant="primary"
            className="flex-1"
            disabled={pending || !name.trim()}
          >
            Create list
          </Button>
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </form>
    </Sheet>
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

/**
 * The list's name, which opens the household's lists: switch between them
 * or start a new one (e.g. for a barbecue). Every list is the household's.
 */
function ListPicker({
  current,
  name,
  onNew,
  onInvite,
}: {
  current: string;
  name: string;
  onNew: () => void;
  onInvite: () => void;
}) {
  const [open, setOpen] = useState(false);
  const lists = useLists().data ?? [];
  const { data: me } = useMe();
  const household = useHousehold();
  const others = (household.data?.members ?? [])
    .filter((m) => m.id !== me?.id)
    .map((m) => m.name);
  const close = (then?: () => void) => {
    setOpen(false);
    then?.();
  };

  return (
    <>
      <h1 className="min-w-0">
        <button
          type="button"
          aria-haspopup="dialog"
          className="flex min-w-0 max-w-full items-center gap-1 rounded-md text-xl font-semibold"
          onClick={() => setOpen(true)}
        >
          <span className="truncate">{name}</span>
          <Icon name="chevron" className="h-5 w-5 shrink-0 text-muted" />
        </button>
      </h1>
      {open && (
        <Sheet label="Lists" onClose={() => close()}>
          <h2 className="text-lg font-semibold">Lists</h2>
          <ul className="flex flex-col">
            {lists.map((l) => (
              <li key={l.id}>
                <Link
                  to={l.kind === 'ongoing' ? '/list' : `/list/${l.id}`}
                  aria-current={l.id === current ? 'page' : undefined}
                  className={cx(
                    'flex min-h-12 items-center gap-2 rounded-md px-2',
                    l.id === current && 'font-semibold',
                  )}
                  onClick={() => close()}
                >
                  <span className="min-w-0 flex-1 truncate">{l.name}</span>
                  {!l.shared && <Tag>Only you</Tag>}
                  <span className="text-sm text-muted">{l.remaining}</span>
                </Link>
              </li>
            ))}
          </ul>
          <Button variant="secondary" onClick={() => close(onNew)}>
            New list
          </Button>
          <p className="text-sm text-muted">
            {others.length
              ? `The shopping list is shared with your household: you and ${othersText(others)}.`
              : 'The shopping list is shared with anyone you invite to your household.'}{' '}
            New lists are just yours until you share them.{' '}
            <Button
              variant="link"
              size="sm"
              className="inline p-0"
              onClick={() => close(onInvite)}
            >
              Invite someone
            </Button>
          </p>
        </Sheet>
      )}
    </>
  );
}
