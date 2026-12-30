import { render, screen } from '@testing-library/react-native';
import * as ReactNative from 'react-native';

import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { EmptyFigure, type EmptyFigureKind } from '@/ui/figures/EmptyFigure';
import { strokeWidthFor } from '@/ui/figures/projection';
import { deriveColors, PALETTES } from '@/ui/tokens';

const KINDS: readonly EmptyFigureKind[] = ['horizon', 'logbook', 'workouts', 'foods', 'meals'];

const paths = () => screen.container.queryAll((node) => node.type === 'RNSVGPath');
const svgViews = () => screen.container.queryAll((node) => node.type === 'RNSVGSvgView');
const paint = (color: string) => ({ type: 0, payload: ReactNative.processColor(color) });

function extractPathPoints(d: string): [number, number][] {
  const points: [number, number][] = [];
  const commands = d.match(/[MLQCAZ][^MLQCAZ]*/g) ?? [];

  for (const segment of commands) {
    const cmd = segment[0];
    if (cmd === 'Z') {
      continue;
    }
    const nums = (segment.slice(1).match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
    if (cmd === 'M' || cmd === 'L' || cmd === 'Q' || cmd === 'C') {
      for (let i = 0; i + 1 < nums.length; i += 2) {
        points.push([nums[i], nums[i + 1]]);
      }
    } else if (cmd === 'A') {
      for (let i = 0; i + 6 < nums.length; i += 7) {
        points.push([nums[i + 5], nums[i + 6]]);
      }
    }
  }

  return points;
}

describe('EmptyFigure', () => {
  beforeEach(() => {
    jest.spyOn(ReactNative, 'useColorScheme').mockReturnValue('light');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('defaults to horizon and renders distinct valid SVG paths within viewBox bounds for all five kinds', async () => {
    await render(
      <ThemeProvider>
        <EmptyFigure testID="empty-default" />
      </ThemeProvider>,
    );
    const defaultFingerprint = paths()
      .map((node) => node.props.d as string)
      .join('|');

    const serialized = new Map<EmptyFigureKind, string[]>();

    for (const kind of KINDS) {
      await render(
        <ThemeProvider>
          <EmptyFigure kind={kind} testID={`empty-${kind}`} />
        </ThemeProvider>,
      );

      const kindPaths = paths();
      expect(kindPaths.length).toBeGreaterThan(0);

      for (const node of kindPaths) {
        const d = node.props.d as string;
        expect(typeof d).toBe('string');
        expect(d.length).toBeGreaterThan(0);
        expect(d).not.toMatch(/NaN|undefined/);
        expect(node.props.strokeLinecap).toBe(1);
        expect(node.props.strokeLinejoin).toBe(1);
        expect(node.props.strokeWidth).toBeCloseTo(strokeWidthFor(400, 270), 5);

        const coords = extractPathPoints(d);
        expect(coords.length).toBeGreaterThan(0);
        for (const [x, y] of coords) {
          expect(x).toBeGreaterThanOrEqual(0);
          expect(x).toBeLessThanOrEqual(400);
          expect(y).toBeGreaterThanOrEqual(0);
          expect(y).toBeLessThanOrEqual(320);
        }
      }

      serialized.set(
        kind,
        kindPaths.map((node) => node.props.d as string),
      );
    }

    expect(serialized.get('horizon')?.join('|')).toBe(defaultFingerprint);
    const uniqueFingerprints = new Set(Array.from(serialized.values()).map((ds) => ds.join('|')));
    expect(uniqueFingerprints.size).toBe(KINDS.length);
  });

  it('uses theme tokens for solid sky faces, inkSecondary edges, and lineStrong creases', async () => {
    const skyPaint = paint(PALETTES.aphelion.sky);
    const inkSecondaryPaint = paint(PALETTES.aphelion.inkSecondary);
    const lineStrongPaint = paint(deriveColors(PALETTES.aphelion).lineStrong);

    for (const kind of KINDS) {
      await render(
        <ThemeProvider>
          <EmptyFigure kind={kind} />
        </ThemeProvider>,
      );

      const renderedPaths = paths();
      const edgePaths = renderedPaths.filter((node) => node.props.fill !== null);
      const openPaths = renderedPaths.filter((node) => node.props.fill === null);
      const creasePaths = openPaths.filter(
        (node) => JSON.stringify(node.props.stroke) === JSON.stringify(lineStrongPaint),
      );

      expect(edgePaths.length).toBeGreaterThan(0);
      expect(creasePaths.length).toBeGreaterThan(0);
      for (const edge of edgePaths) {
        expect(edge.props.fill).toEqual(skyPaint);
        expect(edge.props.stroke).toEqual(inkSecondaryPaint);
      }
      for (const open of openPaths) {
        expect([inkSecondaryPaint, lineStrongPaint]).toContainEqual(open.props.stroke);
      }
    }
  });

  it.each([
    [34, 27.2],
    [140, 112],
    [270, 216],
  ])('scales width, 5:4 height, and strokeWidth cleanly at size %i', async (size, expectedHeight) => {
    await render(
      <ThemeProvider>
        <EmptyFigure kind="foods" size={size} />
      </ThemeProvider>,
    );

    expect(svgViews()[0].props.bbWidth).toBe(size);
    expect(svgViews()[0].props.bbHeight).toBeCloseTo(expectedHeight, 5);
    expect(svgViews()[0].props).toMatchObject({
      vbWidth: 400,
      vbHeight: 320,
    });
    expect(paths()[0].props.strokeWidth).toBeCloseTo(strokeWidthFor(400, size), 5);
  });

  it.each([undefined, ''])('is hidden from screen readers when label is %j', async (label) => {
    await render(
      <ThemeProvider>
        <EmptyFigure kind="horizon" testID="empty-figure" label={label} />
      </ThemeProvider>,
    );

    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.queryByTestId('empty-figure')).toBeNull();
    expect(screen.getByTestId('empty-figure', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.toJSON()).toMatchObject({
      props: {
        accessible: false,
        'aria-hidden': true,
      },
    });
  });

  it('exposes an img accessibility role and aria-label when label is provided', async () => {
    await render(
      <ThemeProvider>
        <EmptyFigure kind="logbook" testID="empty-figure" label="Open logbook" />
      </ThemeProvider>,
    );

    expect(screen.getByRole('img', { name: 'Open logbook' })).toBeOnTheScreen();
    expect(screen.getByTestId('empty-figure')).toBeOnTheScreen();
    expect(screen.toJSON()).toMatchObject({
      props: {
        accessible: true,
        role: 'img',
        'aria-label': 'Open logbook',
        'aria-hidden': false,
      },
    });
  });
});
