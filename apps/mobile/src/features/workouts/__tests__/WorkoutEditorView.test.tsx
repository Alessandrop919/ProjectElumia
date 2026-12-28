import type {
  ExerciseResponse,
  WorkoutSessionCreateRequest,
  WorkoutSessionDetailResponse,
} from '@elumia/api-client';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import * as ReactNative from 'react-native';

import { ThemeProvider } from '@/features/theme/ThemeProvider';

import { WorkoutEditorView, type WorkoutEditorViewProps } from '../WorkoutEditorView';

jest.mock('expo-router', () => ({ useSegments: () => [] }));
jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('react-native-safe-area-context'),
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

const savedSet = (
  values: Partial<WorkoutSessionDetailResponse['sets'][number]>,
): WorkoutSessionDetailResponse['sets'][number] => ({
  id: 'set',
  exercise_id: 'bench',
  exercise_slug: null,
  exercise_name: 'Bench press',
  modality: 'strength',
  muscle_group: 'chest',
  equipment: 'barbell',
  entry_order: 0,
  set_number: 1,
  reps: 8,
  weight_kg: null,
  duration_seconds: null,
  distance_km: null,
  rpe: null,
  is_pr: false,
  ...values,
});

/** A plain session of one exercise, for the cases that only need filled rows. */
const strengthSession = (setCount = 1): WorkoutSessionDetailResponse => ({
  ...session,
  title: 'Push day',
  duration_seconds: null,
  notes: null,
  sets: Array.from({ length: setCount }, (_, index) =>
    savedSet({ id: `set-${index}`, set_number: index + 1, weight_kg: 60 }),
  ),
});

/** Stored values that their rounded inputs would not give back. */
const session: WorkoutSessionDetailResponse = {
  id: 'sess',
  title: 'Hybrid',
  performed_at: '2026-06-15T10:30:45Z',
  duration_seconds: 2700,
  notes: 'Strong pace',
  template_id: null,
  total_volume_kg: 489.9,
  total_distance_km: 5.1234,
  pr_count: 0,
  created_at: '2026-06-15T11:00:00Z',
  updated_at: '2026-06-15T11:00:00Z',
  sets: [
    savedSet({ id: 'a', weight_kg: 61.2349, rpe: 8.5 }),
    savedSet({
      id: 'b',
      exercise_id: 'run',
      exercise_name: 'Run',
      modality: 'cardio',
      muscle_group: 'cardio',
      equipment: 'none',
      entry_order: 1,
      reps: null,
      duration_seconds: 1500,
      distance_km: 5.1234,
    }),
  ],
};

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

const onSubmit = jest.fn<Promise<void>, [WorkoutSessionCreateRequest]>(async () => {});
const onBack = jest.fn();
const onDirtyChange = jest.fn<void, [boolean]>();

function view(props: Partial<WorkoutEditorViewProps> = {}) {
  return (
    <ThemeProvider>
      <WorkoutEditorView
        testID="editor-screen"
        title="Log workout"
        unitSystem="metric"
        onSubmit={onSubmit}
        onBack={onBack}
        onDirtyChange={onDirtyChange}
        loadExercises={loadExercises}
        {...props}
      />
    </ThemeProvider>
  );
}

const press = (testID: string) => fireEvent.press(screen.getByTestId(testID));
const type = (testID: string, text: string) =>
  fireEvent.changeText(screen.getByTestId(testID), text);
const value = (testID: string) => screen.getByTestId(testID).props.value;

const originalWindow = ReactNative.Dimensions.get('window');

describe('WorkoutEditorView', () => {
  afterEach(() => {
    ReactNative.Dimensions.set({ window: originalWindow });
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  it('asks for a title and an exercise, then adds one from the picker', async () => {
    await render(view({ backTestID: 'custom-back', backLabel: 'Cancel' }));
    expect(screen.getByRole('header', { name: 'Log workout' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy();
    await press('custom-back');
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('workout-empty-blocks-card')).toBeTruthy();
    expect(screen.queryByTestId('workout-inline-add-exercise-button')).toBeNull();

    await press('workout-save-button');
    expect(screen.getByTestId('workout-title-input-error')).toHaveTextContent(
      'Enter a workout title.',
    );
    expect(screen.getByTestId('workout-blocks-error')).toBeTruthy();
    await press('workout-editor-error-banner-dismiss');
    expect(screen.queryByTestId('workout-editor-error-banner')).toBeNull();
    expect(onSubmit).not.toHaveBeenCalled();

    await press('workout-empty-add-exercise-button');
    await waitFor(() => expect(screen.getByTestId('exercise-picker-item-squat')).toBeTruthy());
    await press('exercise-picker-item-squat');
    expect(screen.queryByTestId('workout-blocks-error')).toBeNull();
    expect(screen.getByTestId('workout-add-exercise-button')).toBeTruthy();

    // Not from a template: no warning for the empty weight.
    expect(screen.queryByTestId('block-0-set-0-weight-warning')).toBeNull();
    await press('workout-save-button');
    expect(screen.getByTestId('block-0-set-0-error')).toBeTruthy();
    await type('block-0-set-0-reps', '5');
    expect(screen.queryByTestId('block-0-set-0-error')).toBeNull();
    await type('workout-title-input', 'Legs');
    await press('workout-save-button');
    expect(onSubmit).toHaveBeenCalledWith({
      title: 'Legs',
      duration_seconds: null,
      notes: null,
      sets: [
        { exercise_id: 'squat', entry_order: 0, set_number: 1, reps: 5, weight_kg: null, rpe: null },
      ],
    });
  });

  it.each([
    ['120 characters', 'N'.repeat(120), null],
    ['121 characters', 'N'.repeat(121), 'Title must be 120 characters or fewer.'],
    ['spaces only', ' ', 'Enter a workout title.'],
  ])('checks a title of %s', async (_label, title, error) => {
    await render(view({ initialSession: strengthSession() }));
    expect(screen.getByTestId('workout-title-input')).toHaveProp('maxLength', 120);
    await type('workout-title-input', title);
    await press('workout-save-button');
    if (error) {
      expect(screen.getByTestId('workout-title-input-error')).toHaveTextContent(error);
      expect(onSubmit).not.toHaveBeenCalled();
    } else {
      expect(onSubmit).toHaveBeenCalledTimes(1);
    }
  });

  it.each([
    ['notes of 2000', 'workout-notes-input', 'n'.repeat(2000), null],
    ['notes of 2001', 'workout-notes-input', 'n'.repeat(2001), 'workout-notes-error'],
    ['0 minutes', 'workout-duration-input', '0', null],
    ['1440 minutes', 'workout-duration-input', '1440', null],
    ['1441 minutes', 'workout-duration-input', '1441', 'workout-duration-input-error'],
    ['-1 minutes', 'workout-duration-input', '-1', 'workout-duration-input-error'],
  ])('checks %s and opens the fields on an error', async (_label, field, text, errorId) => {
    await render(view({ initialSession: strengthSession() }));
    await press('workout-metadata-accordion-toggle');
    expect(screen.getByTestId('workout-notes-input')).toHaveProp('maxLength', 2000);
    await type(field, text);
    await press('workout-metadata-accordion-toggle');
    await press('workout-save-button');
    if (errorId) {
      expect(screen.getByTestId(errorId)).toBeTruthy();
      expect(onSubmit).not.toHaveBeenCalled();
      await type(field, '');
      expect(screen.queryByTestId(errorId)).toBeNull();
    } else {
      expect(screen.queryByTestId('workout-metadata-accordion-body')).toBeNull();
      expect(onSubmit).toHaveBeenCalledTimes(1);
    }
  });

  it.each([
    [5, true],
    [6, false],
  ])('checks a time %i minutes in the future', async (minutes, valid) => {
    const at = new Date(2026, 5, 15, 12, 0);
    jest.spyOn(Date, 'now').mockReturnValue(at.getTime());
    await render(view({ initialSession: strengthSession() }));
    await press('workout-metadata-accordion-toggle');
    await type('workout-date-input', '2026-06-15');
    await type('workout-time-input', `12:0${minutes}`);
    await press('workout-save-button');
    expect(screen.queryByTestId('workout-datetime-error') === null).toBe(valid);
    expect(onSubmit).toHaveBeenCalledTimes(valid ? 1 : 0);
  });

  it('accepts 200 sets and rejects 201', async () => {
    await render(view({ initialSession: strengthSession(199) }));
    await press('block-0-add-set');
    await press('workout-save-button');
    expect(onSubmit).toHaveBeenCalledTimes(1);

    await press('block-0-add-set');
    await press('workout-save-button');
    expect(screen.getByTestId('workout-blocks-error')).toHaveTextContent(
      'A workout cannot exceed 200 total sets.',
    );
    expect(onSubmit).toHaveBeenCalledTimes(1);
  }, 60000);

  it.each(['metric', 'imperial'] as const)(
    'saves an untouched session as stored (%s)',
    async (unitSystem) => {
      await render(view({ initialSession: session, unitSystem }));
      await press('workout-save-button');

      expect(onSubmit.mock.calls[0][0]).toStrictEqual({
        title: 'Hybrid',
        duration_seconds: 2700,
        notes: 'Strong pace',
        sets: [
          {
            exercise_id: 'bench',
            entry_order: 0,
            set_number: 1,
            reps: 8,
            weight_kg: 61.2349,
            rpe: 8.5,
          },
          {
            exercise_id: 'run',
            entry_order: 1,
            set_number: 1,
            duration_seconds: 1500,
            distance_km: 5.1234,
            rpe: null,
          },
        ],
      });
      expect(onDirtyChange).toHaveBeenLastCalledWith(false);
    },
  );

  it('saves the new order of moved exercises, which counts as a change', async () => {
    await render(view({ initialSession: session }));
    await press('block-1-move-up');
    await press('workout-save-button');

    expect(
      onSubmit.mock.calls[0][0].sets.map((set) => [set.exercise_id, set.entry_order]),
    ).toEqual([
      ['run', 0],
      ['bench', 1],
    ]);
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
  });

  const expectExpanded = (...states: boolean[]) =>
    states.forEach((expanded, index) => {
      const toggle = screen.getByTestId(`block-${index}-toggle`);
      if (expanded) expect(toggle).toBeExpanded();
      else expect(toggle).toBeCollapsed();
      expect(screen.queryByTestId(`block-${index}-set-0-remove`) !== null).toBe(expanded);
    });

  const addSquat = async () => {
    await press('workout-add-exercise-button');
    await waitFor(() => expect(screen.getByTestId('exercise-picker-item-squat')).toBeTruthy());
    await press('exercise-picker-item-squat');
  };

  it('expands each added exercise of a new workout', async () => {
    await render(view());
    await addSquat();
    expectExpanded(true);
    await press('block-0-toggle');
    await addSquat();
    expectExpanded(false, true);
    await addSquat();
    expectExpanded(false, true, true);
  });

  it('opens a saved workout with only the first exercise expanded, keeping typed values', async () => {
    await render(view({ initialSession: session }));
    expectExpanded(true, false);
    await press('block-1-toggle');
    expectExpanded(true, true);
    await type('block-0-set-0-reps', '12');
    await press('block-0-toggle');
    expectExpanded(false, true);
    await press('block-0-toggle');
    expect(value('block-0-set-0-reps')).toBe('12');
  });

  it('expands the exercise with an error on every failed save', async () => {
    await render(view({ initialSession: session }));
    await press('block-1-toggle');
    await type('block-1-set-0-duration', 'x');
    await press('block-1-toggle');

    for (let attempt = 0; attempt < 2; attempt += 1) {
      await press('workout-save-button');
      expectExpanded(true, true);
      expect(screen.getByTestId('block-1-set-0-error')).toBeTruthy();
      await press('block-1-toggle');
      expectExpanded(true, false);
    }
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('keeps each exercise open or closed when the order changes', async () => {
    await render(view({ initialSession: session }));
    await press('block-1-move-up');
    expectExpanded(false, true);
    await press('block-0-move-down');
    expectExpanded(true, false);
  });

  it('lights and announces the moved exercise, and no other on a removal', async () => {
    await render(view({ initialSession: session }));

    await press('block-1-move-up');
    expect(screen.getByTestId('reorder-announcement')).toHaveTextContent(
      'Run moved to position 1 of 2',
    );
    const items = screen.getAllByTestId(/^reorder-item-/);
    expect(items.map((item) => item.props.layout !== undefined)).toEqual([true, true]);
    expect(
      items.map(
        (item) => ReactNative.StyleSheet.flatten(item.props.style).backgroundColor !== undefined,
      ),
    ).toEqual([true, false]);

    // The exercise that stays changes its index, but it was not moved.
    await press('block-0-remove');
    await press('workout-remove-exercise-confirm');
    const [left] = screen.getAllByTestId(/^reorder-item-/);
    expect(left.props.layout).toBeUndefined();
    expect(ReactNative.StyleSheet.flatten(left.props.style).backgroundColor).toBeUndefined();
  });

  it('keeps the others as they are when an exercise is removed', async () => {
    await render(view({ initialSession: session }));
    await press('block-0-remove');
    await press('workout-remove-exercise-confirm');
    expectExpanded(false);
  });

  it('copies the last set into a new one and reports unsaved changes', async () => {
    await render(view({ initialSession: strengthSession() }));
    expect(onDirtyChange).toHaveBeenLastCalledWith(false);
    await press('block-0-add-set');
    expect(value('block-0-set-1-weight')).toBe('60');
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
    await type('block-0-set-1-weight', '70');
    expect(value('block-0-set-0-weight')).toBe('60');
    await press('block-0-set-1-remove');
    expect(onDirtyChange).toHaveBeenLastCalledWith(false);
  });

  it('removes an exercise with values only after confirmation, an empty one at once', async () => {
    await render(view({ initialSession: strengthSession() }));
    await press('block-0-remove');
    expect(
      screen.getByText('Bench press and its sets will be removed from this workout.'),
    ).toBeTruthy();
    await press('workout-remove-exercise-cancel');
    expect(screen.getByTestId('workout-block-0')).toBeTruthy();
    await press('block-0-remove');
    await press('workout-remove-exercise-confirm');
    expect(screen.queryByTestId('workout-block-0')).toBeNull();

    await press('workout-add-exercise-button');
    await waitFor(() => expect(screen.getByTestId('exercise-picker-item-squat')).toBeTruthy());
    await press('exercise-picker-item-squat');
    await press('block-0-remove');
    expect(screen.queryByTestId('workout-remove-exercise-confirm')).toBeNull();
    expect(screen.queryByTestId('workout-block-0')).toBeNull();
  });

  it('shows a failed save until dismissed, and the slot above the form', async () => {
    const onDismissBannerError = jest.fn();
    await render(
      view({
        bannerError: 'Server says no.',
        onDismissBannerError,
        topSlot: <ReactNative.View testID="slot" />,
      }),
    );
    expect(screen.getByTestId('slot')).toBeTruthy();
    expect(screen.getByTestId('workout-editor-error-banner-message')).toHaveTextContent(
      'Server says no.',
    );
    await press('workout-editor-error-banner-dismiss');
    expect(onDismissBannerError).toHaveBeenCalledTimes(1);
  });

  it('does not submit again while a save is running', async () => {
    let finish = () => {};
    onSubmit.mockImplementationOnce(
      () => new Promise<void>((resolve) => (finish = () => resolve())),
    );
    await render(view({ initialSession: strengthSession() }));
    await press('workout-save-button');
    await press('workout-save-button');
    expect(onSubmit).toHaveBeenCalledTimes(1);
    finish();
  });

  it('locks the form while saving, and Back alone on request', async () => {
    const { rerender } = await render(view({ initialSession: strengthSession(), submitting: true }));
    for (const id of [
      'workout-editor-back-button',
      'workout-add-exercise-button',
      'workout-save-button',
      'block-0-add-set',
    ]) {
      expect(screen.getByTestId(id)).toBeDisabled();
    }
    expect(screen.getByTestId('workout-title-input')).toHaveProp('editable', false);

    await rerender(view({ initialSession: strengthSession(), backDisabled: true }));
    expect(screen.getByTestId('workout-editor-back-button')).toBeDisabled();
    expect(screen.getByTestId('workout-save-button')).toBeEnabled();
  });

  it.each([
    [959, undefined],
    [960, 1.35],
  ])('at width %i puts the actions beside the exercises only when wide', async (width, flex) => {
    ReactNative.Dimensions.set({ window: { ...originalWindow, width } });
    await render(view());
    const side = within(screen.getByTestId('editor-screen-side'));
    expect(side.getByTestId('workout-save-button')).toBeTruthy();
    expect(side.getByTestId('workout-add-exercise-button')).toBeTruthy();
    expect(
      ReactNative.StyleSheet.flatten(screen.getByTestId('editor-screen-main').props.style).flex,
    ).toBe(flex);
  });
});
