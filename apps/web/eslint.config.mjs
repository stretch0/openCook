import nx from '@nx/eslint-plugin';
import baseConfig from '../../eslint.config.mjs';

// Colours come from the design system's roles (bg-surface, text-muted,
// bg-accent…), which already know light from dark. A palette colour or a
// dark: variant in a className means a one-off style: use a role, or add
// one in libs/design-tokens. See docs/DESIGN.md.
const PALETTE =
  '(stone|brand|clay|butter|sage|red|gray|slate|zinc|neutral|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)';
const RAW = `(^|\\s|:)(bg|text|border|ring|divide|from|via|to|fill|stroke|outline|decoration|accent|shadow|placeholder)-${PALETTE}-[0-9]`;
const DARK = '(^|\\s)dark:';
const OLD = '(^|\\s)(btn-[a-z]+|card|input|label)(\\s|$)';
const message =
  'Use the design system (docs/DESIGN.md): a role colour like bg-surface or text-muted, or a component from @opencook/ui.';
const rule = (re, within = '') => [
  { selector: `${within}Literal[value=/${re}/]`, message },
  { selector: `${within}TemplateElement[value.raw=/${re}/]`, message },
];
// Old class names are ordinary words ('input', 'label'), so only in a className.
const inClassName = "JSXAttribute[name.name='className'] ";

export default [
  ...nx.configs['flat/react'],
  ...baseConfig,
  {
    files: ['**/*.ts', '**/*.tsx', '**/*.js', '**/*.jsx'],
    rules: {
      'no-restricted-syntax': [
        'error',
        ...rule(RAW),
        ...rule(DARK),
        ...rule(OLD, inClassName),
      ],
    },
  },
];
