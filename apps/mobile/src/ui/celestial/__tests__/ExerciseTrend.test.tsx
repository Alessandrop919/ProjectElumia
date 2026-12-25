import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useEffect } from 'react';
import * as ReactNative from 'react-native';
import { GestureHandlerRootView, State } from 'react-native-gesture-handler';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';
import * as Reanimated from 'react-native-reanimated';

import { ThemeProvider } from '@/features/theme/ThemeProvider';
import {
  ExerciseTrend,
  type ExerciseTrendProps,
  type TrendPoint,
} from '@/ui/celestial/ExerciseTrend';
import { starPath } from '@/ui/celestial/geometry';

const a: TrendPoint = { id: 'a', date: '1 Dec', value: 70 };
const b: TrendPoint = { id: 'b', date: '8 Dec', value: 75, record: true };
const c: TrendPoint = { id: 'c', date: '15 Dec', value: 72.5 };
const THREE = [a, b, c];

const trend = (points: readonly TrendPoint[], props: Partial<ExerciseTrendProps> = {}) => (
  <ThemeProvider>
    <GestureHandlerRootView>
      <ExerciseTrend testID="t" label="Bench press" unit="kg" points={points} {...props} />
    </GestureHandlerRootView>
  </ThemeProvider>
);

const chart = () => screen.getByTestId('t-chart');
const value = () => screen.getByTestId('t-value');
const date = () => screen.getByTestId('t-date');
const radius = (id: string) => screen.getByTestId(`trend-dot-${id}`).props.r;
const starD = (id: string) => screen.getByTestId(`trend-star-${id}`).props.d;

// The chart is drawn twice as wide as its 340 units: the points are at 36, 340, and 644.
const layout = (width = 680) =>
  fireEvent(chart(), 'layout', { nativeEvent: { layout: { width, height: width * 0.4 } } });

const tap = (x: number) =>
  act(async () => {
    fireGestureHandler(getByGestureTestId('t-chart-tap'), [
      { state: State.BEGAN, x },
      { state: State.ACTIVE, x },
      { state: State.END, x },
    ]);
  });

const drag = (...xs: number[]) =>
  act(async () => {
    fireGestureHandler(getByGestureTestId('t-chart-drag'), [
      { state: State.BEGAN, x: xs[0] },
      ...xs.map((x) => ({ state: State.ACTIVE, x })),
      { state: State.END, x: xs[xs.length - 1] },
    ]);
  });

describe('ExerciseTrend', () => {
  beforeEach(() => {
    jest.spyOn(ReactNative, 'useColorScheme').mockReturnValue('light');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each<[string, TrendPoint[]]>([
    ['no session', []],
    ['only sessions without a value', [{ ...a, value: null }]],
  ])('shows the empty state with %s', async (_, points) => {
    await render(trend(points));

    expect(screen.getByTestId('t-empty')).toHaveTextContent('No sessions yet');
    expect(screen.queryByTestId('t-chart')).toBeNull();
    expect(screen.queryByTestId('t-value')).toBeNull();
  });

  it('centres one session, with no line', async () => {
    await render(trend([a]));

    // react-native-svg turns `transform` into `[scaleX, 0, 0, scaleY, x, y]`.
    expect(screen.getByTestId('trend-dot-a').props.matrix[4]).toBe(170);
    expect(screen.queryAllByTestId(/^trend-link-/)).toHaveLength(0);
    expect(value()).toHaveTextContent('70 kg');
    expect(date()).toHaveTextContent('1 Dec');
  });

  it('draws equal values at mid height', async () => {
    await render(trend([a, { ...c, value: a.value }]));

    for (const id of ['a', 'c']) {
      expect(screen.getByTestId(`trend-dot-${id}`).props.matrix[5]).toBe(66);
    }
  });

  it('starts on the newest session, with records as stars and the others as dots', async () => {
    await render(trend(THREE));

    expect(value()).toHaveTextContent('72.5 kg');
    expect(date()).toHaveTextContent('15 Dec');
    expect(screen.queryByTestId('trend-dot-b')).toBeNull();
    expect(screen.queryByTestId('trend-star-a')).toBeNull();
    expect([radius('a'), radius('c')]).toEqual([3.2, 5]);
    expect(starD('b')).toBe(starPath(10));
    expect(screen.queryAllByTestId(/^trend-link-/)).toHaveLength(2);
  });

  it.each([
    [-50, '1 Dec'],
    [0, '1 Dec'],
    [187, '1 Dec'],
    [189, '8 Dec · personal record'],
    [491, '8 Dec · personal record'],
    [493, '15 Dec'],
    [900, '15 Dec'],
  ])('selects the nearest session for a touch at %i', async (x, shown) => {
    await render(trend(THREE));
    await layout();

    await tap(x);

    expect(date()).toHaveTextContent(shown);
  });

  it('ignores a touch before the chart has a width', async () => {
    await render(trend(THREE));

    await tap(36);

    expect(date()).toHaveTextContent('15 Dec');
  });

  it('follows a sideways drag', async () => {
    await render(trend(THREE));
    await layout();

    await drag(340, 36);

    expect(date()).toHaveTextContent('1 Dec');
    expect(radius('a')).toBe(5);
    expect(starD('b')).toBe(starPath(10));
  });

  it('leaves a vertical drag to the page, natively and in a browser', async () => {
    await render(trend(THREE));

    const { config } = getByGestureTestId('t-chart-drag') as unknown as {
      config: Record<string, unknown>;
    };
    expect(config).toMatchObject({
      activeOffsetXStart: -10,
      activeOffsetXEnd: 10,
      failOffsetYStart: -10,
      failOffsetYEnd: 10,
    });
    expect(chart().parent?.props.touchAction).toBe('pan-y');
    // Each gesture carries it too: updating a gesture drops the one set by the detector.
    for (const id of ['t-chart-drag', 't-chart-tap']) {
      expect(getByGestureTestId(id)).toHaveProperty('config.touchAction', 'pan-y');
    }
  });

  it('moves the guide to the selected session', async () => {
    jest.spyOn(Reanimated, 'useAnimatedReaction').mockImplementation((prepare, react) => {
      useEffect(() => react(prepare(), null));
    });
    jest.useFakeTimers();
    await render(trend(THREE));
    await layout();

    await tap(36);
    await act(() => jest.runOnlyPendingTimers());

    expect(screen.getByTestId('trend-guide').props.x1).toBe(18);
    jest.useRealTimers();
  });

  it('is adjustable by a native screen reader and stops at both ends', async () => {
    await render(trend(THREE));
    const send = (actionName: string) =>
      fireEvent(chart(), 'accessibilityAction', { nativeEvent: { actionName } });

    expect(chart()).toHaveProp('accessibilityRole', 'adjustable');
    expect(chart()).toHaveProp('accessibilityLabel', 'Bench press');
    await send('increment');
    expect(chart().props.accessibilityValue).toEqual({ text: '15 Dec, 72.5 kg' });
    await send('decrement');
    expect(chart().props.accessibilityValue).toEqual({ text: '8 Dec, 75 kg, personal record' });
    await send('decrement');
    await send('decrement');
    expect(date()).toHaveTextContent('1 Dec');
    await send('activate');
    expect(date()).toHaveTextContent('1 Dec');
  });

  it('is a slider moved by the arrow keys on web', async () => {
    jest.replaceProperty(ReactNative.Platform, 'OS', 'web');
    await render(trend(THREE));
    const preventDefault = jest.fn();
    const press = (key: string, modifier = {}) =>
      fireEvent(chart(), 'keyDown', { key, preventDefault, ...modifier });
    const slider = () => chart().props;

    expect(slider()).toMatchObject({
      role: 'slider',
      tabIndex: 0,
      'aria-valuemin': 0,
      'aria-valuemax': 2,
      'aria-valuenow': 2,
      'aria-valuetext': '15 Dec, 72.5 kg',
    });
    await press('ArrowRight');
    expect(slider()['aria-valuenow']).toBe(2);
    await press('ArrowLeft');
    expect(slider()['aria-valuenow']).toBe(1);
    await press('ArrowDown');
    await press('ArrowDown');
    expect(slider()['aria-valuenow']).toBe(0);
    await press('ArrowUp');
    expect(date()).toHaveTextContent('8 Dec · personal record');
    expect(preventDefault).toHaveBeenCalledTimes(5);

    await press('Tab');
    for (const modifier of [{ altKey: true }, { ctrlKey: true }, { metaKey: true }]) {
      await press('ArrowLeft', modifier);
    }
    expect(slider()['aria-valuenow']).toBe(1);
    expect(preventDefault).toHaveBeenCalledTimes(5);
  });

  it('keeps the selected session when points change, else falls back to the newest', async () => {
    await render(trend(THREE));
    await layout();
    await tap(340);

    await screen.rerender(trend([...THREE, { id: 'd', date: '22 Dec', value: 80 }]));
    expect(date()).toHaveTextContent('8 Dec · personal record');

    await screen.rerender(trend([a, c]));
    expect(date()).toHaveTextContent('15 Dec');

    await screen.rerender(trend([]));
    expect(screen.getByTestId('t-empty')).toBeOnTheScreen();

    await screen.rerender(trend([a]));
    expect(date()).toHaveTextContent('1 Dec');
  });
});
