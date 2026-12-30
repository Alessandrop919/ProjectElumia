import { render, screen } from '@testing-library/react-native';
import * as ReactNative from 'react-native';

import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { MUSCLE_GROUP_OPTIONS } from '@/features/workouts/exercise-options';
import { MuscleFigure, type MuscleGroupFigureKind } from '@/ui/figures/MuscleFigure';
import { strokeWidthFor } from '@/ui/figures/projection';
import { deriveColors, PALETTES } from '@/ui/tokens';

const paths = () => screen.container.queryAll((node) => node.type === 'RNSVGPath');
const svgViews = () => screen.container.queryAll((node) => node.type === 'RNSVGSvgView');
const paint = (color: string) => ({ type: 0, payload: ReactNative.processColor(color) });

function extractPathPoints(d: string): [number, number][] {
  const points: [number, number][] = [];
  const commands = d.match(/[MLCAZ][^MLCAZ]*/g) ?? [];

  for (const segment of commands) {
    const cmd = segment[0];
    if (cmd === 'Z') {
      continue;
    }
    const nums = (segment.slice(1).match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
    if (cmd === 'M' || cmd === 'L' || cmd === 'C') {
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

describe('MuscleFigure', () => {
  beforeEach(() => {
    jest.spyOn(ReactNative, 'useColorScheme').mockReturnValue('light');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('covers every muscle group in MUSCLE_GROUP_OPTIONS including cardio with distinct in-bounds paths', async () => {
    const groups = MUSCLE_GROUP_OPTIONS.map((option) => option.value);
    expect(groups).toHaveLength(8);
    expect(groups).toContain('cardio');

    const serialized = new Map<MuscleGroupFigureKind, string[]>();

    for (const group of groups) {
      await render(
        <ThemeProvider>
          <MuscleFigure group={group} testID={`muscle-${group}`} />
        </ThemeProvider>,
      );

      const groupPaths = paths();
      expect(groupPaths.length).toBeGreaterThan(0);

      for (const node of groupPaths) {
        const d = node.props.d as string;
        expect(typeof d).toBe('string');
        expect(d.length).toBeGreaterThan(0);
        expect(d).not.toMatch(/NaN|undefined/);
        expect(node.props.strokeLinecap).toBe(1);
        expect(node.props.strokeLinejoin).toBe(1);
        expect(node.props.strokeWidth).toBeCloseTo(strokeWidthFor(120, 48), 5);

        const coords = extractPathPoints(d);
        expect(coords.length).toBeGreaterThan(0);
        for (const [x, y] of coords) {
          expect(x).toBeGreaterThanOrEqual(0);
          expect(x).toBeLessThanOrEqual(120);
          expect(y).toBeGreaterThanOrEqual(0);
          expect(y).toBeLessThanOrEqual(120);
        }
      }

      serialized.set(
        group,
        groupPaths.map((node) => node.props.d as string),
      );
    }

    const uniqueFingerprints = new Set(Array.from(serialized.values()).map((ds) => ds.join('|')));
    expect(uniqueFingerprints.size).toBe(groups.length);
  });

  it('uses theme tokens for solid sky faces, inkSecondary edges, and lineStrong creases', async () => {
    const skyPaint = paint(PALETTES.aphelion.sky);
    const inkSecondaryPaint = paint(PALETTES.aphelion.inkSecondary);
    const lineStrongPaint = paint(deriveColors(PALETTES.aphelion).lineStrong);

    for (const { value } of MUSCLE_GROUP_OPTIONS) {
      await render(
        <ThemeProvider>
          <MuscleFigure group={value} />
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

  it.each([24, 32, 48, 80])('scales width, height, and strokeWidth cleanly at size %i', async (size) => {
    await render(
      <ThemeProvider>
        <MuscleFigure group="cardio" size={size} />
      </ThemeProvider>,
    );

    expect(svgViews()[0].props).toMatchObject({
      bbWidth: size,
      bbHeight: size,
      vbWidth: 120,
      vbHeight: 120,
    });
    expect(paths()[0].props.strokeWidth).toBeCloseTo(strokeWidthFor(120, size), 5);
  });

  it.each([undefined, ''])('is hidden from screen readers when label is %j', async (label) => {
    await render(
      <ThemeProvider>
        <MuscleFigure group="chest" testID="muscle-figure" label={label} />
      </ThemeProvider>,
    );

    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.queryByTestId('muscle-figure')).toBeNull();
    expect(screen.getByTestId('muscle-figure', { includeHiddenElements: true })).toBeTruthy();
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
        <MuscleFigure group="full_body" testID="muscle-figure" label="Full body" />
      </ThemeProvider>,
    );

    expect(screen.getByRole('img', { name: 'Full body' })).toBeOnTheScreen();
    expect(screen.getByTestId('muscle-figure')).toBeOnTheScreen();
    expect(screen.toJSON()).toMatchObject({
      props: {
        accessible: true,
        role: 'img',
        'aria-label': 'Full body',
        'aria-hidden': false,
      },
    });
  });
});
