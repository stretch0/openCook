import { describe, expect, it } from 'vitest';
import { suggestUsername } from './username.js';

describe('suggestUsername', () => {
  it('makes a handle from a name', () => {
    expect(suggestUsername("Andrew O'Brien", () => false)).toBe(
      'andrew_obrien',
    );
    expect(suggestUsername('Zoë  Smith-Jones', () => false)).toBe(
      'zoe_smith_jones',
    );
    expect(suggestUsername('🍲', () => false)).toBe('cook');
  });

  it('adds a number when the name is taken', () => {
    const taken = new Set(['ada', 'ada2']);
    expect(suggestUsername('Ada', (c) => taken.has(c))).toBe('ada3');
  });

  it('answers quickly for hostile names', () => {
    const start = Date.now();
    expect(suggestUsername('_'.repeat(50_000) + '!', () => false)).toBe('cook');
    expect(Date.now() - start).toBeLessThan(500);
  });
});
