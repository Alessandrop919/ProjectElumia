import { SPACE_THEMES_BY_ID, type SpaceThemeId } from '@/features/theme/tokens';

import { deriveColors, PALETTES, SKY_GRADIENT, SPECTRUM, type Palette } from '..';

// AA limits of DESIGN_SYSTEM.md Section 10.
const TEXT_AA = 4.5;
const GRAPHIC_AA = 3;
const SKY_STEPS = 20;

type Rgb = readonly [number, number, number];
type Rgba = readonly [number, number, number, number];

function parse(color: string): Rgba {
  if (color.startsWith('#')) {
    const value = Number.parseInt(color.slice(1), 16);
    return [(value >> 16) & 255, (value >> 8) & 255, value & 255, 1];
  }
  const [r, g, b, a] = color.slice('rgba('.length, -1).split(',').map(Number);
  return [r, g, b, a];
}

function solid(color: string): Rgb {
  const [r, g, b] = parse(color);
  return [r, g, b];
}

function mix(from: Rgb, to: Rgb, amount: number): Rgb {
  return [0, 1, 2].map((i) => from[i] + (to[i] - from[i]) * amount) as unknown as Rgb;
}

/** Composites a possibly translucent color over an opaque background. */
function over(color: string, background: Rgb): Rgb {
  const [r, g, b, a] = parse(color);
  return mix(background, [r, g, b], a);
}

function luminance(color: Rgb): number {
  const [r, g, b] = color.map((channel) => {
    const c = channel / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: Rgb, b: Rgb): number {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

function skySamples(palette: Palette): [string, Rgb][] {
  return SKY_GRADIENT.slice(1).flatMap((end, segment) => {
    const start = SKY_GRADIENT[segment];
    return Array.from({ length: SKY_STEPS + 1 }, (_, step): [string, Rgb] => {
      const amount = step / SKY_STEPS;
      const offset = start.offset + (end.offset - start.offset) * amount;
      return [
        `sky@${offset.toFixed(3)}`,
        mix(solid(palette[start.color]), solid(palette[end.color]), amount),
      ];
    });
  });
}

/** `sheet`, `raised`, and the sky: what `pressed` can sit on. */
function opaqueBackgrounds(palette: Palette): [string, Rgb][] {
  return [
    ['sheet', solid(palette.sheet)],
    ['raised', solid(palette.raised)],
    ...skySamples(palette),
  ];
}

/** The opaque backgrounds and `glass` over the sky. */
function backgrounds(palette: Palette): [string, Rgb][] {
  const { glass } = deriveColors(palette);
  return [
    ...opaqueBackgrounds(palette),
    ...skySamples(palette).map(([name, color]): [string, Rgb] => [
      `glass on ${name}`,
      over(glass, color),
    ]),
  ];
}

/** Lists every pair under the limit, so a failure names the theme, pair, and ratio. */
function failures(
  theme: string,
  foregrounds: Record<string, string>,
  targets: [string, Rgb][],
  limit: number,
): string[] {
  return Object.entries(foregrounds).flatMap(([name, color]) =>
    targets.flatMap(([target, background]) => {
      const ratio = contrast(over(color, background), background);
      return ratio >= limit ? [] : [`${theme}: ${name} on ${target} = ${ratio.toFixed(2)}`];
    }),
  );
}

const themeIds = Object.keys(SPACE_THEMES_BY_ID) as SpaceThemeId[];

describe('contrast measurement', () => {
  const white = solid('#FFFFFF');

  it('matches the WCAG reference ratios', () => {
    expect(contrast(solid('#000000'), white)).toBeCloseTo(21, 5);
    expect(contrast(white, white)).toBe(1);
  });

  it('separates the values on each side of both limits', () => {
    expect(failures('ref', { pass: '#767676' }, [['white', white]], TEXT_AA)).toEqual([]);
    expect(failures('ref', { fail: '#777777' }, [['white', white]], TEXT_AA)).toHaveLength(1);
    expect(failures('ref', { pass: '#949494' }, [['white', white]], GRAPHIC_AA)).toEqual([]);
    expect(failures('ref', { fail: '#959595' }, [['white', white]], GRAPHIC_AA)).toHaveLength(1);
  });

  it('composites translucent colors before measuring', () => {
    expect(over('rgba(0, 0, 0, 0.5)', white)).toEqual([127.5, 127.5, 127.5]);
  });

  it('samples each sky segment in at least 20 steps, stops included', () => {
    const names = skySamples(PALETTES.umbra).map(([name]) => name);
    expect(names).toHaveLength(3 * (SKY_STEPS + 1));
    expect(names).toEqual(expect.arrayContaining(['sky@0.000', 'sky@0.480', 'sky@0.700', 'sky@1.000']));
  });
});

describe('First Light tokens', () => {
  it('has a palette for every API theme ID, in the matching scheme', () => {
    expect(themeIds).toHaveLength(10);
    expect(Object.keys(PALETTES).sort()).toEqual([...themeIds].sort());
    for (const id of themeIds) {
      expect(PALETTES[id].scheme).toBe(SPACE_THEMES_BY_ID[id].scheme);
    }
  });

  it('derives the dark colors from ink and zenith', () => {
    expect(deriveColors(PALETTES.umbra)).toEqual({
      line: 'rgba(244, 240, 230, 0.14)',
      lineStrong: 'rgba(244, 240, 230, 0.28)',
      fill: 'rgba(244, 240, 230, 0.06)',
      pressed: 'rgba(244, 240, 230, 0.16)',
      skeleton: 'rgba(244, 240, 230, 0.16)',
      glass: 'rgba(244, 240, 230, 0.043)',
      rim: 'rgba(244, 240, 230, 0.2)',
      overlay: 'rgba(3, 4, 8, 0.72)',
      gridDim: 'rgba(244, 240, 230, 0.11)',
      gridLit: 'rgba(58, 46, 30, 0.2)',
      moonShade: 'rgba(5, 6, 10, 0.42)',
      moonOutline: '#0A0B10',
    });
  });

  it('derives the light colors from ink and white', () => {
    expect(deriveColors(PALETTES.aphelion)).toEqual({
      line: 'rgba(12, 26, 48, 0.14)',
      lineStrong: 'rgba(12, 26, 48, 0.28)',
      fill: 'rgba(12, 26, 48, 0.06)',
      pressed: 'rgba(12, 26, 48, 0.12)',
      skeleton: 'rgba(12, 26, 48, 0.16)',
      glass: 'rgba(255, 255, 255, 0.55)',
      rim: 'rgba(255, 255, 255, 0.8)',
      overlay: 'rgba(12, 26, 48, 0.4)',
      gridDim: 'rgba(255, 255, 255, 0.4)',
      gridLit: 'rgba(138, 106, 74, 0.18)',
      moonShade: 'rgba(12, 26, 48, 0.42)',
      moonOutline: '#FFFFFF',
    });
  });
});

describe.each(themeIds)('%s contrast', (id) => {
  const palette = PALETTES[id];
  const spectrum = SPECTRUM[palette.scheme];
  const derived = deriveColors(palette);
  const all = backgrounds(palette);

  it('keeps text readable on surfaces, sky, and glass', () => {
    const { ink, inkSecondary } = palette;
    const { dangerText } = spectrum;
    expect(failures(id, { ink, inkSecondary, dangerText }, all, TEXT_AA)).toEqual([]);
  });

  it('keeps ink and inkSecondary readable on pressed', () => {
    // A pressed glass surface shows `pressed` in place of `glass`, never on top of it.
    const pressed = opaqueBackgrounds(palette).map(([name, color]): [string, Rgb] => [
      `pressed on ${name}`,
      over(derived.pressed, color),
    ]);
    const { ink, inkSecondary } = palette;
    expect(failures(id, { ink, inkSecondary }, pressed, TEXT_AA)).toEqual([]);
  });

  it('keeps button labels readable', () => {
    const quiet = all.map(([name, color]): [string, Rgb] => [
      `fill on ${name}`,
      over(derived.fill, color),
    ]);
    expect([
      ...failures(id, { onCta: palette.onCta }, [['cta', solid(palette.cta)]], TEXT_AA),
      ...failures(id, { onDanger: spectrum.onDanger }, [['danger', solid(spectrum.danger)]], TEXT_AA),
      ...failures(id, { ink: palette.ink }, quiet, TEXT_AA),
    ]).toEqual([]);
  });

  it('keeps spectrum graphics and control borders visible', () => {
    const { protein, carbs, fat, effort, recovery, danger } = spectrum;
    const graphics = {
      protein,
      carbs,
      fat,
      effort,
      recovery,
      danger,
      controlBorder: palette.controlBorder,
    };
    expect(failures(id, graphics, all, GRAPHIC_AA)).toEqual([]);
  });

  it('separates each macro moon from its outline', () => {
    const { protein, carbs, fat } = spectrum;
    const outline: [string, Rgb][] = [['moonOutline', solid(derived.moonOutline)]];
    expect(failures(id, { protein, carbs, fat }, outline, GRAPHIC_AA)).toEqual([]);
  });
});
