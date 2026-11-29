import { QueryClient } from '@tanstack/react-query';
import type { AddedListItem } from '@opencook/schemas';
import { vi } from 'vitest';
import { ApiError } from './api';
import { type ListChange, localLineId } from './list-queue';
import { ListSync, newKey } from './list-sync';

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

const added = (id: string): AddedListItem[] => [
  {
    entry: 'milk',
    match: 'exact',
    combined: false,
    suggestions: [],
    listItem: {
      id,
      itemId: 'item-milk',
      name: 'Milk',
      quantity: 2,
      unit: null,
      note: null,
      category: 'dairy',
      sources: [],
      addedBy: 'u1',
      checkedAt: null,
      checkedBy: null,
      updatedAt: '2026-11-29T10:00:00.000Z',
    },
  },
];

const at = '2026-11-29T10:00:00.000Z';
function addMilk(): Extract<ListChange, { kind: 'add' }> {
  const key = newKey();
  return {
    kind: 'add',
    key,
    listId: 'ongoing',
    at,
    entry: '2 x milk',
    lineId: localLineId(key),
  };
}
const tick = (lineId: string): ListChange => ({
  kind: 'check',
  key: newKey(),
  listId: 'ongoing',
  at,
  lineId,
  checked: true,
});

// jsdom's window, without the DOM types this spec is compiled with.
const win = globalThis as unknown as {
  navigator: { onLine: boolean };
  dispatchEvent: (e: Event) => boolean;
};

let stops: (() => void)[] = [];
function run(sync: ListSync, user = 'u1') {
  stops.push(sync.start(user, new QueryClient()));
}
const offline = () =>
  vi.spyOn(win.navigator, 'onLine', 'get').mockReturnValue(false);

afterEach(() => {
  stops.forEach((s) => s());
  stops = [];
  vi.restoreAllMocks();
});

describe('ListSync', () => {
  it('keeps changes made offline across a restart, then sends them in order', async () => {
    const storage = memoryStorage();
    const send = vi.fn(async (c: ListChange) =>
      c.kind === 'add' ? added('line-1') : undefined,
    );
    offline();

    const before = new ListSync(send, () => storage);
    run(before);
    const milk = addMilk();
    void before.enqueue(milk);
    void before.enqueue(tick(milk.lineId));
    expect(before.getState()).toMatchObject({ waiting: 2, online: false });
    expect(send).not.toHaveBeenCalled();
    stops.pop()?.();

    // The app is closed and opened again, back online.
    vi.restoreAllMocks();
    const after = new ListSync(send, () => storage);
    run(after);
    await vi.waitFor(() => expect(after.getState().waiting).toBe(0));

    expect(send.mock.calls.map(([c]) => c.kind)).toEqual(['add', 'check']);
    // The tick went to the line the server made, not the offline one.
    expect(send.mock.calls[1][0]).toMatchObject({ lineId: 'line-1' });
    expect(storage.data.size).toBe(0);
  });

  it('sends the same key again when the reply was lost', async () => {
    const send = vi
      .fn<(c: ListChange) => Promise<AddedListItem[] | void>>()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValue(added('line-1'));
    const sync = new ListSync(send, memoryStorage);
    run(sync);
    const answer = sync.enqueue(addMilk());
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    expect(sync.getState().waiting).toBe(1);

    // Coming back online retries straight away.
    win.dispatchEvent(new Event('online'));
    await expect(answer).resolves.toEqual(added('line-1'));
    const [[first], [second]] = send.mock.calls;
    expect(second.key).toBe(first.key);
  });

  it('drops a change to a line someone else deleted, quietly', async () => {
    const send = vi
      .fn<(c: ListChange) => Promise<AddedListItem[] | void>>()
      .mockRejectedValueOnce(new ApiError(404, 'Item not on this list'))
      .mockResolvedValue(undefined);
    const sync = new ListSync(send, memoryStorage);
    run(sync);
    void sync.enqueue(tick('deleted-line'));
    void sync.enqueue(tick('other-line'));
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(2));
    await vi.waitFor(() => expect(sync.getState().waiting).toBe(0));
  });

  it('gives back an add the server refuses, with its later changes', async () => {
    const send = vi
      .fn<(c: ListChange) => Promise<AddedListItem[] | void>>()
      .mockRejectedValue(new ApiError(422, 'Unknown unit'));
    const sync = new ListSync(send, memoryStorage);
    run(sync);
    offline();
    const milk = addMilk();
    const answer = sync.enqueue(milk);
    void sync.enqueue(tick(milk.lineId));
    vi.restoreAllMocks();
    win.dispatchEvent(new Event('online'));
    await expect(answer).rejects.toThrow('Unknown unit');
    expect(send).toHaveBeenCalledTimes(1);
    expect(sync.getState().waiting).toBe(0);
  });

  it('keeps each person’s changes to themselves', async () => {
    const storage = memoryStorage();
    const send = vi.fn(async () => undefined);
    offline();
    const sync = new ListSync(send, () => storage);
    run(sync, 'u1');
    void sync.enqueue(tick('a'));
    stops.pop()?.();
    run(sync, 'u2');
    expect(sync.getState().waiting).toBe(0);
  });
});
