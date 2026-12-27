import { act, render, screen } from '@testing-library/react-native';
import { useEffect } from 'react';
import * as ReactNative from 'react-native';
import * as Reanimated from 'react-native-reanimated';

import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { litPath } from '@/ui/celestial/geometry';
import { MoonPhase, type MoonPhaseProps } from '@/ui/celestial/MoonPhase';
import * as motion from '@/ui/motion';
import { PALETTES } from '@/ui/tokens';
import { deriveColors } from '@/ui/tokens/derived';

const moon = (props: MoonPhaseProps) => (
  <ThemeProvider>
    <MoonPhase {...props} />
  </ThemeProvider>
);

const label = () => screen.getByRole('img').props['aria-label'];
const lit = () => screen.queryByTestId('moon-lit');
const night = () => screen.queryByTestId('moon-night');
const today = () => screen.queryByTestId('moon-today');
const rim = () => screen.getByTestId('moon-rim');

describe('MoonPhase', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(ReactNative, 'useColorScheme').mockReturnValue('light');
    // The Reanimated mock never runs reactions: run it after each render, as a settled spring.
    jest.spyOn(Reanimated, 'useAnimatedReaction').mockImplementation((prepare, react) => {
      useEffect(() => react(prepare(), null));
    });
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it.each<[number, number, string]>([
    [-1, 0, 'Score 0 out of 100'],
    [0, 0, 'Score 0 out of 100'],
    [1, 0.01, 'Score 1 out of 100'],
    [50, 0.5, 'Score 50 out of 100'],
    [99, 0.99, 'Score 99 out of 100'],
    [100, 1, 'Score 100 out of 100'],
    [101, 1, 'Score 100 out of 100'],
  ])('lights and reads a score of %d', async (score, share, text) => {
    await render(moon({ score }));

    expect(label()).toBe(text);
    expect(night()).not.toBeNull();
    if (share === 0) expect(lit()).toBeNull();
    else expect(lit()).toHaveProp('d', litPath(share, 16));
  });

  it.each([null, undefined, NaN, Infinity, -Infinity])(
    'draws only an outline for a score of %s',
    async (score) => {
      await render(moon({ score }));

      expect(label()).toBe('No score');
      expect(night()).toBeNull();
      expect(lit()).toBeNull();
      expect(today()).toBeNull();
      expect(rim().props.strokeDasharray).toBeFalsy();
    },
  );

  it.each<[number | null, string]>([
    [62, 'Today, score 62 out of 100'],
    [null, 'Today, no score'],
  ])('rings today with a score of %s', async (score, text) => {
    await render(moon({ score, day: 'today' }));

    expect(label()).toBe(text);
    expect(today()).not.toBeNull();
  });

  it.each([null, 62])('dashes a future day, whatever its score (%s)', async (score) => {
    await render(moon({ score, day: 'future' }));

    expect(label()).toBe('Not here yet');
    expect(rim().props.strokeDasharray).toBeTruthy();
    expect(night()).toBeNull();
    expect(lit()).toBeNull();
    expect(today()).toBeNull();
  });

  // The light scheme above starts on `aphelion`.
  it.each<[MoonPhaseProps, 'controlBorder' | 'lineStrong']>([
    [{ score: null }, 'controlBorder'],
    [{ score: null, day: 'today' }, 'controlBorder'],
    [{ score: 62, day: 'future' }, 'controlBorder'],
    [{ score: 0 }, 'lineStrong'],
    [{ score: 62, day: 'today' }, 'lineStrong'],
  ])('outlines %j with %s', async (props, token) => {
    await render(moon(props));

    const palette = PALETTES.aphelion;
    const color =
      token === 'controlBorder' ? palette.controlBorder : deriveColors(palette).lineStrong;
    // react-native-svg hands the color down already processed.
    expect(rim().props.stroke).toEqual({ type: 0, payload: ReactNative.processColor(color) });
  });

  it('follows a new score with the spring', async () => {
    const move = jest.spyOn(motion, 'moveTo');
    await render(moon({ score: 0 }));
    await screen.rerender(moon({ score: 25 }));
    // `scheduleOnRN` is a microtask, which the fake timers hold back.
    await act(() => jest.runOnlyPendingTimers());

    expect(move).toHaveBeenLastCalledWith(0.25, 'spring');
    expect(lit()).toHaveProp('d', litPath(0.25, 16));
  });

  it('hides a decorative moon from screen readers, at the given size with the same line', async () => {
    await render(moon({ testID: 'm', score: 14, size: 190, decorative: true }));

    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.queryByTestId('m')).toBeNull();
    expect(screen.getByTestId('m', { includeHiddenElements: true })).toHaveProp('aria-hidden', true);
    const node = screen.getByTestId('moon-rim', { includeHiddenElements: true });
    // 0.9 of the 38 point moon, scaled down as the drawing is scaled up.
    expect(node.props.strokeWidth).toBeCloseTo((0.9 * 38) / 190);
  });
});
