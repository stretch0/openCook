import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { themeCss } from './css.js';
import { roles, themes } from './tokens.js';

const generated = resolve(import.meta.dirname, '../../ui/src/theme.css');

describe('theme CSS', () => {
  it('is up to date with the tokens', () => {
    if (process.env['UPDATE_TOKENS']) writeFileSync(generated, themeCss());
    expect(
      readFileSync(generated, 'utf8'),
      'Run `npx nx run design-tokens:generate` after changing tokens.ts.',
    ).toBe(themeCss());
  });

  it('gives every role a value in both themes', () => {
    for (const theme of [themes.light, themes.dark]) {
      expect(Object.keys(theme).sort()).toEqual(Object.keys(roles).sort());
    }
  });
});
