import {
  feedCursor,
  followersLabel,
  parseCookRef,
  parseFeedCursor,
} from './social.js';

describe('parseCookRef', () => {
  it('reads ids of cooks here', () => {
    expect(parseCookRef(' 3f2b-41 ')).toEqual({ kind: 'local', id: '3f2b-41' });
  });

  it('reads actors on other servers', () => {
    expect(parseCookRef('https://cook.example/users/ada')).toEqual({
      kind: 'remote',
      uri: 'https://cook.example/users/ada',
    });
    expect(parseCookRef('@ada@Cook.Example')).toEqual({
      kind: 'handle',
      name: 'ada',
      host: 'cook.example',
    });
    expect(parseCookRef('ada@cook.example')).toMatchObject({ kind: 'handle' });
  });

  it("doesn't mistake other text for a handle", () => {
    expect(parseCookRef('ada@localhost').kind).toBe('local');
    expect(parseCookRef('@a@b@c.d').kind).toBe('local');
  });
});

describe('feed cursors', () => {
  it('round-trip', () => {
    const at = new Date('2026-11-01T10:00:00.123Z');
    const cursor = feedCursor(at, 'abc-123');
    expect(parseFeedCursor(cursor)).toEqual({
      at: at.getTime(),
      id: 'abc-123',
    });
    expect(feedCursor(at.toISOString(), 'abc-123')).toBe(cursor);
  });

  it('refuse anything else', () => {
    expect(parseFeedCursor('')).toBeNull();
    expect(parseFeedCursor('yesterday')).toBeNull();
    expect(parseFeedCursor('12_a b')).toBeNull();
    expect(parseFeedCursor("1_x' or 1=1")).toBeNull();
  });
});

it('counts followers in words', () => {
  expect(followersLabel(0)).toBe('0 followers');
  expect(followersLabel(1)).toBe('1 follower');
  expect(followersLabel(12)).toBe('12 followers');
});

describe('parseCookRef with hostile input', () => {
  it('answers quickly', () => {
    const start = Date.now();
    parseCookRef('a@' + '.'.repeat(50_000) + '@');
    expect(Date.now() - start).toBeLessThan(500);
    expect(parseCookRef('cook@cook.example')).toMatchObject({ kind: 'handle' });
  });
});
