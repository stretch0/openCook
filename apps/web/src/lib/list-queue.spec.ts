import type { ListItem, ShoppingList } from '@opencook/schemas';
import {
  type ListChange,
  afterFailure,
  applyChanges,
  forgetLine,
  localLineId,
  parseQueue,
  queueChange,
  resolveLine,
  retryDelay,
} from './list-queue';

const at = '2026-11-29T10:00:00.000Z';
let n = 0;
const key = () => `k${++n}`;

const add = (entry: string, listId = 'ongoing'): ListChange => {
  const k = key();
  return { kind: 'add', key: k, listId, at, entry, lineId: localLineId(k) };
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

const queued = (...changes: ListChange[]) =>
  changes.reduce<ListChange[]>((q, c) => queueChange(q, c), []);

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
  aisleOrder: [],
  sections: [],
  shop: null,
  shops: [],
  items,
  recentlyBought,
});

describe('queueChange', () => {
  it('cancels a tick and an untick of the same line', () => {
    expect(queued(check('a'), check('a', false))).toEqual([]);
  });

  it('sends a repeated tick once', () => {
    const first = check('a');
    expect(queued(first, check('a'))).toEqual([first]);
  });

  it('merges edits to a line into one, newest last', () => {
    const q = queued(
      update('a', { quantity: 2, note: 'semi' }),
      check('b'),
      update('a', { quantity: 3 }),
    );
    expect(q.map((c) => c.kind)).toEqual(['check', 'update']);
    expect(q[1]).toMatchObject({ patch: { quantity: 3, note: 'semi' } });
  });

  it('forgets a line added and removed before it was sent', () => {
    const milk = add('milk');
    const eggs = add('eggs');
    const q = queued(
      milk,
      eggs,
      check(milk.lineId),
      update(milk.lineId, { note: 'oat' }),
      remove(milk.lineId),
    );
    expect(q).toEqual([eggs]);
  });

  it('never touches the change that is on its way', () => {
    const milk = add('milk');
    const q = queueChange([milk], remove(milk.lineId), milk.key);
    expect(q.map((c) => c.kind)).toEqual(['add', 'remove']);

    const tick = check('a');
    expect(queueChange([tick], check('a', false), tick.key)).toHaveLength(2);
  });

  it('drops edits to a line being removed, but keeps its tick', () => {
    const q = queued(check('a'), update('a', { quantity: 1 }), remove('a'));
    expect(q.map((c) => c.kind)).toEqual(['check', 'remove']);
  });
});

describe('resolveLine and forgetLine', () => {
  it('points later changes at the real line once the server has it', () => {
    const milk = add('milk');
    const q = queued(milk, check(milk.lineId), check('other'));
    const resolved = resolveLine(q.slice(1), milk.lineId, 'real-1');
    expect(resolved.map((c) => 'lineId' in c && c.lineId)).toEqual([
      'real-1',
      'other',
    ]);
    expect(forgetLine(q, milk.lineId).map((c) => c.lineId)).toEqual(['other']);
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
      queued(
        check('m'),
        check('e', false),
        update('b', { quantity: 2, note: 'wholemeal', category: 'bakery' }),
        remove('e'),
      ),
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

  it('ignores changes to lines a partner deleted, and to other lists', () => {
    const before = list([milk]);
    const other = { ...add('cake'), listId: 'party' };
    expect(
      applyChanges(before, [check('gone'), remove('gone'), other], 'ongoing'),
    ).toEqual(before);
  });

  it('does not show an offline line twice once the server has it', () => {
    const oats = add('oats');
    const real = line('r', 'Oats');
    const added = new Map([[oats.lineId, 'r']]);
    expect(applyChanges(list([real]), [oats], 'ongoing', added).items).toEqual([
      real,
    ]);
    // Until the refetch brings the real line, the offline one stays.
    expect(applyChanges(list([]), [oats], 'ongoing', added).items).toHaveLength(
      1,
    );
  });
});

describe('parseQueue', () => {
  it('reads a saved queue and skips anything it does not understand', () => {
    const good = add('milk');
    expect(
      parseQueue(JSON.stringify([good, { kind: 'teleport' }, check('a')])),
    ).toHaveLength(2);
    expect(parseQueue(null)).toEqual([]);
    expect(parseQueue('not json')).toEqual([]);
    expect(parseQueue('{"a":1}')).toEqual([]);
  });
});

describe('afterFailure', () => {
  it('drops what can never work and keeps the rest for later', () => {
    expect(afterFailure(404)).toBe('drop');
    expect(afterFailure(422)).toBe('drop');
    expect(afterFailure(undefined)).toBe('retry');
    expect(afterFailure(500)).toBe('retry');
    expect(afterFailure(401)).toBe('retry');
    expect(afterFailure(429)).toBe('retry');
  });

  it('waits longer each time, up to a minute', () => {
    expect([0, 1, 2, 10].map(retryDelay)).toEqual([2000, 4000, 8000, 60000]);
  });
});
