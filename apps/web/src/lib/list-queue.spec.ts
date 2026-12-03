import type { ListItem, ShoppingList } from '@opencook/schemas';
import {
  type ListChange,
  afterFailure,
  applyChanges,
  cancels,
  localLineId,
  retryDelay,
} from './list-queue';

const at = '2026-11-29T10:00:00.000Z';
let n = 0;
const key = () => `k${++n}`;

const add = (entry: string, listId = 'ongoing') => {
  const k = key();
  return {
    kind: 'add',
    key: k,
    listId,
    at,
    entry,
    lineId: localLineId(k),
  } satisfies ListChange;
};
const check = (lineId: string, checked = true): ListChange => ({
  kind: 'check',
  key: key(),
  listId: 'ongoing',
  at,
  lineId,
  checked,
});
const update = (
  lineId: string,
  patch: Extract<ListChange, { kind: 'update' }>['patch'],
): ListChange => ({
  kind: 'update',
  key: key(),
  listId: 'ongoing',
  at,
  lineId,
  patch,
});
const remove = (lineId: string): ListChange => ({
  kind: 'remove',
  key: key(),
  listId: 'ongoing',
  at,
  lineId,
});

function line(id: string, name: string, extra: Partial<ListItem> = {}) {
  return {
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
    ...extra,
  } satisfies ListItem;
}

const list = (
  items: ListItem[],
  recentlyBought: ListItem[] = [],
): ShoppingList => ({
  id: 'list-1',
  name: 'Shopping list',
  kind: 'ongoing',
  shared: true,
  canChangeSharing: false,
  aisleOrder: [],
  sections: [],
  shop: null,
  shops: [],
  items,
  recentlyBought,
});

describe('cancels', () => {
  it('pairs a tick and an untick of the same line', () => {
    const tick = check('a');
    expect(cancels([check('b'), tick], check('a', false))).toBe(tick);
    const untick = check('a', false);
    expect(cancels([untick], check('a'))).toBe(untick);
  });

  it('leaves everything else alone', () => {
    expect(cancels([check('a')], check('a'))).toBeUndefined();
    expect(cancels([check('a')], check('b', false))).toBeUndefined();
    expect(cancels([check('a')], remove('a'))).toBeUndefined();
    expect(cancels([update('a', { quantity: 1 })], check('a'))).toBeUndefined();
  });
});

describe('applyChanges', () => {
  const milk = line('m', 'Milk', { quantity: 2 });
  const bread = line('b', 'Bread');
  const eggs = line('e', 'Eggs', { checkedAt: at });

  it('shows lines added offline, read like the server reads them', () => {
    const shown = applyChanges(list([milk]), [add('2 x oat milk')], 'ongoing');
    expect(shown.items).toHaveLength(2);
    expect(shown.items[1]).toMatchObject({
      name: 'Oat milk',
      quantity: 2,
      category: 'other',
    });
  });

  it('ticks, unticks, edits and removes', () => {
    const shown = applyChanges(
      list([milk, bread], [eggs]),
      [
        check('m'),
        check('e', false),
        update('b', { quantity: 2, note: 'wholemeal', category: 'bakery' }),
        remove('e'),
      ],
      'ongoing',
    );
    expect(shown.items).toEqual([
      { ...bread, quantity: 2, note: 'wholemeal', category: 'bakery' },
    ]);
    expect(shown.recentlyBought).toEqual([{ ...milk, checkedAt: at }]);
  });

  it('moves an unticked line back to the list', () => {
    const shown = applyChanges(
      list([], [eggs]),
      [check('e', false)],
      'ongoing',
    );
    expect(shown.items).toEqual([{ ...eggs, checkedAt: null }]);
    expect(shown.recentlyBought).toEqual([]);
  });

  it('changes a line added offline, before and after it is sent', () => {
    const oats = add('oats');
    const changes = [oats, update(oats.lineId, { note: 'rolled' })];
    expect(applyChanges(list([]), changes, 'ongoing').items).toMatchObject([
      { id: oats.lineId, name: 'Oats', note: 'rolled' },
    ]);
    // Sent, and the list refetched: the real line, changed, shown once.
    const real = line('r', 'Oats');
    const lines = { [oats.lineId]: 'r' };
    expect(applyChanges(list([real]), changes, 'ongoing', lines).items).toEqual(
      [{ ...real, note: 'rolled' }],
    );
    // Until the refetch brings the real line, the offline one stays.
    expect(
      applyChanges(list([]), changes, 'ongoing', lines).items,
    ).toHaveLength(1);
  });

  it('ignores changes to lines a partner deleted, and to other lists', () => {
    const before = list([milk]);
    const other = { ...add('cake'), listId: 'party' };
    expect(
      applyChanges(before, [check('gone'), remove('gone'), other], 'ongoing'),
    ).toEqual(before);
  });
});

describe('afterFailure', () => {
  it('drops what can never work and keeps the rest for later', () => {
    for (const status of [400, 403, 404, 409, 410, 422]) {
      expect(afterFailure(status)).toBe('drop');
    }
    expect(afterFailure(undefined)).toBe('retry');
    expect(afterFailure(500)).toBe('retry');
    expect(afterFailure(401)).toBe('retry');
    expect(afterFailure(429)).toBe('retry');
  });

  it('waits longer each time, up to a minute', () => {
    expect([0, 1, 2, 10].map(retryDelay)).toEqual([2000, 4000, 8000, 60000]);
  });
});
