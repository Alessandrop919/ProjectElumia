import { render, screen } from '@testing-library/react-native';
import * as ReactNative from 'react-native';

import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { MealFigure, type MealFigureKind } from '@/ui/figures/MealFigure';
import { createProjection, RISE, SQUASH, strokeWidthFor } from '@/ui/figures/projection';
import { deriveColors, PALETTES } from '@/ui/tokens';

const MEALS: readonly MealFigureKind[] = ['breakfast', 'lunch', 'dinner', 'snacks'];

const paths = () => screen.container.queryAll((node) => node.type === 'RNSVGPath');
const svgViews = () => screen.container.queryAll((node) => node.type === 'RNSVGSvgView');
const paint = (color: string) => ({ type: 0, payload: ReactNative.processColor(color) });

describe('projection helpers', () => {
  it('uses 45-degree azimuth with SQUASH=0.5 and RISE=sqrt(0.75)', () => {
    expect(SQUASH).toBe(0.5);
    expect(RISE).toBeCloseTo(Math.sqrt(0.75), 10);

    const p = createProjection({ origin: { x: 200, y: 196 }, scale: 1.75 });
    expect(p.project(0, 0, 0)).toEqual({ x: 200, y: 196 });
    expect(strokeWidthFor(120, 48)).toBeCloseTo(2.5, 10);
    expect(p.box(0, 0, 0, 10, 10, 10)).toHaveLength(3);
    expect(p.ring(0, 0, 0, 10)).toContain('A');
  });
});

describe('MealFigure', () => {
  beforeEach(() => {
    jest.spyOn(ReactNative, 'useColorScheme').mockReturnValue('light');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('renders distinct non-empty SVG paths for all four meals', async () => {
    const serialized = new Map<MealFigureKind, string[]>();

    for (const meal of MEALS) {
      await render(
        <ThemeProvider>
          <MealFigure meal={meal} testID={`meal-${meal}`} />
        </ThemeProvider>,
      );

      const mealPaths = paths();
      expect(mealPaths.length).toBeGreaterThan(0);

      for (const node of mealPaths) {
        expect(typeof node.props.d).toBe('string');
        expect(node.props.d.length).toBeGreaterThan(0);
        expect(node.props.d).not.toMatch(/NaN|undefined/);
        expect(node.props.strokeLinecap).toBe(1);
        expect(node.props.strokeLinejoin).toBe(1);
        expect(node.props.strokeWidth).toBeCloseTo(strokeWidthFor(120, 48), 5);
      }

      serialized.set(
        meal,
        mealPaths.map((node) => node.props.d as string),
      );
    }

    const uniqueFingerprints = new Set(Array.from(serialized.values()).map((ds) => ds.join('|')));
    expect(uniqueFingerprints.size).toBe(MEALS.length);
  });

  it('uses theme tokens for solid sky faces, inkSecondary edges, and lineStrong creases', async () => {
    await render(
      <ThemeProvider>
        <MealFigure meal="breakfast" />
      </ThemeProvider>,
    );

    const renderedPaths = paths();
    const skyPaint = paint(PALETTES.aphelion.sky);
    const inkSecondaryPaint = paint(PALETTES.aphelion.inkSecondary);
    const lineStrongPaint = paint(deriveColors(PALETTES.aphelion).lineStrong);
    const edgePaths = renderedPaths.filter((node) => node.props.fill !== null);
    const openPaths = renderedPaths.filter((node) => node.props.fill === null);
    const creasePaths = openPaths.filter(
      (node) => JSON.stringify(node.props.stroke) === JSON.stringify(lineStrongPaint),
    );

    expect(edgePaths.length).toBeGreaterThan(0);
    expect(openPaths.length).toBeGreaterThan(0);
    expect(creasePaths.length).toBeGreaterThan(0);
    for (const edge of edgePaths) {
      expect(edge.props.fill).toEqual(skyPaint);
      expect(edge.props.stroke).toEqual(inkSecondaryPaint);
    }
    for (const open of openPaths) {
      expect([inkSecondaryPaint, lineStrongPaint]).toContainEqual(open.props.stroke);
    }
  });

  it.each([24, 48, 80])('scales width, height, and strokeWidth cleanly at size %i', async (size) => {
    await render(
      <ThemeProvider>
        <MealFigure meal="dinner" size={size} />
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
        <MealFigure meal="lunch" testID="meal-figure" label={label} />
      </ThemeProvider>,
    );

    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.queryByTestId('meal-figure')).toBeNull();
    expect(screen.getByTestId('meal-figure', { includeHiddenElements: true })).toBeTruthy();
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
        <MealFigure meal="snacks" testID="meal-figure" label="Snacks" />
      </ThemeProvider>,
    );

    expect(screen.getByRole('img', { name: 'Snacks' })).toBeOnTheScreen();
    expect(screen.getByTestId('meal-figure')).toBeOnTheScreen();
    expect(screen.toJSON()).toMatchObject({
      props: {
        accessible: true,
        role: 'img',
        'aria-label': 'Snacks',
        'aria-hidden': false,
      },
    });
  });
});
