import {
  contrast,
  deltaE2000,
  difference,
  type Lab,
  over,
  parseColor,
  type Rgb,
  simulate,
  type Vision,
} from './contrast.js';
import { type Role, themes } from './tokens.js';

/**
 * Every pairing the components use, and the WCAG 2.2 AA contrast it needs:
 * 4.5:1 for text, 3:1 for what you have to see to use a control (outlines,
 * focus rings) and for drawings. See-through colours are laid over the page.
 */
const PAIRS: [fg: Role, bg: Role, min: number, why: string][] = [
  ['text', 'bg', 4.5, 'body text'],
  ['text', 'surface', 4.5, 'text on cards and sheets'],
  ['text', 'surface-muted', 4.5, 'text on quiet panels'],
  ['text-muted', 'bg', 4.5, 'hints and metadata'],
  ['text-muted', 'surface', 4.5, 'hints on cards'],
  ['text-muted', 'surface-muted', 4.5, 'hints on quiet panels'],
  ['accent-text', 'bg', 4.5, 'links'],
  ['accent-text', 'surface', 4.5, 'links on cards'],
  ['accent-text', 'accent-soft', 4.5, 'banners and selected rows'],
  ['on-accent', 'accent', 4.5, 'primary buttons'],
  ['on-accent', 'accent-hover', 4.5, 'pressed primary buttons'],
  ['danger', 'bg', 4.5, 'error messages'],
  ['danger', 'surface', 4.5, 'danger buttons and errors on cards'],
  ['danger', 'danger-soft', 4.5, 'error banners'],
  ['on-danger', 'danger', 4.5, 'red buttons'],
  // Done ticks and disabled controls needn't meet 4.5, but stay legible.
  ['text-faint', 'bg', 3, 'done and disabled text'],
  ['text-faint', 'surface', 3, 'done and disabled text on cards'],
  ['border-strong', 'surface', 3, 'input and secondary-button outlines'],
  ['border-strong', 'bg', 3, 'outlines on the page'],
  ['focus', 'bg', 3, 'focus rings'],
  ['focus', 'surface', 3, 'focus rings on cards'],
  ['art-sage-ink', 'art-sage', 3, 'drawings'],
  ['art-clay-ink', 'art-clay', 3, 'drawings'],
  ['art-butter-ink', 'art-butter', 3, 'drawings'],
];

/**
 * Colours that mean different things must look different to everyone, not
 * only by hue: green for go, red for delete or error. CIEDE2000 of 12 or
 * more, under each kind of colour blindness.
 */
const DISTINCT: [Role, Role][] = [['accent', 'danger']];
const VISIONS: Vision[] = ['protanopia', 'deuteranopia', 'tritanopia'];

const rgb = (c: Rgb) => `rgb(${c.join(' ')})`;

describe.each(['light', 'dark'] as const)('the %s theme', (name) => {
  const theme = themes[name];
  /** A role's colour as it shows on the page (see-through ones laid over it). */
  const solid = (role: Role) => over(theme[role], theme.bg);

  it.each(PAIRS)('%s on %s reaches %s:1 (%s)', (fg, bg, min) => {
    const back = solid(bg);
    const front = over(theme[fg], rgb(back));
    expect(contrast(front, back)).toBeGreaterThanOrEqual(min);
  });

  it.each(DISTINCT)(
    '%s and %s look different with any colour vision',
    (a, b) => {
      for (const vision of VISIONS) {
        const d = difference(
          simulate(solid(a), vision),
          simulate(solid(b), vision),
        );
        expect(d, vision).toBeGreaterThanOrEqual(12);
      }
    },
  );
});

describe('colour maths', () => {
  it('matches known WCAG ratios', () => {
    const black = parseColor('#000000').rgb;
    const white = parseColor('#ffffff').rgb;
    expect(contrast(black, white)).toBeCloseTo(21, 5);
    expect(contrast(parseColor('#767676').rgb, white)).toBeCloseTo(4.54, 2);
  });

  it('lays see-through colours over their background', () => {
    expect(over('rgb(0 0 0 / 0.5)', '#ffffff')).toEqual([128, 128, 128]);
  });

  it('matches the CIEDE2000 reference pairs', () => {
    // Sharma, Wu & Dalal (2005), pairs 1, 7 and 17.
    const cases: [Lab, Lab, number][] = [
      [[50, 2.6772, -79.7751], [50, 0, -82.7485], 2.0425],
      [[50, 0, 0], [50, -1, 2], 2.3669],
      [[50, 2.5, 0], [73, 25, -18], 27.1492],
    ];
    for (const [x, y, want] of cases) {
      expect(deltaE2000(x, y)).toBeCloseTo(want, 3);
    }
    expect(
      difference(parseColor('#3e6b4e').rgb, parseColor('#3e6b4e').rgb),
    ).toBe(0);
  });

  it('turns red and green alike for red-green blindness', () => {
    const red = parseColor('#ff0000').rgb;
    const green = parseColor('#00ff00').rgb;
    expect(
      difference(
        simulate(red, 'deuteranopia'),
        simulate(green, 'deuteranopia'),
      ),
    ).toBeLessThan(difference(red, green) / 2);
  });
});
