import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AppState, type AppStateStatus, StyleSheet, Text } from 'react-native';

import { ThemeProvider } from '@/features/theme/ThemeProvider';
import {
  completeSet,
  getElapsedSeconds,
  getRestRemainingSeconds,
  type LiveWorkout,
  startLiveWorkout,
} from '@/features/workouts/live-workout';
import { RestTimer, type RestTimerProps } from '@/features/workouts/RestTimer';
import { useNow } from '@/lib/useNow';
import { MIN_TOUCH_TARGET } from '@/ui/tokens';

const START = new Date('2026-12-25T12:00:00Z').getTime();
const CIRCUMFERENCE = 2 * Math.PI * 15;

async function renderTimer(props: Partial<RestTimerProps> = {}) {
  await render(
    <ThemeProvider>
      <RestTimer remaining={72} total={90} onExtend={jest.fn()} onSkip={jest.fn()} {...props} />
    </ThemeProvider>,
  );
}

const arcOffset = () => screen.getByTestId('rest-timer-arc', { includeHiddenElements: true }).props.strokeDashoffset;

describe('RestTimer', () => {
  it('shows the time left, the ring, and both actions with targets of 44', async () => {
    const onExtend = jest.fn();
    const onSkip = jest.fn();
    await renderTimer({ onExtend, onSkip });

    expect(screen.getByTestId('rest-timer-time')).toHaveTextContent('01:12 rest');
    expect(arcOffset()).toBeCloseTo(CIRCUMFERENCE * (1 - 72 / 90));
    await fireEvent.press(screen.getByRole('button', { name: 'Add 15 s to rest' }));
    expect(onExtend).toHaveBeenCalledTimes(1);
    expect(onSkip).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Skip rest' }));
    expect(onSkip).toHaveBeenCalledTimes(1);
    for (const id of ['rest-timer-extend', 'rest-timer-skip']) {
      const style = StyleSheet.flatten(screen.getByTestId(id).props.style);
      expect(style.minHeight).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
      expect(style.minWidth).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
    }
  });

  it('is not a live region', async () => {
    await renderTimer();

    for (const id of ['rest-timer', 'rest-timer-time']) {
      expect(screen.getByTestId(id).props.accessibilityLiveRegion).toBeUndefined();
      expect(screen.getByTestId(id).props['aria-live']).toBeUndefined();
    }
  });

  it.each([
    [1, '00:01 rest'],
    [0.001, '00:01 rest'],
    [90, '01:30 rest'],
    // A clock behind the start of the rest never reads more than the whole rest.
    [91, '01:30 rest'],
  ])('reads %s seconds left as %s', async (remaining, text) => {
    await renderTimer({ remaining });

    expect(screen.getByTestId('rest-timer-time')).toHaveTextContent(text);
  });

  it.each([0, -1])('draws nothing with %s seconds left', async (remaining) => {
    await renderTimer({ remaining });

    expect(screen.queryByTestId('rest-timer')).toBeNull();
  });

  it('draws nothing for a rest without a length', async () => {
    await renderTimer({ total: 0 });

    expect(screen.queryByTestId('rest-timer')).toBeNull();
  });
});

describe('rest and elapsed time after the background (AC-5)', () => {
  let listeners: ((state: AppStateStatus) => void)[];

  function Live({ workout }: { workout: LiveWorkout }) {
    const now = useNow();
    return (
      <>
        <Text testID="elapsed">{getElapsedSeconds(workout, now)}</Text>
        <RestTimer
          remaining={getRestRemainingSeconds(workout, now)}
          total={workout.rest?.totalSeconds ?? 0}
          onExtend={jest.fn()}
          onSkip={jest.fn()}
        />
      </>
    );
  }

  beforeEach(() => {
    jest.useFakeTimers({ now: START });
    listeners = [];
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
      listeners.push(listener as (state: AppStateStatus) => void);
      return { remove: jest.fn() };
    });
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  /** A workout with a rest of 90 s that started now. */
  function resting(): LiveWorkout {
    const workout = startLiveWorkout({ unitSystem: 'metric' }, START);
    const row = (localId: string) => ({
      localId,
      repsInput: '8',
      weightInput: '60',
      durationInput: '',
      distanceInput: '',
      rpeInput: '',
    });
    const block = {
      localId: 'bench',
      exerciseId: 'bench',
      exerciseSlug: null,
      exerciseName: 'Bench press',
      modality: 'strength' as const,
      muscleGroup: 'chest' as const,
      equipment: 'barbell' as const,
      showRpe: false,
      sets: [row('one'), row('two')],
    };
    return completeSet({ ...workout, blocks: [block] }, 'one', START);
  }

  async function returnAfter(milliseconds: number) {
    await render(
      <ThemeProvider>
        <Live workout={resting()} />
      </ThemeProvider>,
    );
    expect(screen.getByTestId('rest-timer-time')).toHaveTextContent('01:30 rest');

    // The clock moves while no timer runs.
    jest.setSystemTime(START + milliseconds);
    await act(() => listeners.forEach((listener) => listener('active')));
  }

  it.each([
    [30_000, 30, '01:00 rest'],
    [89_999, 89, '00:01 rest'],
  ])('matches the real time after %s ms', async (milliseconds, elapsed, rest) => {
    await returnAfter(milliseconds);

    expect(screen.getByTestId('elapsed')).toHaveTextContent(String(elapsed));
    expect(screen.getByTestId('rest-timer-time')).toHaveTextContent(rest);
  });

  it.each([90_000, 90_001])('has ended the rest after %s ms', async (milliseconds) => {
    await returnAfter(milliseconds);

    expect(screen.getByTestId('elapsed')).toHaveTextContent('90');
    expect(screen.queryByTestId('rest-timer')).toBeNull();
  });
});
