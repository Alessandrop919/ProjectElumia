import type {
  ExerciseResponse,
  WorkoutSessionCreateRequest,
  WorkoutTemplateDetailResponse,
} from '@elumia/api-client';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';

import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { type LiveWorkout, startLiveWorkout } from '@/features/workouts/live-workout';
import { MIN_TOUCH_TARGET } from '@/ui/tokens';

import { LiveWorkoutView, type LiveWorkoutViewProps } from '../LiveWorkoutView';

jest.mock('expo-router', () => ({ useSegments: () => [] }));
jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('react-native-safe-area-context'),
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

const NOW = new Date('2026-12-25T12:00:00Z').getTime();

type TemplateExercise = WorkoutTemplateDetailResponse['exercises'][number];

const exercise = (
  values: Partial<TemplateExercise> = {},
  setCount = 2,
): TemplateExercise => ({
  exercise_id: 'bench',
  exercise_slug: null,
  exercise_name: 'Bench press',
  modality: 'strength',
  muscle_group: 'chest',
  equipment: 'barbell',
  sets: Array.from({ length: setCount }, () => ({
    target_reps_min: 8,
    target_reps_max: 8,
    target_duration_seconds: null,
    target_distance_km: null,
    suggested_weight_kg: 60,
  })),
  ...values,
});

/** A template start, with `reps` typed in every row. */
function workout({
  setCount = 2,
  reps = '8',
  startedAt = NOW,
  unitSystem = 'metric',
}: {
  setCount?: number;
  reps?: string;
  startedAt?: number;
  unitSystem?: LiveWorkout['unitSystem'];
} = {}): LiveWorkout {
  const started = startLiveWorkout(
    {
      unitSystem,
      template: {
        id: 'tpl',
        name: 'Push day',
        created_at: '2026-12-25T08:00:00Z',
        updated_at: '2026-12-25T08:00:00Z',
        exercises: [exercise({}, setCount)],
      },
    },
    startedAt,
  );
  return {
    ...started,
    blocks: started.blocks.map((block) => ({
      ...block,
      sets: block.sets.map((row) => ({ ...row, repsInput: reps })),
    })),
  };
}

/** The same workout with its first `count` sets completed. */
function done(value: LiveWorkout, count = 1): LiveWorkout {
  const ids = value.blocks.flatMap((block) => block.sets).map((row) => row.localId);
  return { ...value, completedSetIds: ids.slice(0, count), currentSetId: ids[count] ?? null };
}

const SQUAT: ExerciseResponse = {
  id: 'squat',
  slug: 'squat',
  name: 'Squat',
  modality: 'strength',
  muscle_group: 'legs',
  equipment: 'barbell',
  is_custom: false,
  is_in_use: false,
  created_at: '2026-12-25T08:00:00Z',
  updated_at: '2026-12-25T08:00:00Z',
};
const loadExercises = async () => ({ data: [SQUAT] });

const onFinish = jest.fn<Promise<void>, [WorkoutSessionCreateRequest]>(async () => {});
const onDiscard = jest.fn();
const onBack = jest.fn();
/** The workout as the store would hold it. */
let latest: LiveWorkout;

function Harness({
  initial,
  ...props
}: { initial: LiveWorkout } & Partial<LiveWorkoutViewProps>) {
  const [value, setValue] = useState(initial);
  useEffect(() => {
    latest = value;
  });
  return (
    <LiveWorkoutView
      workout={value}
      onChange={(change) => setValue(change)}
      onFinish={onFinish}
      onDiscard={onDiscard}
      onBack={onBack}
      loadExercises={loadExercises}
      {...props}
    />
  );
}

async function show(initial = workout(), props: Partial<LiveWorkoutViewProps> = {}) {
  await render(
    <ThemeProvider>
      <Harness initial={initial} {...props} />
    </ThemeProvider>,
  );
}

const press = (testID: string) => fireEvent.press(screen.getByTestId(testID));
const type = (testID: string, text: string) =>
  fireEvent.changeText(screen.getByTestId(testID), text);
const elapsed = () => screen.getByTestId('live-workout-elapsed');
const restTime = () => screen.getByTestId('live-workout-rest-time');
const finishButton = () => screen.getByTestId('live-workout-finish-button');
const wait = (ms: number) => act(async () => jest.advanceTimersByTime(ms));

beforeEach(() => {
  jest.useFakeTimers({ now: NOW });
  jest.clearAllMocks();
});

afterEach(() => {
  jest.useRealTimers();
});

describe('LiveWorkoutView', () => {
  it('starts at 00:00 with the title, set count, stars, blocks, and notes', async () => {
    await show();

    expect(screen.getByRole('header', { name: 'Push day' })).toBeOnTheScreen();
    expect(elapsed()).toHaveTextContent('00:00');
    expect(screen.getByTestId('live-workout-set-count')).toHaveTextContent('0 of 2 sets');
    expect(screen.getByTestId('live-workout-stars')).toHaveProp('aria-label', '0 of 2 sets done');
    expect(screen.getByTestId('workout-title-input')).toHaveProp('value', 'Push day');
    expect(screen.getByTestId('workout-block-0')).toBeOnTheScreen();
    expect(screen.getByTestId('workout-notes-input')).toBeOnTheScreen();
    expect(screen.queryByTestId('live-workout-rest')).toBeNull();
  });

  it('counts the elapsed time without a live region', async () => {
    await show();
    await wait(61_000);

    expect(elapsed()).toHaveTextContent('01:01');
    expect(elapsed()).toHaveProp('accessibilityLabel', 'Elapsed time 01:01');
    expect(elapsed().props.accessibilityLiveRegion).toBeUndefined();
    expect(elapsed().props['aria-live']).toBeUndefined();
  });

  it('completes a set, starts the rest under it, and undoes it', async () => {
    await show();
    await press('block-0-set-0-check');

    expect(screen.getByTestId('block-0-set-0-check')).toBeChecked();
    expect(screen.getByTestId('live-workout-set-count')).toHaveTextContent('1 of 2 sets');
    expect(restTime()).toHaveTextContent('01:30 rest');
    expect(screen.getByRole('checkbox', { name: 'Bench press set 2, current set' })).toBeTruthy();

    await press('block-0-set-0-check');
    expect(screen.getByTestId('block-0-set-0-check')).not.toBeChecked();
    expect(screen.queryByTestId('live-workout-rest')).toBeNull();
    expect(latest.currentSetId).toBe(latest.blocks[0].sets[0].localId);
  });

  it('ends the rest after 90 seconds and not one before', async () => {
    await show();
    await press('block-0-set-0-check');

    await wait(89_000);
    expect(restTime()).toHaveTextContent('00:01 rest');
    await wait(1_000);
    expect(screen.queryByTestId('live-workout-rest')).toBeNull();
  });

  it('extends and skips the rest', async () => {
    await show();
    await press('block-0-set-0-check');

    await press('live-workout-rest-extend');
    expect(restTime()).toHaveTextContent('01:45 rest');
    expect(latest.rest?.totalSeconds).toBe(105);
    await press('live-workout-rest-skip');
    expect(screen.queryByTestId('live-workout-rest')).toBeNull();
    expect(latest.rest).toBeNull();
  });

  it('starts no rest after the last set', async () => {
    await show(workout({ setCount: 1 }));
    await press('block-0-set-0-check');

    expect(screen.queryByTestId('live-workout-rest')).toBeNull();
  });

  it.each([
    ['reps', '0', false],
    ['reps', '1', true],
    ['reps', '1000', true],
    ['reps', '1001', false],
    ['weight', '-0.5', false],
    ['weight', '0', true],
    ['weight', '2000', true],
    ['weight', '2000.5', false],
    ['rpe', '0.5', false],
    ['rpe', '1', true],
    ['rpe', '10', true],
    ['rpe', '10.5', false],
  ])('checks off a set with %s %s: %s', async (field, value, valid) => {
    await show();
    if (field === 'rpe') await press('block-0-rpe-toggle');
    await type(`block-0-set-0-${field}`, value);
    await press('block-0-set-0-check');

    expect(latest.completedSetIds).toHaveLength(valid ? 1 : 0);
    expect(screen.queryByTestId('block-0-set-0-error') === null).toBe(valid);
  });

  it('clears the error of a set once its value is valid', async () => {
    await show(workout({ reps: '' }));
    await press('block-0-set-0-check');
    expect(screen.getByTestId('block-0-set-0-error')).toHaveTextContent(
      'Reps must be a whole number from 1 to 1000.',
    );

    await type('block-0-set-0-reps', '8');
    expect(screen.queryByTestId('block-0-set-0-error')).toBeNull();
    expect(screen.queryByTestId('block-0-set-1-error')).toBeNull();
  });

  it('keeps Finish disabled without a completed set', async () => {
    await show();

    expect(finishButton()).toBeDisabled();
    await press('live-workout-finish-button');
    expect(onFinish).not.toHaveBeenCalled();
  });

  it('says how many sets are saved, and only says Finish when all are done', async () => {
    await show();
    await press('block-0-set-0-check');
    expect(finishButton()).toHaveTextContent('Finish with 1 of 2 sets');

    await press('block-0-set-1-check');
    expect(finishButton()).toHaveTextContent('Finish');
    expect(finishButton()).not.toHaveTextContent('Finish with', { exact: false });
  });

  it('sends the completed sets, stops the time, and counts again when a set changes', async () => {
    await show();
    await press('block-0-set-0-check');
    await wait(125_000);
    await press('live-workout-finish-button');

    expect(onFinish).toHaveBeenCalledWith({
      title: 'Push day',
      notes: null,
      template_id: 'tpl',
      performed_at: new Date(NOW).toISOString(),
      duration_seconds: 125,
      sets: [
        { exercise_id: 'bench', entry_order: 0, set_number: 1, reps: 8, weight_kg: 60, rpe: null },
      ],
    });
    expect(latest.finishedAt).toBe(NOW + 125_000);

    await wait(10_000);
    expect(elapsed()).toHaveTextContent('02:05');
    await press('live-workout-finish-button');
    expect(onFinish.mock.calls[1][0].duration_seconds).toBe(125);

    await type('block-0-set-1-reps', '6');
    await wait(1_000);
    expect(latest.finishedAt).toBeNull();
    expect(elapsed()).toHaveTextContent('02:16');
  });

  it.each([
    [86_399, 86_399],
    [86_400, 86_400],
    [86_401, 86_400],
  ])('sends %i elapsed seconds as %i', async (seconds, sent) => {
    await show(done(workout({ startedAt: NOW - seconds * 1000 })));
    await press('live-workout-finish-button');

    expect(onFinish.mock.calls[0][0].duration_seconds).toBe(sent);
  });

  it('keeps the unit the workout started with', async () => {
    await show(workout({ unitSystem: 'imperial' }));
    await type('block-0-set-0-weight', '100');
    await press('block-0-set-0-check');
    await press('live-workout-finish-button');

    expect(screen.getByLabelText('Bench press set 1 weight in lb')).toBeOnTheScreen();
    expect(onFinish.mock.calls[0][0].sets[0].weight_kg).toBeCloseTo(45.36, 2);
  });

  it('blocks the save on a completed set with an invalid value', async () => {
    const onDismissError = jest.fn();
    await show(workout(), { onDismissError });
    await press('block-0-set-0-check');
    await type('block-0-set-0-reps', '1001');
    await press('live-workout-finish-button');

    expect(onFinish).not.toHaveBeenCalled();
    expect(latest.finishedAt).toBeNull();
    expect(screen.getByTestId('block-0-set-0-error')).toBeOnTheScreen();
    expect(screen.getByTestId('live-workout-error-banner-message')).toHaveTextContent(
      'Fix the highlighted fields before saving.',
    );
    expect(onDismissError).toHaveBeenCalled();
    await press('live-workout-error-banner-dismiss');
    expect(screen.queryByTestId('live-workout-error-banner')).toBeNull();
  });

  it.each([
    ['title', 0, false],
    ['title', 1, true],
    ['title', 120, true],
    ['title', 121, false],
    ['notes', 2000, true],
    ['notes', 2001, false],
  ])('saves a %s of %i characters: %s', async (field, length, valid) => {
    await show(done(workout()));
    await type(`workout-${field}-input`, 'a'.repeat(length));
    await press('live-workout-finish-button');

    expect(onFinish).toHaveBeenCalledTimes(valid ? 1 : 0);
    expect(screen.queryByTestId('live-workout-error-banner') === null).toBe(valid);
  });

  it.each([
    [200, true],
    [201, false],
  ])('saves %i completed sets: %s', async (count, valid) => {
    await show(done(workout({ setCount: count }), count));
    await press('live-workout-finish-button');

    expect(onFinish).toHaveBeenCalledTimes(valid ? 1 : 0);
    expect(screen.queryByTestId('live-workout-blocks-error') === null).toBe(valid);
  });

  it('sends one request for two quick presses', async () => {
    let settle = () => {};
    onFinish.mockImplementationOnce(() => new Promise<void>((resolve) => (settle = resolve)));
    await show(done(workout()));
    await press('live-workout-finish-button');
    await press('live-workout-finish-button');
    expect(onFinish).toHaveBeenCalledTimes(1);

    await act(async () => settle());
    await press('live-workout-finish-button');
    expect(onFinish).toHaveBeenCalledTimes(2);
  });

  it('locks the workout while saving and shows the error of a failed save', async () => {
    await show(done(workout()), { saving: true, error: 'Unable to save.' });

    for (const id of [
      'live-workout-back-button',
      'live-workout-finish-button',
      'live-workout-discard-button',
      'workout-add-exercise-button',
      'block-0-set-0-check',
      'block-0-add-set',
    ]) {
      expect(screen.getByTestId(id)).toBeDisabled();
    }
    expect(finishButton()).toBeBusy();
    expect(screen.getByTestId('workout-title-input')).toBeDisabled();
    expect(screen.getByTestId('workout-notes-input')).toBeDisabled();
    expect(screen.getByTestId('live-workout-error-banner-message')).toHaveTextContent(
      'Unable to save.',
    );
  });

  it('asks before discarding', async () => {
    await show();
    await press('live-workout-discard-button');
    await press('live-workout-discard-cancel');
    expect(onDiscard).not.toHaveBeenCalled();

    await press('live-workout-discard-button');
    await press('live-workout-discard-confirm');
    expect(onDiscard).toHaveBeenCalledTimes(1);
  });

  it('adds an exercise from the picker and confirms removing one with values', async () => {
    await show();
    await press('workout-add-exercise-button');
    await wait(1_000);
    await fireEvent.press(screen.getByText('Squat'));

    expect(within(screen.getByTestId('workout-block-1')).getByText('Squat')).toBeOnTheScreen();
    await press('block-1-remove');
    expect(screen.queryByTestId('workout-block-1')).toBeNull();

    await press('block-0-remove');
    expect(screen.getByTestId('workout-block-0')).toBeOnTheScreen();
    await press('workout-remove-exercise-confirm');
    expect(screen.queryByTestId('workout-block-0')).toBeNull();
    expect(screen.queryByTestId('live-workout-stars')).toBeNull();
  });

  it('starts an empty workout and leaves through Back', async () => {
    await show(startLiveWorkout({ unitSystem: 'metric' }, NOW));

    expect(screen.getByTestId('live-workout-set-count')).toHaveTextContent('0 of 0 sets');
    expect(screen.queryByTestId('live-workout-stars')).toBeNull();
    await press('live-workout-back-button');
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('has targets of at least 44', async () => {
    await show();

    for (const id of [
      'live-workout-back-button',
      'live-workout-finish-button',
      'live-workout-discard-button',
      'block-0-set-0-check',
    ]) {
      const style = StyleSheet.flatten(screen.getByTestId(id).props.style);
      expect(style.minHeight ?? style.height).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
      expect(style.minWidth ?? style.width).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
    }
  });
});

/** Two exercises of one set each, with reps typed. */
function twoExercises(): LiveWorkout {
  const value = workout({ setCount: 1 });
  const [bench] = value.blocks;
  return {
    ...value,
    blocks: [
      bench,
      {
        ...bench,
        localId: 'row-block',
        exerciseId: 'row',
        exerciseName: 'Barbell row',
        sets: [{ ...bench.sets[0], localId: 'row-set' }],
      },
    ],
  };
}

const isOpen = (index: number) =>
  screen.queryByTestId(`block-${index}-set-0-check`) !== null;

describe('LiveWorkoutView collapsible exercises', () => {
  it('opens only the exercise of the current set, also after a restore', async () => {
    await show(done(twoExercises()));

    expect([isOpen(0), isOpen(1)]).toEqual([false, true]);
    expect(screen.getByTestId('block-0-toggle')).toBeCollapsed();
    expect(screen.getByTestId('block-1-toggle')).toBeExpanded();
  });

  it('opens the next exercise after the last set and keeps the finished one open', async () => {
    await show(twoExercises());
    expect([isOpen(0), isOpen(1)]).toEqual([true, false]);

    await press('block-0-set-0-check');

    expect([isOpen(0), isOpen(1)]).toEqual([true, true]);
    expect(restTime()).toHaveTextContent('01:30 rest');
  });

  it('keeps an exercise the user opened when the current set moves', async () => {
    await show(workout());
    await press('workout-add-exercise-button');
    await wait(1_000);
    await fireEvent.press(screen.getByText('Squat'));
    expect([isOpen(0), isOpen(1)]).toEqual([true, true]);

    await press('block-1-toggle');
    await press('block-1-toggle');
    await press('block-0-set-0-check');

    expect([isOpen(0), isOpen(1)]).toEqual([true, true]);
  });

  it('leaves the current exercise closed while the current set does not change', async () => {
    await show(twoExercises());
    await press('block-0-toggle');
    await type('workout-title-input', 'Pull day');

    expect(isOpen(0)).toBe(false);
  });

  it('keeps typed values and completed sets across collapse', async () => {
    await show();
    await type('block-0-set-1-reps', '6');
    await press('block-0-set-0-check');
    const before = latest;

    await press('block-0-toggle');
    await press('block-0-toggle');

    expect(latest).toBe(before);
    expect(screen.getByTestId('block-0-set-1-reps')).toHaveProp('value', '6');
    expect(screen.getByTestId('block-0-set-0-check')).toBeChecked();
  });

  it('opens a collapsed exercise with an error after every failed Finish', async () => {
    await show(twoExercises());
    await press('block-0-set-0-check');
    await type('block-0-set-0-reps', '1001');

    for (let attempt = 0; attempt < 2; attempt += 1) {
      await press('block-0-toggle');
      expect(isOpen(0)).toBe(false);
      await press('live-workout-finish-button');
      expect(screen.getByTestId('block-0-set-0-error')).toBeOnTheScreen();
    }
    expect(onFinish).not.toHaveBeenCalled();
  });

  it('opens a flagged exercise again when another set cannot be completed', async () => {
    await show(twoExercises());
    await type('block-0-set-0-reps', '0');
    await press('block-0-set-0-check');
    await press('block-0-toggle');
    await press('block-1-toggle');
    await type('block-1-set-0-reps', '0');
    await press('block-1-set-0-check');

    expect(screen.getByTestId('block-0-set-0-error')).toBeOnTheScreen();
    expect(screen.getByTestId('block-1-set-0-error')).toBeOnTheScreen();
  });

  it('announces and slides the exercise of the current set when it is moved', async () => {
    await show(twoExercises());
    const { currentSetId } = latest;

    await press('block-0-move-down');

    expect(latest.currentSetId).toBe(currentSetId);
    expect(latest.blocks[1].sets[0].localId).toBe(currentSetId);
    expect(screen.getByTestId('reorder-announcement')).toHaveTextContent(
      'Bench press moved to position 2 of 2',
    );
    expect(screen.getAllByTestId(/^reorder-item-/).map((item) => Boolean(item.props.layout))).toEqual(
      [true, true],
    );
  });

  it('keeps the rest running and in reach while its exercise is collapsed', async () => {
    await show();
    await press('block-0-set-0-check');
    const { rest } = latest;
    await wait(30_000);

    await press('block-0-toggle');
    expect(screen.getAllByTestId('live-workout-rest')).toHaveLength(1);
    expect(restTime()).toHaveTextContent('01:00 rest');
    expect(latest.rest).toBe(rest);

    await press('live-workout-rest-extend');
    expect(restTime()).toHaveTextContent('01:15 rest');
    await wait(5_000);
    await press('block-0-toggle');
    expect(screen.getAllByTestId('live-workout-rest')).toHaveLength(1);
    expect(restTime()).toHaveTextContent('01:10 rest');

    await press('block-0-toggle');
    await wait(69_000);
    expect(restTime()).toHaveTextContent('00:01 rest');
    await wait(1_000);
    expect(screen.queryByTestId('live-workout-rest')).toBeNull();
  });

  it('skips the rest of a collapsed exercise', async () => {
    await show();
    await press('block-0-set-0-check');
    await press('block-0-toggle');
    await press('live-workout-rest-skip');

    expect(screen.queryByTestId('live-workout-rest')).toBeNull();
    expect(latest.rest).toBeNull();
  });
});
