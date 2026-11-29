import { parseIngredientLine } from '@opencook/domain';
import type { ListItem, ShoppingList, UpdateListItem } from '@opencook/schemas';

/**
 * A shopping-list change, as the variables of a TanStack Query mutation (see
 * list-sync.ts). It is persisted with the mutation, so it is plain JSON and
 * never changes once made.
 *
 * Everything here is pure: changes in, a decision or a list out.
 */
type Base = {
  /** Unique per change. Sent as the Idempotency-Key for adds. */
  key: string;
  /** As the app addressed it: a list id, or "ongoing". */
  listId: string;
  at: string;
};
export type ListChange = Base &
  (
    | {
        kind: 'add';
        entry: string;
        /** The line's id on screen until the server gives it a real one. */
        lineId: string;
      }
    | { kind: 'check'; lineId: string; checked: boolean }
    | { kind: 'update'; lineId: string; patch: UpdateListItem }
    | { kind: 'remove'; lineId: string }
  );

const LOCAL = 'local:';

/** The on-screen id of a line added while offline. */
export const localLineId = (key: string) => `${LOCAL}${key}`;
export const isLocalLine = (id: string) => id.startsWith(LOCAL);

/** A random key; works where crypto.randomUUID doesn't (plain http). */
export function newKey() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * A tick and an untick of the same line, neither sent yet, mean nothing:
 * the earlier one to forget, so the second isn't sent either. Sending the
 * untick alone could undo a partner's tick. `unsent` are changes that have
 * never been tried, so none of them can have reached the server.
 */
export function cancels(unsent: ListChange[], change: ListChange) {
  if (change.kind !== 'check') return undefined;
  return unsent.find(
    (c) =>
      c.kind === 'check' &&
      c.lineId === change.lineId &&
      c.checked !== change.checked,
  );
}

/**
 * What to do when the server refuses a change. A line or list someone else
 * deleted (404), or something the server will never accept (400, 422), is
 * dropped. Anything else (no connection, the server restarting, signed out)
 * is tried again later.
 */
export function afterFailure(status: number | undefined): 'drop' | 'retry' {
  return status !== undefined && [400, 403, 404, 409, 410, 422].includes(status)
    ? 'drop'
    : 'retry';
}

/** How long to wait before the nth retry: 2 s, 4 s, 8 s… up to a minute. */
export function retryDelay(attempt: number) {
  return Math.min(60_000, 2000 * 2 ** Math.max(0, attempt));
}

/** A line added offline, as it will probably look once the server has it. */
export function pendingLine(
  change: Extract<ListChange, { kind: 'add' }>,
): ListItem {
  const p = parseIngredientLine(change.entry);
  const name = p.name.trim() || change.entry.trim();
  return {
    id: change.lineId,
    itemId: null,
    name: name.charAt(0).toUpperCase() + name.slice(1),
    quantity: p.quantity,
    unit: p.unit,
    note: [p.note, p.preparation].filter(Boolean).join(', ') || null,
    category: 'other',
    sources: [],
    addedBy: null,
    checkedAt: null,
    checkedBy: null,
    updatedAt: change.at,
  };
}

function patchLine(line: ListItem, patch: UpdateListItem): ListItem {
  const { category, ...rest } = patch;
  return {
    ...line,
    ...Object.fromEntries(
      Object.entries(rest).filter(([, v]) => v !== undefined),
    ),
    ...(category ? { category } : {}),
  };
}

/**
 * The list as the server will have it once these changes arrive: the
 * optimistic view. Changes for lines that are no longer there (a partner
 * deleted them) do nothing. `added` maps offline lines to their real ids
 * once sent, so a line isn't shown twice, and later changes to it still
 * show, while the list is refetched.
 */
export function applyChanges(
  list: ShoppingList,
  changes: ListChange[],
  listId: string,
  added: Readonly<Record<string, string>> = {},
): ShoppingList {
  let items = list.items;
  let bought = list.recentlyBought;
  const known = new Set([...items, ...bought].map((i) => i.id));
  for (const c of changes) {
    if (c.listId !== listId && c.listId !== list.id) continue;
    if (c.kind === 'add') {
      const real = added[c.lineId];
      if (real && known.has(real)) continue;
      items = [...items, pendingLine(c)];
      continue;
    }
    const real = added[c.lineId];
    const id = real && known.has(real) ? real : c.lineId;
    if (c.kind === 'remove') {
      items = items.filter((i) => i.id !== id);
      bought = bought.filter((i) => i.id !== id);
    } else if (c.kind === 'update') {
      items = items.map((i) => (i.id === id ? patchLine(i, c.patch) : i));
      bought = bought.map((i) => (i.id === id ? patchLine(i, c.patch) : i));
    } else if (c.checked) {
      const line = items.find((i) => i.id === id);
      if (line) {
        items = items.filter((i) => i !== line);
        bought = [{ ...line, checkedAt: c.at }, ...bought];
      }
    } else {
      const line = bought.find((i) => i.id === id);
      if (line) {
        bought = bought.filter((i) => i !== line);
        items = [...items, { ...line, checkedAt: null, checkedBy: null }];
      }
    }
  }
  return items === list.items && bought === list.recentlyBought
    ? list
    : { ...list, items, recentlyBought: bought };
}
