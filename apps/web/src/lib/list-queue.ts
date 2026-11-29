import { z } from 'zod';
import { parseIngredientLine } from '@opencook/domain';
import {
  type ListItem,
  type ShoppingList,
  type UpdateListItem,
  updateListItemSchema,
} from '@opencook/schemas';

/**
 * Shopping-list changes waiting to reach the server, oldest first. They are
 * kept on the phone (see list-sync.ts) so they survive closing the app, and
 * shown on top of the last list we fetched until the server has them.
 *
 * Everything here is pure: the queue in, a new queue (or list) out.
 */

const base = {
  /** Unique per change. Sent as the Idempotency-Key for adds. */
  key: z.string(),
  /** As the app addressed it: a list id, or "ongoing". */
  listId: z.string(),
  at: z.iso.datetime(),
};

export const listChangeSchema = z.discriminatedUnion('kind', [
  z.object({
    ...base,
    kind: z.literal('add'),
    entry: z.string(),
    /** The line's id on screen until the server gives it a real one. */
    lineId: z.string(),
  }),
  z.object({
    ...base,
    kind: z.literal('check'),
    lineId: z.string(),
    checked: z.boolean(),
  }),
  z.object({
    ...base,
    kind: z.literal('update'),
    lineId: z.string(),
    patch: updateListItemSchema,
  }),
  z.object({ ...base, kind: z.literal('remove'), lineId: z.string() }),
]);
export type ListChange = z.infer<typeof listChangeSchema>;
type LineChange = Exclude<ListChange, { kind: 'add' }>;

const LOCAL = 'local:';

/** The on-screen id of a line added while offline. */
export const localLineId = (key: string) => `${LOCAL}${key}`;
export const isLocalLine = (id: string) => id.startsWith(LOCAL);

/**
 * Reads a stored queue, keeping every change that still makes sense, so
 * one bad entry (say, from an older version of the app) doesn't lose the rest.
 */
export function parseQueue(raw: string | null): ListChange[] {
  if (!raw) return [];
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  return data.flatMap((c) => {
    const parsed = listChangeSchema.safeParse(c);
    return parsed.success ? [parsed.data] : [];
  });
}

/**
 * Adds a change to the queue, folding it into earlier ones where that keeps
 * the same meaning: ticking and unticking cancel out, edits merge, and
 * removing a line that was only ever added offline forgets it entirely.
 * `sending` is the change already on its way to the server, which is never
 * touched.
 */
export function queueChange(
  queue: ListChange[],
  change: ListChange,
  sending?: string,
): ListChange[] {
  if (change.kind === 'add') return [...queue, change];
  const waiting = (c: ListChange): c is LineChange =>
    c.key !== sending && c.kind !== 'add' && c.lineId === change.lineId;

  if (change.kind === 'check') {
    const earlier = queue.find(
      (c): c is Extract<ListChange, { kind: 'check' }> =>
        waiting(c) && c.kind === 'check',
    );
    if (!earlier) return [...queue, change];
    // Ticked then unticked (or the other way): nothing to send at all.
    // Sending the second alone could undo a partner's tick.
    if (earlier.checked !== change.checked)
      return queue.filter((c) => c !== earlier);
    return queue;
  }

  if (change.kind === 'update') {
    const earlier = queue.find(
      (c): c is Extract<ListChange, { kind: 'update' }> =>
        waiting(c) && c.kind === 'update',
    );
    if (!earlier) return [...queue, change];
    return [
      ...queue.filter((c) => c !== earlier),
      { ...change, patch: { ...earlier.patch, ...change.patch } },
    ];
  }

  // Removing a line added offline whose add hasn't gone yet: never send it.
  const add = queue.find((c) => c.kind === 'add' && c.lineId === change.lineId);
  if (add && add.key !== sending) {
    return queue.filter((c) => c !== add && !waiting(c));
  }
  // Edits to a line about to go are pointless. Ticks stay: they record a
  // purchase, as they would have online.
  return [...queue.filter((c) => !(waiting(c) && c.kind === 'update')), change];
}

/** Once the server has an offline line, later changes point at its real id. */
export function resolveLine(
  queue: ListChange[],
  localId: string,
  realId: string,
): ListChange[] {
  return queue.map((c) =>
    c.kind !== 'add' && c.lineId === localId ? { ...c, lineId: realId } : c,
  );
}

/** A change for a line added offline that never made it: drop with it. */
export function forgetLine(queue: ListChange[], localId: string) {
  return queue.filter((c) => c.lineId !== localId);
}

/**
 * What to do when the server refuses a change. A line or list someone else
 * deleted (404), or something the server will never accept (400, 422), is
 * dropped. Anything else (no connection, the server restarting, signed out)
 * is kept for later.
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
 * once sent, so a line isn't shown twice while the list is refetched.
 */
export function applyChanges(
  list: ShoppingList,
  changes: ListChange[],
  listId: string,
  added: ReadonlyMap<string, string> = new Map(),
): ShoppingList {
  let items = list.items;
  let bought = list.recentlyBought;
  const known = new Set([...items, ...bought].map((i) => i.id));
  for (const c of changes) {
    if (c.listId !== listId && c.listId !== list.id) continue;
    if (c.kind === 'add') {
      const real = added.get(c.lineId);
      if (real && known.has(real)) continue;
      items = [...items, pendingLine(c)];
      continue;
    }
    const id = c.lineId;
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
