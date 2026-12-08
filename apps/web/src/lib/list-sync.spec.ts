import { QueryClient, onlineManager } from '@tanstack/react-query';
import type { AddedListItem, ShoppingList } from '@opencook/schemas';
import { vi } from 'vitest';
import { syncMessage } from '../components/sync-status';
import { setSignedIn } from './api';
import {
  type ListChange,
  applyChanges,
  localLineId,
  newKey,
} from './list-queue';
import {
  LIST_CHANGE,
  persistListChanges,
  queueListChange,
  registerListChanges,
} from './list-sync';

/** localStorage that a "restarted app" can share. */
function memoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
    data,
  } as unknown as Storage & { data: Map<string, string> };
}

const at = '2026-11-29T10:00:00.000Z';
const lineOf = (id: string, name: string) => ({
  id,
  itemId: `item-${id}`,
  name,
  quantity: null,
  unit: null,
  note: null,
  category: 'dairy',
  sources: [],
  addedBy: 'u1',
  checkedAt: null,
  checkedBy: null,
  updatedAt: at,
});
const added = (id: string): AddedListItem[] => [
  {
    entry: 'milk',
    match: 'exact',
    combined: false,
    suggestions: [],
    listItem: { ...lineOf(id, 'Milk'), quantity: 2 },
  },
];
const serverList = (): ShoppingList => ({
  id: 'list-1',
  name: 'Shopping list',
  kind: 'ongoing',
  shared: true,
  canChangeSharing: false,
  aisleOrder: [],
  sections: [],
  shop: null,
  shops: [],
  items: [lineOf('bread', 'Bread'), lineOf('eggs', 'Eggs')],
  recentlyBought: [],
});

const addMilk = () => {
  const key = newKey();
  return {
    kind: 'add',
    key,
    listId: 'ongoing',
    at,
    entry: '2 x milk',
    lineId: localLineId(key),
  } satisfies ListChange;
};
const tick = (lineId: string, checked = true): ListChange => ({
  kind: 'check',
  key: newKey(),
  listId: 'ongoing',
  at,
  lineId,
  checked,
});

type Sent = { method: string; path: string; key?: string; body?: unknown };
type Reply = (sent: Sent) => Response | Promise<Response> | undefined;

/** The API, as fetch sees it. `reply` can answer, throw, or hang. */
function server(reply: Reply = () => undefined) {
  const sent: Sent[] = [];
  const fetch = vi.fn(async (url: string, init: RequestInit = {}) => {
    const s: Sent = {
      method: init.method ?? 'GET',
      path: url.replace(/^\/api/, ''),
      key: (init.headers as Record<string, string>)?.['Idempotency-Key'],
      body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
    };
    if (s.method !== 'GET') sent.push(s);
    const r = await reply(s);
    if (r) return r;
    if (s.method === 'GET') return json(serverList());
    if (s.path.endsWith('/items')) return json(added('line-1'));
    if (s.method === 'DELETE') return new Response(null, { status: 204 });
    return json({});
  });
  vi.stubGlobal('fetch', fetch);
  return sent;
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
/** Makes a change, not waiting for (or minding) the answer. */
const queue = (qc: QueryClient, change: ListChange) =>
  void queueListChange(qc, change).catch(() => undefined);
const hang = () => new Promise<Response>(() => undefined);

/** The page going away: a reload, or the app being closed. */
const leavePage = () =>
  (globalThis as unknown as EventTarget).dispatchEvent(new Event('pagehide'));

let running: (() => void)[] = [];
/** Opens the app: a fresh client that restores `user`'s saved changes. */
function open(storage: Storage, user = 'u1') {
  const queryClient = new QueryClient();
  registerListChanges(queryClient);
  queryClient.mount();
  const stop = persistListChanges(queryClient, user, storage);
  const close = () => {
    stop();
    queryClient.unmount();
  };
  running.push(close);
  return { queryClient, close };
}
const waiting = (qc: QueryClient) =>
  qc
    .getMutationCache()
    .findAll({ mutationKey: LIST_CHANGE, status: 'pending' })
    .map((m) => m.state.variables as ListChange);
const saved = (storage: Storage & { data: Map<string, string> }) =>
  JSON.parse(storage.data.get('opencook:list-changes:u1') ?? '{}')?.clientState
    ?.mutations?.length ?? 0;

beforeEach(() => {
  onlineManager.setOnline(true);
  // Someone signed in: no guest to make first (see api.spec.ts for that).
  setSignedIn(true);
});
afterEach(() => {
  running.forEach((close) => close());
  running = [];
  vi.unstubAllGlobals();
  vi.useRealTimers();
  onlineManager.setOnline(true);
});

describe('list changes', () => {
  it('keeps changes made offline across a restart, then sends them in order', async () => {
    const storage = memoryStorage();
    const sent = server();
    onlineManager.setOnline(false);

    const before = open(storage);
    const milk = addMilk();
    queue(before.queryClient, milk);
    queue(before.queryClient, tick(milk.lineId));
    queue(before.queryClient, tick('bread'));
    queue(before.queryClient, {
      kind: 'update',
      key: newKey(),
      listId: 'ongoing',
      at,
      lineId: 'eggs',
      patch: { note: 'free range' },
    });
    queue(before.queryClient, {
      kind: 'remove',
      key: newKey(),
      listId: 'ongoing',
      at,
      lineId: 'eggs',
    });
    expect(waiting(before.queryClient)).toHaveLength(5);
    await vi.waitFor(() => expect(saved(storage)).toBe(5));
    before.close();

    // The app is closed and opened again, still offline.
    const after = open(storage);
    await vi.waitFor(() => expect(waiting(after.queryClient)).toHaveLength(5));
    // The screen still shows them: onMutate doesn't run again on a restore.
    const shown = applyChanges(
      serverList(),
      waiting(after.queryClient),
      'ongoing',
    );
    expect(shown.items.map((i) => i.name)).toEqual([]);
    expect(shown.recentlyBought.map((i) => i.name)).toEqual(['Bread', 'Milk']);
    expect(sent).toEqual([]);

    onlineManager.setOnline(true);
    await vi.waitFor(() => expect(waiting(after.queryClient)).toHaveLength(0));
    expect(sent).toEqual([
      {
        method: 'POST',
        path: '/lists/ongoing/items',
        key: milk.key,
        body: { items: ['2 x milk'] },
      },
      // The tick went to the line the server made, not the offline one.
      {
        method: 'POST',
        path: '/lists/ongoing/check',
        body: { ids: ['line-1'], checked: true },
      },
      {
        method: 'POST',
        path: '/lists/ongoing/check',
        body: { ids: ['bread'], checked: true },
      },
      {
        method: 'PATCH',
        path: '/lists/ongoing/items/eggs',
        body: { note: 'free range' },
      },
      { method: 'DELETE', path: '/lists/ongoing/items/eggs' },
    ]);
    await vi.waitFor(() => expect(saved(storage)).toBe(0));
  });

  it('saves the waiting changes at once when the page goes away', async () => {
    const storage = memoryStorage();
    server();
    onlineManager.setOnline(false);
    const app = open(storage);
    // Restored (nothing yet), so a save can't wipe what was there.
    await vi.waitFor(() => expect(storage.data.size).toBe(1));

    const milk = addMilk();
    queue(app.queryClient, milk);
    queue(app.queryClient, tick('bread'));
    queue(app.queryClient, {
      kind: 'remove',
      key: newKey(),
      listId: 'ongoing',
      at,
      lineId: 'jam',
    });
    // A reload or closing the app straight after the last tap: there's no
    // time for the usual save, which runs a moment later.
    leavePage();
    expect(saved(storage)).toBe(3);
  });

  it('does not save over changes still being restored when the page goes away', async () => {
    const storage = memoryStorage();
    server();
    onlineManager.setOnline(false);
    const before = open(storage);
    queue(before.queryClient, addMilk());
    await vi.waitFor(() => expect(saved(storage)).toBe(1));
    before.close();

    open(storage);
    // Gone before the restore finished: what was saved stays.
    leavePage();
    expect(saved(storage)).toBe(1);
  });

  it('never sends a tick and untick made offline, which could undo a partner', async () => {
    const sent = server();
    onlineManager.setOnline(false);
    const { queryClient } = open(memoryStorage());
    queue(queryClient, tick('bread'));
    queue(queryClient, tick('eggs'));
    queue(queryClient, tick('bread', false));
    expect(waiting(queryClient).map((c) => c.lineId)).toEqual(['eggs']);
    onlineManager.setOnline(true);
    await vi.waitFor(() => expect(waiting(queryClient)).toHaveLength(0));
    expect(sent.map((s) => s.body)).toEqual([{ ids: ['eggs'], checked: true }]);
  });

  it('resends an add whose reply was lost with the same key, after a restart', async () => {
    const storage = memoryStorage();
    // The first send never hears back, and the app is closed meanwhile.
    const sent = server(() => (sent.length === 1 ? hang() : undefined));
    const before = open(storage);
    const milk = addMilk();
    queue(before.queryClient, milk);
    await vi.waitFor(() => expect(saved(storage)).toBe(1));
    before.close();

    const after = open(storage);
    await vi.waitFor(() => expect(sent).toHaveLength(2));
    await vi.waitFor(() => expect(waiting(after.queryClient)).toHaveLength(0));
    expect(sent.map((s) => s.key)).toEqual([milk.key, milk.key]);
  });

  it('does not cancel a tick that may have reached the server', async () => {
    const storage = memoryStorage();
    const sent = server(() => (sent.length === 1 ? hang() : undefined));
    const before = open(storage);
    queue(before.queryClient, tick('bread'));
    await vi.waitFor(() => expect(saved(storage)).toBe(1));
    before.close();

    onlineManager.setOnline(false);
    const after = open(storage);
    await vi.waitFor(() => expect(waiting(after.queryClient)).toHaveLength(1));
    queue(after.queryClient, tick('bread', false));
    expect(waiting(after.queryClient)).toHaveLength(2);
    onlineManager.setOnline(true);
    await vi.waitFor(() => expect(waiting(after.queryClient)).toHaveLength(0));
    expect(sent.map((s) => s.body)).toEqual([
      { ids: ['bread'], checked: true },
      { ids: ['bread'], checked: true },
      { ids: ['bread'], checked: false },
    ]);
  });

  it('retries a lost reply with the same key and backs off', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let calls = 0;
    const sent = server((s) => {
      if (s.method === 'POST' && calls++ === 0) {
        throw new TypeError('Failed to fetch');
      }
      return undefined;
    });
    const { queryClient } = open(memoryStorage());
    const answer = queueListChange(queryClient, addMilk());
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    await vi.advanceTimersByTimeAsync(2000);
    await expect(answer).resolves.toEqual(added('line-1'));
    expect(sent[1].key).toBe(sent[0].key);
  });

  it('remembers the real id of a line added offline across a restart', async () => {
    const storage = memoryStorage();
    // The add arrives; the app is closed before the tick does.
    const sent = server((s) =>
      s.path.endsWith('/check') ? hang() : undefined,
    );
    onlineManager.setOnline(false);
    const before = open(storage);
    const milk = addMilk();
    queue(before.queryClient, milk);
    queue(before.queryClient, tick(milk.lineId));
    onlineManager.setOnline(true);
    await vi.waitFor(() => expect(sent).toHaveLength(2));
    await vi.waitFor(() => expect(saved(storage)).toBe(1));
    before.close();

    const resent = server();
    const after = open(storage);
    await vi.waitFor(() => expect(resent).toHaveLength(1));
    await vi.waitFor(() => expect(waiting(after.queryClient)).toHaveLength(0));
    expect(resent).toEqual([
      {
        method: 'POST',
        path: '/lists/ongoing/check',
        body: { ids: ['line-1'], checked: true },
      },
    ]);
  });

  it('drops a change to a line someone else deleted, quietly', async () => {
    const sent = server((s) =>
      s.method === 'POST' && (s.body as { ids: string[] }).ids[0] === 'gone'
        ? json({ error: 'Item not on this list' }, 404)
        : undefined,
    );
    const { queryClient } = open(memoryStorage());
    const gone = queueListChange(queryClient, tick('gone'));
    queue(queryClient, tick('bread'));
    await expect(gone).rejects.toThrow('Item not on this list');
    await vi.waitFor(() => expect(waiting(queryClient)).toHaveLength(0));
    expect(sent).toHaveLength(2);
  });

  it('gives back an add the server refuses, with its later changes', async () => {
    const sent = server((s) =>
      s.path.endsWith('/items')
        ? json({ error: 'Unknown unit' }, 422)
        : undefined,
    );
    onlineManager.setOnline(false);
    const { queryClient } = open(memoryStorage());
    const milk = addMilk();
    const answer = queueListChange(queryClient, milk);
    queue(queryClient, tick(milk.lineId));
    onlineManager.setOnline(true);
    await expect(answer).rejects.toThrow('Unknown unit');
    await vi.waitFor(() => expect(waiting(queryClient)).toHaveLength(0));
    expect(sent).toHaveLength(1);
  });

  it('keeps each person’s changes to themselves', async () => {
    const storage = memoryStorage();
    server();
    onlineManager.setOnline(false);
    const first = open(storage, 'u1');
    queue(first.queryClient, tick('bread'));
    await vi.waitFor(() => expect(saved(storage)).toBe(1));
    first.close();
    expect(waiting(first.queryClient)).toHaveLength(0);

    const second = open(storage, 'u2');
    await new Promise((r) => setTimeout(r, 10));
    expect(waiting(second.queryClient)).toHaveLength(0);
    expect(saved(storage)).toBe(1);
  });
});

describe('syncMessage', () => {
  it('says what is waiting, and when there is no signal', () => {
    expect(syncMessage(0, true)).toBeNull();
    expect(syncMessage(1, true)).toBe('1 change waiting to sync');
    expect(syncMessage(0, false)).toBe('Offline');
    expect(syncMessage(2, false)).toBe('Offline · 2 changes waiting to sync');
  });
});
