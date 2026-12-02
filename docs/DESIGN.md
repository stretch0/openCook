# Design system

Every screen is built from two libraries:

- `libs/design-tokens`: the decisions. Colours, type, spacing, radii, shadows and control sizes, as plain TypeScript data.
- `libs/ui`: the React components built from those tokens. The web app uses these instead of styling things itself.

Open `/design` in the app (Settings → Appearance → See the design system) to see every token and component, in light and dark.

## Tokens

`libs/design-tokens/src/tokens.ts` has two layers of colour:

- **Palette**: the raw colours ("Herb garden"). Sage green `brand`, warm parchment `neutral`, plus `clay` and `butter` accents and `sage` for drawings. Its only job is to define roles.
- **Roles**: what things are for, such as `bg`, `surface`, `surface-muted`, `text`, `text-muted`, `text-faint`, `border`, `border-strong`, `accent`, `accent-text`, `accent-soft`, `on-accent`, `danger`, `on-danger`, `danger-soft`, `focus`, `scrim` and the `art-*` illustration pairs. Each role has a light value and a dark value. `roles` gives a one-line description of each.

There are also `typography` (Fraunces for headings, the system font for everything else), `space` (a 4px grid), `radius` (`lg` 8, `xl` 12, `2xl` 16), `shadow` and `control` (heights of 32, 44 and 52px for the three sizes).

### On the web

`themeCss()` turns the tokens into `libs/ui/src/theme.css`:

- The roles become CSS variables (`--oc-surface`…). Light values go on `:root` and dark values on `[data-theme='dark']`.
- The variables are exposed as Tailwind colours, so you write `bg-surface`, `text-muted`, `border-border-strong` or `bg-accent`. They switch with the theme on their own, so no `dark:` classes are needed.
- The palette is available too (`stone-*` for neutrals, `brand-*`, `clay-*`…), but only the design system should use it.

### Contrast and colour blindness

`libs/design-tokens/src/contrast.spec.ts` checks every pairing the components use, in both themes, against WCAG 2.2 AA:

- **4.5:1 for text**, such as `text-muted` on `surface-muted`, `on-accent` on `accent`, and `danger` on `danger-soft`.
- **3:1 for what you need to see to use a control** (input outlines, focus rings) **and for the drawings**.
- **3:1 for faint text**, since done and disabled text doesn't need 4.5:1 but should stay readable.

It also checks that colours with different meanings, such as `accent` (go) and `danger` (delete), still look different (CIEDE2000 ≥ 12) under protanopia, deuteranopia and tritanopia, simulated with Machado et al. (2009).

A new role, or a new pairing in a component, gets a row in that table. If a colour fails, change the token, not the test. One rule no test can check: don't use colour alone to carry meaning. A selected filter also shows its name and ✕, and an error says what's wrong.

`theme.css` is generated, so don't edit it. After changing `tokens.ts`, run:

```bash
npx nx run design-tokens:generate
```

`design-tokens`'s tests fail when `theme.css` is out of date, or when a theme is missing a role.

### Elsewhere

A native app or a landing site imports `@opencook/design-tokens` and reads the same values: `themes.light.accent`, `typography.size.lg`, `radius.xl` and so on. A landing site on Tailwind can also import `libs/ui/src/styles.css` (or just `theme.css`) and get the same classes as the app.

## Components (`@opencook/ui`)

| Component                     | Use it for                                                                                                                                                                                                                                                                          |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Button`, `buttonClass()`     | Every button. `variant`: `primary` (one per screen, the main action), `secondary`, `tertiary` (quiet, no outline) or `link`. `size`: `sm`, `md` (default) or `lg`. Add `danger` for destructive actions. Use `buttonClass()` on a `<Link>` or `<a>` that should look like a button. |
| `Card`, `cardClass()`         | A raised surface. `padding`: `none`, `sm` or `md`.                                                                                                                                                                                                                                  |
| `Input`, `Select`, `Textarea` | Form controls, all styled the same way.                                                                                                                                                                                                                                             |
| `Label`, `Field`              | `Field` puts a label, a control, a hint and an error together. Use the `oc-label` class for a label-styled `legend` or heading.                                                                                                                                                     |
| `Checkbox`, `Switch`          | A tick box, or a switch for settings that apply straight away. Both have an optional `description` line.                                                                                                                                                                            |
| `Chip`                        | A filter you can turn on and off, with an optional `count`.                                                                                                                                                                                                                         |
| `Tag`                         | A small label that isn't interactive.                                                                                                                                                                                                                                               |
| `Notice`                      | An inline message, `tone` `info` or `error`.                                                                                                                                                                                                                                        |
| `Sheet`                       | A panel that slides up from the bottom on phones and sits centred on wider screens. A native modal `<dialog>`: it sits above everything, keeps focus inside and closes on Escape. Use it for every overlay.                                                                         |
| `Icon`                        | Line icons (`ICON_PATHS`).                                                                                                                                                                                                                                                          |
| `cx()`                        | Joins class names.                                                                                                                                                                                                                                                                  |

Layout (flex, grid, gap, padding, width) still uses Tailwind in the app. Colour and component styling come from here.

## Keeping to it

The web app's ESLint config (`apps/web/eslint.config.mjs`) rejects class names that skip the system:

- palette colours (`bg-stone-100`, `text-red-600`, `border-brand-500`…). Use a role instead;
- `dark:` variants, which roles make unnecessary;
- the old one-off classes (`btn-primary`, `card`, `input`, `label`).

If no role fits, add one: put it in `roles` and both themes in `tokens.ts`, then regenerate. Don't add a one-off colour. A new kind of component goes in `libs/ui` and on the `/design` page.
