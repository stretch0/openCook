import {
  type Theme,
  palette,
  radius,
  roles,
  shadow,
  themes,
  typography,
} from './tokens.js';

/**
 * The tokens as CSS for the web app (Tailwind 4). Written to
 * libs/ui/src/theme.css by `npx nx run design-tokens:generate`; a test fails
 * if that file is out of date.
 *
 * - Palette colours become Tailwind colours (`bg-brand-600`, `text-stone-500`;
 *   the neutrals keep Tailwind's "stone" name).
 * - Roles become CSS variables that switch with light and dark, and Tailwind
 *   colours on top of them (`bg-surface`, `text-muted`, `border-strong`).
 */
export function themeCss(): string {
  const lines: string[] = [
    '/* Generated from libs/design-tokens. Do not edit: change tokens.ts and run',
    '   `npx nx run design-tokens:generate`. */',
    '',
    '@theme {',
    `  --font-display: ${typography.family.display};`,
    `  --font-sans: ${typography.family.body};`,
  ];
  for (const [step, hex] of Object.entries(palette.neutral)) {
    lines.push(`  --color-stone-${step}: ${hex};`);
  }
  for (const name of ['brand', 'clay', 'butter', 'sage'] as const) {
    for (const [step, hex] of Object.entries(palette[name])) {
      lines.push(`  --color-${name}-${step}: ${hex};`);
    }
  }
  for (const [name, px] of Object.entries(radius)) {
    lines.push(`  --radius-${name}: ${px}px;`);
  }
  for (const [name, value] of Object.entries(shadow)) {
    lines.push(`  --shadow-${name}: ${value};`);
  }
  lines.push('}', '');

  const vars = (theme: Theme) =>
    (Object.keys(roles) as (keyof Theme)[]).map(
      (role) => `  --oc-${role}: ${theme[role]};`,
    );
  // The app sets data-theme on <html> from Settings or the device; a part of
  // the page can set its own (the /design page shows both side by side).
  lines.push(":root, [data-theme='light'] {", ...vars(themes.light), '}', '');
  lines.push("[data-theme='dark'] {", ...vars(themes.dark), '}', '');

  // Role colours for Tailwind: bg-surface, text-muted, border-strong…
  const utility: Record<string, string> = {
    'text-muted': 'muted',
    'text-faint': 'faint',
  };
  lines.push('@theme inline {');
  for (const role of Object.keys(roles)) {
    lines.push(`  --color-${utility[role] ?? role}: var(--oc-${role});`);
  }
  lines.push('}', '');
  return lines.join('\n');
}
