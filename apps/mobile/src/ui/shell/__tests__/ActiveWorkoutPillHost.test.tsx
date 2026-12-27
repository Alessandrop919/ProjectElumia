import { act, fireEvent, render, renderHook, screen } from '@testing-library/react-native';
import { router, useSegments } from 'expo-router';
import * as ReactNative from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { type LiveWorkout, startLiveWorkout } from '@/features/workouts/live-workout';
import { liveWorkoutStore } from '@/features/workouts/live-workout-store';
import { ActiveWorkoutPillHost } from '@/ui/shell/ActiveWorkoutPillHost';
import { usePillSpace } from '@/ui/shell/pill-space';
import { PALETTES, SPACING } from '@/ui/tokens';

jest.mock('expo-router', () => ({ useSegments: jest.fn(), router: { navigate: jest.fn() } }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: jest.fn() }));

const NOW = 1_700_000_000_000;
const originalWindow = ReactNative.Dimensions.get('window');
const setWindowWidth = (width: number) =>
  ReactNative.Dimensions.set({ window: { ...originalWindow, width } });
const setInsets = (insets: object) =>
  (useSafeAreaInsets as jest.Mock).mockReturnValue({
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    ...insets,
  });
const setSegments = (segments: string[]) => (useSegments as jest.Mock).mockReturnValue(segments);
const areaStyle = () =>
  ReactNative.StyleSheet.flatten(screen.getByTestId('active-workout-pill-area').props.style);
const label = () => screen.getByTestId('active-workout-pill').props.accessibilityLabel;

function workout(change: Partial<LiveWorkout> = {}): LiveWorkout {
  const set = {
    repsInput: '8',
    weightInput: '60',
    durationInput: '',
    distanceInput: '',
    rpeInput: '',
  };
  return {
    ...startLiveWorkout({ unitSystem: 'metric' }, NOW - 65_000),
    title: 'Push day',
    blocks: [
      {
        localId: 'b1',
        exerciseId: 'bench',
        exerciseSlug: null,
        exerciseName: 'Bench press',
        modality: 'strength',
        muscleGroup: 'chest',
        equipment: 'barbell',
        showRpe: false,
        sets: [
          { ...set, localId: 's1' },
          { ...set, localId: 's2' },
        ],
      },
    ],
    completedSetIds: ['s1'],
    currentSetId: 's2',
    ...change,
  };
}

const start = (change?: Partial<LiveWorkout>) =>
  act(() => void liveWorkoutStore.start('user-a', workout(change)));

const renderHost = (sky = false) =>
  render(
    <ThemeProvider>
      <ActiveWorkoutPillHost userId="user-a" sky={sky} />
    </ThemeProvider>,
  );

const measure = (height: number) =>
  fireEvent(screen.getByTestId('active-workout-pill-area'), 'layout', {
    nativeEvent: { layout: { height } },
  });

describe('ActiveWorkoutPillHost', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: NOW });
    jest.clearAllMocks();
    setWindowWidth(390);
    setInsets({});
    setSegments(['(app)', 'home']);
    jest.spyOn(ReactNative, 'useColorScheme').mockReturnValue('light');
  });

  afterEach(async () => {
    await act(() => liveWorkoutStore.clear());
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  afterAll(() => ReactNative.Dimensions.set({ window: originalWindow }));

  it('shows nothing without a workout, and appears when one starts', async () => {
    await renderHost();
    expect(screen.queryByTestId('active-workout-pill')).toBeNull();

    await start();

    expect(label()).toBe('Push day, 1 of 2 sets done, 01:05 elapsed');
  });

  it.each([
    [['(app)', 'home'], true],
    [['(app)', 'workouts'], true],
    [['(app)', 'workouts', 'exercises'], true],
    [['(app)', 'nutrition'], true],
    [['(app)', 'profile'], true],
    [['(app)', 'workouts', 'live'], false],
    [['(app)', 'workouts', 'new'], false],
    [['(app)', 'workouts', '[id]'], false],
    [['(app)', 'workouts', 'templates', '[id]', 'start'], false],
    [['(app)', 'workouts', 'templates', '[id]', 'edit'], false],
    [['(app)', 'nutrition', 'lookup'], false],
  ])('on %j shows the pill: %s', async (segments, shown) => {
    setSegments(segments);
    await start();
    await renderHost();

    expect(Boolean(screen.queryByTestId('active-workout-pill'))).toBe(shown);
    expect(Boolean(screen.queryByTestId('active-workout-pill-area'))).toBe(shown);
  });

  it('counts the time on, and leaves with the workout', async () => {
    await start();
    await renderHost();

    await act(() => jest.advanceTimersByTime(2000));
    expect(label()).toContain('01:07 elapsed');

    await act(() => liveWorkoutStore.clear());
    expect(screen.queryByTestId('active-workout-pill')).toBeNull();
  });

  it.each([
    [-1, '01:05 elapsed'],
    [0, '01:05 elapsed'],
    [1, '00:01 rest'],
    [90_000, '01:30 rest'],
    // A clock behind the start of the rest never reads more than the whole of it.
    [90_001, '01:30 rest'],
  ])('with the rest ending %i ms from now reads %s', async (ms, time) => {
    await start({ rest: { setId: 's1', restEndsAt: NOW + ms, totalSeconds: 90 } });
    await renderHost();

    expect(label()).toBe(`Push day, 1 of 2 sets done, ${time}`);
  });

  it('names an untitled workout', async () => {
    await start({ title: '  ' });
    await renderHost();

    expect(label()).toMatch(/^Workout, /);
  });

  it('returns to the workout', async () => {
    await start();
    await renderHost();

    await fireEvent.press(screen.getByTestId('active-workout-pill'));

    expect(router.navigate).toHaveBeenCalledWith('/(app)/workouts/live', { withAnchor: true });
  });

  it('reports its measured height and takes it back when hidden', async () => {
    const { result } = await renderHook(() => usePillSpace());
    await start();
    const view = await renderHost();

    await measure(68);
    expect(result.current).toBe(68);
    await measure(131);
    expect(result.current).toBe(131);

    setSegments(['(app)', 'workouts', 'live']);
    await view.rerender(
      <ThemeProvider>
        <ActiveWorkoutPillHost userId="user-a" />
      </ThemeProvider>,
    );
    expect(result.current).toBe(0);
  });

  it.each([959, 960])('pads itself for the dock at width %i', async (width) => {
    setWindowWidth(width);
    setInsets({ bottom: 34, left: 40, right: 20 });
    await start();
    await renderHost();

    expect(areaStyle()).toMatchObject(
      width < 960
        ? { paddingBottom: 0, paddingLeft: 40, paddingRight: 20 }
        : { paddingBottom: 34, paddingLeft: 40 + 84 + SPACING.md, paddingRight: 20 },
    );
  });

  it('continues the sky only when asked', async () => {
    await start();
    const view = await renderHost();
    expect(areaStyle().backgroundColor).toBeUndefined();

    await view.rerender(
      <ThemeProvider>
        <ActiveWorkoutPillHost userId="user-a" sky />
      </ThemeProvider>,
    );
    expect(areaStyle().backgroundColor).toBe(PALETTES.aphelion.horizon);
  });
});
