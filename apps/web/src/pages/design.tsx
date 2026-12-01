import { type ReactNode, useState } from 'react';
import {
  control,
  palette,
  radius,
  roles,
  themes,
  typography,
} from '@opencook/design-tokens';
import {
  Button,
  type ButtonSize,
  type ButtonVariant,
  Card,
  Checkbox,
  Chip,
  Field,
  Icon,
  ICON_PATHS,
  Input,
  Notice,
  Select,
  Sheet,
  Switch,
  Tag,
  Textarea,
  buttonClass,
} from '@opencook/ui';

/**
 * /design: every token and component in one place, a living reference for
 * docs/DESIGN.md. Change a token in libs/design-tokens and it shows here.
 */
export function DesignPage() {
  return (
    <div className="space-y-10 pb-10">
      <header className="space-y-1">
        <h1 className="text-3xl font-semibold">Design system</h1>
        <p className="text-muted">
          The tokens and components every screen is built from. Colours, sizes
          and components live in <code>libs/design-tokens</code> and{' '}
          <code>libs/ui</code>; see <code>docs/DESIGN.md</code>.
        </p>
      </header>
      <Palette />
      <Roles />
      <Type />
      <Shapes />
      <Components />
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-4">
      <h2 className="border-b border-border pb-2 text-2xl font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Swatch({ color, name }: { color: string; name: string }) {
  return (
    <div className="space-y-1 text-xs">
      <div
        className="h-12 rounded-lg border border-border"
        style={{ background: color }}
      />
      <div className="font-medium">{name}</div>
      <div className="font-mono text-muted">{color}</div>
    </div>
  );
}

function Palette() {
  return (
    <Section title="Palette">
      <p className="text-muted">
        The raw colours. Components never use these directly: they use the roles
        below, which pick a palette colour for light and for dark.
      </p>
      {Object.entries(palette).map(([family, shades]) =>
        typeof shades === 'string' ? null : (
          <div key={family} className="space-y-2">
            <h3 className="font-semibold capitalize">{family}</h3>
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
              {Object.entries(shades).map(([shade, color]) => (
                <Swatch key={shade} name={shade} color={color} />
              ))}
            </div>
          </div>
        ),
      )}
    </Section>
  );
}

function Roles() {
  const names = Object.keys(roles) as (keyof typeof roles)[];
  return (
    <Section title="Roles">
      <p className="text-muted">
        What components use, as Tailwind colours (<code>bg-surface</code>,{' '}
        <code>text-muted</code>, <code>border-border-strong</code>…) or CSS
        variables (<code>var(--oc-surface)</code>).
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-muted">
            <tr>
              <th className="py-2 pr-3 font-medium">Role</th>
              <th className="py-2 pr-3 font-medium">Light</th>
              <th className="py-2 pr-3 font-medium">Dark</th>
              <th className="py-2 font-medium">For</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {names.map((role) => (
              <tr key={role}>
                <td className="py-2 pr-3 font-mono">{role}</td>
                {(['light', 'dark'] as const).map((t) => (
                  <td key={t} className="py-2 pr-3">
                    <span className="flex items-center gap-2">
                      <span
                        className="h-6 w-6 shrink-0 rounded-md border border-border"
                        style={{ background: themes[t][role] }}
                      />
                      <span className="font-mono text-xs text-muted">
                        {themes[t][role]}
                      </span>
                    </span>
                  </td>
                ))}
                <td className="py-2 text-muted">{roles[role]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Section>
  );
}

function Type() {
  return (
    <Section title="Type">
      <p className="text-muted">
        Headings use Fraunces; everything else is the device's own font.
      </p>
      <div className="space-y-3">
        {Object.entries(typography.size)
          .reverse()
          .map(([name, { size }]) => (
            <div key={name} className="flex items-baseline gap-4">
              <span className="w-16 shrink-0 font-mono text-xs text-muted">
                {name} · {size}
              </span>
              <span
                style={{
                  fontSize: size,
                  fontFamily:
                    size >= 20
                      ? typography.family.display
                      : typography.family.body,
                }}
              >
                Weeknight dal with crispy shallots
              </span>
            </div>
          ))}
      </div>
    </Section>
  );
}

function Shapes() {
  return (
    <Section title="Radii and sizes">
      <div className="flex flex-wrap gap-4">
        {Object.entries(radius).map(([name, r]) => (
          <div key={name} className="space-y-1 text-center text-xs">
            <div
              className="h-16 w-16 border-2 border-accent bg-accent-soft"
              style={{ borderRadius: Math.min(r, 32) }}
            />
            <div className="font-mono text-muted">
              {name} · {r === 9999 ? 'full' : r}
            </div>
          </div>
        ))}
      </div>
      <p className="text-sm text-muted">
        Control heights:{' '}
        {Object.entries(control)
          .map(([k, v]) => `${k} ${v}px`)
          .join(', ')}
        . Spacing follows a 4px grid.
      </p>
    </Section>
  );
}

const VARIANTS: ButtonVariant[] = ['primary', 'secondary', 'tertiary', 'link'];
const SIZES: ButtonSize[] = ['sm', 'md', 'lg'];

/** Shows its children in light and dark, side by side. */
function BothThemes({ children }: { children: ReactNode }) {
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      {(['light', 'dark'] as const).map((t) => (
        <div
          key={t}
          data-theme={t}
          className="space-y-3 rounded-2xl border border-border bg-bg p-4 text-text"
        >
          <p className="font-mono text-xs text-muted">{t}</p>
          {children}
        </div>
      ))}
    </div>
  );
}

function Components() {
  const [chip, setChip] = useState('Dinner');
  const [sheet, setSheet] = useState(false);
  const [on, setOn] = useState(true);
  return (
    <Section title="Components">
      <h3 className="font-semibold">Button</h3>
      <p className="text-sm text-muted">
        Four variants and three sizes, nothing else. <code>danger</code> turns
        any of them red. Links that look like buttons use{' '}
        <code>buttonClass()</code>.
      </p>
      <BothThemes>
        {SIZES.map((size) => (
          <div key={size} className="flex flex-wrap items-center gap-2">
            {VARIANTS.map((variant) => (
              <Button key={variant} variant={variant} size={size}>
                {variant}
              </Button>
            ))}
          </div>
        ))}
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary" danger>
            Delete
          </Button>
          <Button variant="secondary" danger>
            Remove
          </Button>
          <Button disabled>Disabled</Button>
          <Button variant="secondary" aria-label="More">
            <Icon name="more" />
          </Button>
          <a href="#design" className={buttonClass({ variant: 'link' })}>
            A link
          </a>
        </div>
      </BothThemes>

      <h3 className="font-semibold">Card, Notice, Tag</h3>
      <BothThemes>
        <Card className="space-y-2">
          <h3 className="text-lg font-semibold">Weeknight dal</h3>
          <p className="text-sm text-muted">Serves 2 · 30 min</p>
          <div className="flex flex-wrap gap-1.5">
            <Tag>vegan</Tag>
            <Tag>one-pot</Tag>
          </div>
        </Card>
        <Notice>Saved. It's on everyone's list.</Notice>
        <Notice tone="error">That didn't work. Try again.</Notice>
      </BothThemes>

      <h3 className="font-semibold">Fields</h3>
      <BothThemes>
        <Field label="Title" id="design-title" hint="What you call it at home">
          <Input placeholder="Weeknight dal" />
        </Field>
        <Field label="Servings" id="design-servings" error="Must be 1 or more">
          <Input type="number" defaultValue={0} />
        </Field>
        <Field label="Meal" id="design-meal">
          <Select defaultValue="dinner">
            <option value="breakfast">Breakfast</option>
            <option value="dinner">Dinner</option>
          </Select>
        </Field>
        <Field label="Notes" id="design-notes">
          <Textarea rows={2} placeholder="Less chilli next time" />
        </Field>
      </BothThemes>

      <h3 className="font-semibold">Choices</h3>
      <BothThemes>
        <div className="flex flex-wrap gap-2">
          {['Breakfast', 'Dinner', 'Dessert'].map((c, i) => (
            <Chip
              key={c}
              selected={chip === c}
              count={i + 2}
              onClick={() => setChip(c)}
            >
              {c}
            </Chip>
          ))}
        </div>
        <Checkbox defaultChecked description="Shown on your shopping list">
          200 g red lentils
        </Checkbox>
        <Switch
          checked={on}
          onChange={(e) => setOn(e.target.checked)}
          description="So it doesn't go dark while you cook"
        >
          Keep screen on
        </Switch>
      </BothThemes>

      <h3 className="font-semibold">Icons</h3>
      <div className="flex flex-wrap gap-4">
        {(Object.keys(ICON_PATHS) as (keyof typeof ICON_PATHS)[]).map(
          (name) => (
            <div
              key={name}
              className="flex flex-col items-center gap-1 text-xs text-muted"
            >
              <Icon name={name} className="h-6 w-6 text-text" />
              {name}
            </div>
          ),
        )}
      </div>

      <h3 className="font-semibold">Sheet</h3>
      <Button variant="secondary" onClick={() => setSheet(true)}>
        Open a sheet
      </Button>
      {sheet && (
        <Sheet label="Example" onClose={() => setSheet(false)}>
          <h2 className="text-lg font-semibold">A sheet</h2>
          <p className="text-muted">
            Slides up on phones, sits in the middle on wider screens.
          </p>
          <Button onClick={() => setSheet(false)}>Done</Button>
        </Sheet>
      )}
    </Section>
  );
}
