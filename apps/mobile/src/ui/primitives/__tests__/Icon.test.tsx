import { render, screen } from '@testing-library/react-native';
import * as ReactNative from 'react-native';

import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { Icon, ICON_PATHS, type IconName } from '@/ui/primitives/Icon';
import { PALETTES } from '@/ui/tokens';

const EXISTING_ICONS = [
  'plus',
  'minus',
  'close',
  'check',
  'back',
  'next',
  'down',
  'search',
  'scan',
  'today',
  'lift',
  'food',
  'me',
  'sun',
  'moon',
] as const;

const LUCIDE_SUBJECT_ICONS = [
  'duration',
  'calories',
  'volume',
  'distance',
  'sets',
  'exercises',
  'rpe',
  'protein',
  'carbs',
  'fat',
  'onlineFood',
  'customFood',
  'edit',
  'delete',
  'duplicate',
  'save',
  'calendar',
  'targets',
  'steps',
  'sleep',
  'score',
  'history',
  'bodyData',
  'integrations',
  'email',
  'password',
] as const;

const NAMES = Object.keys(ICON_PATHS) as IconName[];
const INK = PALETTES.aphelion.ink;

const paths = () => screen.container.queryAll((node) => node.type === 'RNSVGPath');
const paint = (color: string) => ({ type: 0, payload: ReactNative.processColor(color) });

const SVG_CMD_ARITY: Record<string, number> = {
  M: 2,
  L: 2,
  H: 1,
  V: 1,
  C: 6,
  S: 4,
  Q: 4,
  T: 2,
  A: 7,
  Z: 0,
};

/** Parses an SVG path string and checks balanced command arguments, finite numbers, and 0..24 bounds. */
function validateSvgPath(d: string) {
  expect(d.trim().length).toBeGreaterThan(0);
  expect(/^[Mm]/.test(d)).toBe(true);
  expect(d).not.toMatch(/NaN|undefined/);

  let pos = 0;
  let cmd = '';
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;

  const skipSep = () => {
    while (pos < d.length && (d[pos] === ',' || /\s/.test(d[pos]))) {
      pos += 1;
    }
  };

  const readNumber = (): number => {
    skipSep();
    const match = d.slice(pos).match(/^[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/);
    expect(match).not.toBeNull();
    pos += match![0].length;
    const parsed = Number(match![0]);
    expect(Number.isFinite(parsed)).toBe(true);
    return parsed;
  };

  const readFlag = (): number => {
    skipSep();
    const ch = d[pos];
    expect(['0', '1']).toContain(ch);
    pos += 1;
    return Number(ch);
  };

  const assertInViewBox = (x: number, y: number) => {
    expect(Number.isFinite(x)).toBe(true);
    expect(Number.isFinite(y)).toBe(true);
    expect(x).toBeGreaterThanOrEqual(0);
    expect(x).toBeLessThanOrEqual(24);
    expect(y).toBeGreaterThanOrEqual(0);
    expect(y).toBeLessThanOrEqual(24);
  };

  while (pos < d.length) {
    skipSep();
    if (pos >= d.length) break;

    if (/^[a-zA-Z]$/.test(d[pos])) {
      cmd = d[pos];
      pos += 1;
      if (cmd.toUpperCase() === 'Z') {
        cx = sx;
        cy = sy;
        continue;
      }
    } else if (!cmd || cmd.toUpperCase() === 'Z') {
      throw new Error(`Unexpected token at index ${pos} without active command in "${d}"`);
    }

    const upper = cmd.toUpperCase();
    const rel = cmd !== upper;
    expect(SVG_CMD_ARITY[upper]).toBeDefined();

    if (upper === 'M') {
      const x = readNumber();
      const y = readNumber();
      cx = rel ? cx + x : x;
      cy = rel ? cy + y : y;
      sx = cx;
      sy = cy;
      assertInViewBox(cx, cy);
      cmd = rel ? 'l' : 'L';
    } else if (upper === 'L' || upper === 'T') {
      const x = readNumber();
      const y = readNumber();
      cx = rel ? cx + x : x;
      cy = rel ? cy + y : y;
      assertInViewBox(cx, cy);
    } else if (upper === 'H') {
      const x = readNumber();
      cx = rel ? cx + x : x;
      assertInViewBox(cx, cy);
    } else if (upper === 'V') {
      const y = readNumber();
      cy = rel ? cy + y : y;
      assertInViewBox(cx, cy);
    } else if (upper === 'C') {
      readNumber();
      readNumber();
      readNumber();
      readNumber();
      const x = readNumber();
      const y = readNumber();
      cx = rel ? cx + x : x;
      cy = rel ? cy + y : y;
      assertInViewBox(cx, cy);
    } else if (upper === 'S' || upper === 'Q') {
      readNumber();
      readNumber();
      const x = readNumber();
      const y = readNumber();
      cx = rel ? cx + x : x;
      cy = rel ? cy + y : y;
      assertInViewBox(cx, cy);
    } else if (upper === 'A') {
      const rx = readNumber();
      const ry = readNumber();
      readNumber();
      readFlag();
      readFlag();
      const x = readNumber();
      const y = readNumber();
      expect(rx).toBeGreaterThan(0);
      expect(ry).toBeGreaterThan(0);
      cx = rel ? cx + x : x;
      cy = rel ? cy + y : y;
      assertInViewBox(cx, cy);
    }
  }
}

describe('Icon', () => {
  beforeEach(() => {
    jest.spyOn(ReactNative, 'useColorScheme').mockReturnValue('light');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('keeps the 15 existing icons and adds 20 to 30 Lucide icons with unique names', () => {
    expect(new Set(NAMES).size).toBe(NAMES.length);
    for (const name of EXISTING_ICONS) {
      expect(ICON_PATHS[name]).toBeDefined();
    }
    for (const name of LUCIDE_SUBJECT_ICONS) {
      expect(ICON_PATHS[name]).toBeDefined();
    }
    const addedCount = NAMES.length - EXISTING_ICONS.length;
    expect(addedCount).toBeGreaterThanOrEqual(20);
    expect(addedCount).toBeLessThanOrEqual(30);
    expect([...NAMES].sort()).toEqual([...EXISTING_ICONS, ...LUCIDE_SUBJECT_ICONS].sort());
  });

  it.each(NAMES)('defines %s as a non-empty valid SVG path within 0..24', (name) => {
    validateSvgPath(ICON_PATHS[name]);
  });

  it.each(NAMES)('draws %s as one round stroked path in ink', async (name) => {
    await render(
      <ThemeProvider>
        <Icon name={name} />
      </ThemeProvider>,
    );

    expect(paths()).toHaveLength(1);
    expect(paths()[0].props).toMatchObject({
      d: ICON_PATHS[name],
      fill: null,
      stroke: paint(INK),
      strokeWidth: 1.6,
      strokeLinecap: 1,
      strokeLinejoin: 1,
    });
    expect(screen.container.queryAll((node) => node.type === 'RNSVGSvgView')[0].props).toMatchObject(
      { bbWidth: 22, bbHeight: 22, vbWidth: 24, vbHeight: 24 },
    );
  });

  it.each([16, 22, 24])('renders at size %i', async (size) => {
    await render(
      <ThemeProvider>
        <Icon name="duration" size={size} />
      </ThemeProvider>,
    );

    expect(screen.container.queryAll((node) => node.type === 'RNSVGSvgView')[0].props).toMatchObject(
      { bbWidth: size, bbHeight: size, vbWidth: 24, vbHeight: 24 },
    );
  });

  it('takes a color and a custom size', async () => {
    await render(
      <ThemeProvider>
        <Icon name="plus" color={PALETTES.aphelion.inkSecondary} size={32} />
      </ThemeProvider>,
    );

    expect(paths()[0].props.stroke).toEqual(paint(PALETTES.aphelion.inkSecondary));
    expect(screen.container.queryAll((node) => node.type === 'RNSVGSvgView')[0].props).toMatchObject(
      { bbWidth: 32, bbHeight: 32 },
    );
  });

  it.each([undefined, ''])('is hidden from screen readers with label %j', async (label) => {
    await render(
      <ThemeProvider>
        <Icon name="plus" label={label} />
      </ThemeProvider>,
    );

    expect(screen.queryByRole('image')).toBeNull();
    expect(screen.toJSON()).toMatchObject({
      props: {
        accessible: false,
        // React Native's View turns this into the iOS and Android hiding props.
        'aria-hidden': true,
      },
    });
  });

  it('is an image with its label as name', async () => {
    await render(
      <ThemeProvider>
        <Icon name="search" label="Search food" />
      </ThemeProvider>,
    );

    expect(screen.getByRole('image', { name: 'Search food' })).toBeOnTheScreen();
    expect(screen.toJSON()).toMatchObject({
      props: { accessible: true, 'aria-hidden': false },
    });
  });
});
