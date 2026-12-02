/**
 * openCook's design tokens: the one place colours, type, spacing, radii and
 * shadows are decided. Plain data, so the web app (through generated CSS, see
 * css.ts), a future native app or a landing site can all use the same values.
 *
 * Two layers:
 * - `palette`: the raw colours ("Herb garden": sage green on warm parchment,
 *   with clay and butter accents). Use these only to define roles.
 * - `themes`: roles, the colours components actually use (surface, text,
 *   accent…), with a value for light and for dark.
 */

export const palette = {
  /** Warm parchment neutrals. */
  neutral: {
    50: '#f5f0e6',
    100: '#ece5d6',
    200: '#ded5c2',
    300: '#c7bda7',
    400: '#a39a85',
    /** Outlines that must stand out on light surfaces (3:1). */
    450: '#8f8774',
    500: '#7e7766',
    600: '#615b4d',
    700: '#4a463b',
    800: '#2e332d',
    900: '#232a24',
    950: '#1a1f1b',
  },
  /** Sage green: the brand and its actions. */
  brand: {
    50: '#eaf2ec',
    100: '#d3e5d8',
    500: '#6fa383',
    600: '#3e6b4e',
    700: '#2f5440',
  },
  /** Terracotta, for warmth (soups, stews, roasts). */
  clay: { 100: '#f3e0d6', 300: '#e3a585', 600: '#a5532f', 900: '#3d2a22' },
  /** Butter yellow (bakes, bread, breakfast). */
  butter: { 100: '#f5ead0', 300: '#e3c37a', 600: '#8f6b1c', 900: '#3a3220' },
  /** Pale sage, for illustrations. */
  sage: { 100: '#e3eee5', 300: '#9cc7a9', 900: '#26382c' },
  red: { 400: '#f87171', 700: '#b42318' },
  white: '#ffffff',
  black: '#000000',
} as const;

const p = palette;

/** Every role, with what it's for. Themes must give each one a value. */
export const roles = {
  bg: 'The page behind everything',
  surface: 'Cards, sheets and inputs',
  'surface-muted': 'Quiet panels inside the page (a settings row, a chip)',
  text: 'Body text and headings',
  'text-muted': 'Secondary text: hints, metadata',
  'text-faint': 'Done or disabled text',
  border: 'Card and divider lines',
  'border-strong': 'Input and secondary-button outlines',
  accent: 'Primary buttons, selected states, the brand',
  'accent-hover': 'Primary buttons when pressed or hovered',
  'accent-text': 'Links and accent text, readable on bg and surface',
  'accent-soft': 'Tinted backgrounds: banners, selected rows',
  'on-accent': 'Text on accent',
  danger: 'Destructive actions and errors',
  'on-danger': 'Text on danger (a red button)',
  'danger-soft': 'Error banner backgrounds',
  focus: 'Focus rings',
  scrim: 'Behind sheets',
  'art-sage': 'Illustration background, sage',
  'art-sage-ink': 'Illustration lines, sage',
  'art-clay': 'Illustration background, clay',
  'art-clay-ink': 'Illustration lines, clay',
  'art-butter': 'Illustration background, butter',
  'art-butter-ink': 'Illustration lines, butter',
} as const;

export type Role = keyof typeof roles;
export type Theme = Record<Role, string>;

export const themes: { light: Theme; dark: Theme } = {
  light: {
    bg: p.neutral[50],
    surface: p.white,
    'surface-muted': p.neutral[100],
    text: p.neutral[900],
    'text-muted': p.neutral[600],
    'text-faint': p.neutral[500],
    border: p.neutral[200],
    'border-strong': p.neutral[450],
    accent: p.brand[600],
    'accent-hover': p.brand[700],
    'accent-text': p.brand[600],
    'accent-soft': p.brand[50],
    'on-accent': p.white,
    danger: p.red[700],
    'on-danger': p.white,
    'danger-soft': '#fdecea',
    focus: p.brand[600],
    scrim: 'rgb(0 0 0 / 0.4)',
    'art-sage': p.sage[100],
    'art-sage-ink': p.brand[600],
    'art-clay': p.clay[100],
    'art-clay-ink': p.clay[600],
    'art-butter': p.butter[100],
    'art-butter-ink': p.butter[600],
  },
  dark: {
    bg: p.neutral[950],
    surface: p.neutral[900],
    'surface-muted': p.neutral[800],
    text: p.neutral[100],
    'text-muted': p.neutral[400],
    'text-faint': p.neutral[500],
    border: p.neutral[800],
    'border-strong': p.neutral[500],
    accent: p.brand[600],
    'accent-hover': p.brand[700],
    // Deep green is hard to read on the dark page.
    'accent-text': p.brand[500],
    'accent-soft': 'rgb(111 163 131 / 0.12)',
    'on-accent': p.white,
    danger: p.red[400],
    // Light red needs dark text on it.
    'on-danger': p.neutral[950],
    'danger-soft': 'rgb(248 113 113 / 0.12)',
    focus: p.brand[500],
    scrim: 'rgb(0 0 0 / 0.6)',
    'art-sage': p.sage[900],
    'art-sage-ink': p.sage[300],
    'art-clay': p.clay[900],
    'art-clay-ink': p.clay[300],
    'art-butter': p.butter[900],
    'art-butter-ink': p.butter[300],
  },
};

export const typography = {
  family: {
    /** Headings: a soft, bookish serif (bundled with the app). */
    display: "'Fraunces Variable', Georgia, 'Times New Roman', serif",
    /** Everything else: the device's own font. */
    body: "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
  },
  /** px; line heights are unitless. */
  size: {
    xs: { size: 12, line: 1.35 },
    sm: { size: 14, line: 1.45 },
    md: { size: 16, line: 1.5 },
    lg: { size: 18, line: 1.5 },
    xl: { size: 20, line: 1.4 },
    '2xl': { size: 24, line: 1.3 },
    '3xl': { size: 30, line: 1.2 },
  },
  weight: { regular: 400, medium: 500, semibold: 600 },
} as const;

/** A 4 px grid (Tailwind's spacing scale uses the same steps). */
export const space = {
  0: 0,
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
  10: 40,
  12: 48,
} as const;

/**
 * Corner radii, px. Named like Tailwind's so `rounded-xl` means the same on
 * the web: lg for small controls, xl for buttons and inputs, 2xl for cards.
 */
export const radius = { lg: 8, xl: 12, '2xl': 16, full: 9999 } as const;

export const shadow = {
  sm: '0 1px 2px 0 rgb(0 0 0 / 0.05)',
  md: '0 4px 12px -2px rgb(0 0 0 / 0.12)',
} as const;

/** Control heights (px) for the three sizes, so touch targets stay steady. */
export const control = { sm: 32, md: 44, lg: 52 } as const;
