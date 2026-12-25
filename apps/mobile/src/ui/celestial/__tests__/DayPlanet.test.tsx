import { act, render, screen } from '@testing-library/react-native';
import { useEffect } from 'react';
import * as ReactNative from 'react-native';
import * as Reanimated from 'react-native-reanimated';

import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { DayPlanet, type DayPlanetProps } from '@/ui/celestial/DayPlanet';
import { litPath } from '@/ui/celestial/geometry';
import * as motion from '@/ui/motion';

const planet = (props: DayPlanetProps) => (
  <ThemeProvider>
    <DayPlanet {...props} />
  </ThemeProvider>
);

const label = () => screen.getByRole('img').props['aria-label'];
const lit = () => screen.queryByTestId('day-planet-lit');
const ring = () => screen.queryByTestId('day-planet-ring');

describe('DayPlanet', () => {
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

  it.each<[DayPlanetProps, string]>([
    [{ calories: 1200, target: 2000 }, '1,200 of 2,000 kilocalories, 60 percent lit'],
    [{ calories: 0, target: 2000 }, '0 of 2,000 kilocalories, 0 percent lit'],
    [{ calories: 2000, target: 2000 }, '2,000 of 2,000 kilocalories, 100 percent lit'],
    [{ calories: 2001, target: 2000 }, '2,001 of 2,000 kilocalories, 1 over target'],
    [{ calories: 1200, target: null }, '1,200 kilocalories, no calorie target'],
    [{ calories: 1200, target: 0 }, '1,200 kilocalories, no calorie target'],
    [{ calories: null, target: 2000 }, 'No calorie data'],
  ])('has a text equivalent for %j', async (props, text) => {
    await render(planet(props));

    expect(label()).toBe(text);
  });

  it.each<[string, number, number | null]>([
    ['zero', 0, 2000],
    ['no target', 1200, null],
  ])('stays dark with %s', async (_, calories, target) => {
    await render(planet({ calories, target }));

    expect(lit()).toBeNull();
    expect(screen.queryByTestId('day-planet-grid-lit')).toBeNull();
    expect(screen.getByTestId('day-planet-grid-dim')).toBeOnTheScreen();
  });

  it.each([
    [1200, 0.6],
    [2000, 1],
    [2600, 1],
  ])('lights the share of %d kilocalories, never more than the disc', async (calories, share) => {
    await render(planet({ calories, target: 2000 }));

    expect(lit()).toHaveProp('d', litPath(share, 88));
  });

  it('follows a new value', async () => {
    const move = jest.spyOn(motion, 'moveTo');
    await render(planet({ calories: 0, target: 2000 }));
    await screen.rerender(planet({ calories: 500, target: 2000 }));
    // `scheduleOnRN` is a microtask, which the fake timers hold back.
    await act(() => jest.runOnlyPendingTimers());

    expect(move).toHaveBeenLastCalledWith(0.25, 'spring');
    expect(lit()).toHaveProp('d', litPath(0.25, 88));
  });

  it.each([1800, 2600])('shows no ring on the first render at %d', async (calories) => {
    await render(planet({ calories, target: 2000 }));

    expect(ring()).toBeNull();
  });

  it('shows the ring at 90% upwards, not below it, and once per crossing', async () => {
    await render(planet({ calories: 1000, target: 2000 }));
    await screen.rerender(planet({ calories: 1798, target: 2000 }));
    expect(ring()).toBeNull();

    await screen.rerender(planet({ calories: 1800, target: 2000 }));
    expect(ring()).not.toBeNull();

    await act(() => jest.advanceTimersByTime(1399));
    expect(ring()).not.toBeNull();
    await act(() => jest.advanceTimersByTime(1));
    expect(ring()).toBeNull();

    await screen.rerender(planet({ calories: 2200, target: 2000 }));
    expect(ring()).toBeNull();

    await screen.rerender(planet({ calories: 1798, target: 2000 }));
    expect(ring()).toBeNull();
    await screen.rerender(planet({ calories: 1800, target: 2000 }));
    expect(ring()).not.toBeNull();
  });

  it.each<[string, DayPlanetProps]>([
    ['target', { calories: 1900, target: null }],
    ['data', { calories: null, target: 2000 }],
  ])('shows no ring when the %s arrives already above 90%%', async (_, before) => {
    await render(planet(before));
    await screen.rerender(planet({ calories: 1900, target: 2000 }));

    expect(ring()).toBeNull();
  });

  it('shows no ring with reduce motion', async () => {
    jest.spyOn(Reanimated, 'useReducedMotion').mockReturnValue(true);
    await render(planet({ calories: 1000, target: 2000 }));
    await screen.rerender(planet({ calories: 1900, target: 2000 }));

    expect(ring()).toBeNull();
  });
});
