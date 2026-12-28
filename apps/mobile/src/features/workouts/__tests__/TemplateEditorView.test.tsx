import type {
  ExerciseResponse,
  WorkoutTemplateSetInput,
  WorkoutTemplateWriteRequest,
} from '@elumia/api-client';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import * as ReactNative from 'react-native';

import { ThemeProvider } from '@/features/theme/ThemeProvider';

import type { TemplateDraft } from '../template-form';
import { TemplateEditorView, type TemplateEditorViewProps } from '../TemplateEditorView';

jest.mock('expo-router', () => ({ useSegments: () => [] }));
jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('react-native-safe-area-context'),
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

const set = (values: Partial<WorkoutTemplateSetInput> = {}) => ({
  target_reps_min: 8,
  target_reps_max: null,
  target_duration_seconds: null,
  target_distance_km: null,
  suggested_weight_kg: null,
  ...values,
});

const exercise = (
  name: string,
  sets = [set()],
): TemplateDraft['exercises'][number] => ({
  exercise_id: name,
  exercise_slug: null,
  exercise_name: name,
  modality: 'strength',
  muscle_group: 'chest',
  equipment: 'barbell',
  sets,
});

const manySets = (count: number) => Array.from({ length: count }, () => set());

const draft = (exercises = [exercise('Bench press')], name = 'Push day'): TemplateDraft => ({
  name,
  exercises,
});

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

const onSave = jest.fn<void, [WorkoutTemplateWriteRequest]>();
const onBack = jest.fn();
const onDirtyChange = jest.fn<void, [boolean]>();

function view(props: Partial<TemplateEditorViewProps> = {}) {
  return (
    <ThemeProvider>
      <TemplateEditorView
        testID="editor-screen"
        title="Edit template"
        unitSystem="metric"
        draft={draft()}
        onSave={onSave}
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

describe('TemplateEditorView', () => {
  afterEach(() => {
    ReactNative.Dimensions.set({ window: originalWindow });
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  it('shows the loading, failed, and missing states, each with Back', async () => {
    const onRetryLoad = jest.fn();
    const { rerender } = await render(view({ draft: null, onRetryLoad }));
    expect(screen.getByRole('header', { name: 'Edit template' })).toBeTruthy();
    expect(screen.getByTestId('template-editor-loading')).toBeTruthy();
    await press('template-editor-back-button');
    expect(onBack).toHaveBeenCalledTimes(1);

    await rerender(view({ draft: null, onRetryLoad, loadError: 'Offline' }));
    expect(screen.queryByTestId('template-editor-loading')).toBeNull();
    await press('template-editor-load-error-retry');
    expect(onRetryLoad).toHaveBeenCalledTimes(1);

    await rerender(view({ draft: null, notFound: 'Session not found.' }));
    expect(screen.getByTestId('template-editor-not-found')).toHaveTextContent(
      'Session not found.',
    );
    expect(screen.queryByTestId('template-editor-loading')).toBeNull();
    expect(screen.queryByTestId('template-name-input')).toBeNull();
  });

  it('asks for a name and an exercise, then clears each error on edit and add', async () => {
    await render(view({ draft: draft([], '') }));
    expect(screen.getByTestId('template-empty-blocks-card')).toBeTruthy();

    await press('template-save-button');
    expect(screen.getByTestId('template-name-input-error')).toHaveTextContent(
      'Enter a template name.',
    );
    expect(screen.getByTestId('template-blocks-error')).toHaveTextContent(
      'Add at least one exercise before saving.',
    );
    expect(screen.getByTestId('template-editor-error-banner-message')).toHaveTextContent(
      'Fix the highlighted fields before saving.',
    );
    expect(onSave).not.toHaveBeenCalled();
    await press('template-editor-error-banner-dismiss');
    expect(screen.queryByTestId('template-editor-error-banner')).toBeNull();

    await type('template-name-input', 'Legs');
    expect(screen.queryByTestId('template-name-input-error')).toBeNull();

    await press('template-add-exercise-button');
    await waitFor(() => expect(screen.getByTestId('exercise-picker-item-squat')).toBeTruthy());
    await press('exercise-picker-item-squat');
    expect(screen.queryByTestId('template-blocks-error')).toBeNull();
    expect(value('block-0-set-0-reps')).toBe('');

    await press('template-save-button');
    expect(screen.getByTestId('block-0-set-0-error')).toBeTruthy();
    await type('block-0-set-0-reps', '5');
    expect(screen.queryByTestId('block-0-set-0-error')).toBeNull();
    await press('template-save-button');
    expect(onSave).toHaveBeenCalledWith({
      name: 'Legs',
      exercises: [
        { exercise_id: 'squat', sets: [{ target_reps_min: 5, target_reps_max: null }] },
      ],
    });
  });

  it.each([
    ['one character', 'N', null],
    ['80 characters', 'N'.repeat(80), null],
    ['81 characters', 'N'.repeat(81), 'Name must be 80 characters or fewer.'],
    ['spaces only', '   ', 'Enter a template name.'],
  ])('checks a name of %s', async (_label, name, error) => {
    await render(view());
    expect(screen.getByTestId('template-name-input')).toHaveProp('maxLength', 80);

    await type('template-name-input', name);
    await press('template-save-button');

    if (error) {
      expect(screen.getByTestId('template-name-input-error')).toHaveTextContent(error);
      expect(onSave).not.toHaveBeenCalled();
    } else {
      expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ name }));
    }
  });

  it('accepts 100 sets in an exercise, rejects 101, and clears on removing one', async () => {
    await render(view({ draft: draft([exercise('Bench press', manySets(100))]) }));
    await press('template-save-button');
    expect(onSave).toHaveBeenCalledTimes(1);

    await press('block-0-add-set');
    await press('template-save-button');
    expect(screen.getByTestId('block-0-error')).toHaveTextContent(
      'An exercise cannot exceed 100 sets.',
    );
    expect(onSave).toHaveBeenCalledTimes(1);

    await press('block-0-set-100-remove');
    expect(screen.queryByTestId('block-0-error')).toBeNull();
  });

  it('accepts 200 sets in a template and rejects 201', async () => {
    await render(
      view({
        draft: draft([
          exercise('Bench press', manySets(100)),
          exercise('Row', manySets(99)),
          exercise('Curl'),
        ]),
      }),
    );
    await press('template-save-button');
    expect(onSave).toHaveBeenCalledTimes(1);

    await press('block-1-toggle');
    await press('block-1-add-set');
    await press('template-save-button');
    expect(screen.getByTestId('template-blocks-error')).toHaveTextContent(
      'A template cannot exceed 200 total sets.',
    );
    expect(onSave).toHaveBeenCalledTimes(1);

    await press('block-2-remove');
    await press('template-remove-exercise-confirm');
    expect(screen.queryByTestId('template-blocks-error')).toBeNull();
  });

  it('copies the last set into a new one and reports unsaved changes', async () => {
    await render(view({ draft: draft([exercise('Bench press', [set({ target_reps_max: 12 })])]) }));
    expect(onDirtyChange).toHaveBeenLastCalledWith(false);

    await press('block-0-add-set');
    expect(value('block-0-set-1-reps')).toBe('8');
    expect(value('block-0-set-1-reps-max')).toBe('12');
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);

    // The copy is a row of its own.
    await type('block-0-set-1-reps', '6');
    expect(value('block-0-set-0-reps')).toBe('8');
    await press('block-0-set-1-remove');
    expect(onDirtyChange).toHaveBeenLastCalledWith(false);
  });

  it('removes an exercise with values only after confirmation, an empty one at once', async () => {
    await render(
      view({
        draft: draft([
          exercise('Bench press'),
          exercise('Row', [set({ target_reps_min: null })]),
        ]),
      }),
    );

    await press('block-1-remove');
    expect(screen.queryByTestId('template-remove-exercise-confirm')).toBeNull();
    expect(screen.queryByTestId('workout-block-1')).toBeNull();

    await press('block-0-remove');
    expect(
      screen.getByText('Bench press and its sets will be removed from this template.'),
    ).toBeTruthy();
    await press('template-remove-exercise-cancel');
    expect(screen.getByTestId('workout-block-0')).toBeTruthy();

    await press('block-0-remove');
    await press('template-remove-exercise-confirm');
    expect(screen.queryByTestId('workout-block-0')).toBeNull();
    expect(screen.getByTestId('template-empty-blocks-card')).toBeTruthy();
  });

  it('shows a failed save until dismissed, and drops it for an invalid form', async () => {
    const onDismissSaveError = jest.fn();
    await render(view({ saveError: 'Name already used.', onDismissSaveError }));
    expect(screen.getByTestId('template-editor-error-banner-message')).toHaveTextContent(
      'Name already used.',
    );
    await press('template-editor-error-banner-dismiss');
    expect(onDismissSaveError).toHaveBeenCalledTimes(1);

    await type('template-name-input', '');
    await press('template-save-button');
    expect(onDismissSaveError).toHaveBeenCalledTimes(2);
  });

  it.each([
    [959, undefined],
    [960, 1.35],
  ])('at width %i puts the actions beside the exercises only when wide', async (width, flex) => {
    ReactNative.Dimensions.set({ window: { ...originalWindow, width } });
    await render(view());

    const side = within(screen.getByTestId('editor-screen-side'));
    expect(side.getByTestId('template-save-button')).toBeTruthy();
    expect(side.getByTestId('template-add-exercise-button')).toBeTruthy();
    expect(
      ReactNative.StyleSheet.flatten(screen.getByTestId('editor-screen-main').props.style).flex,
    ).toBe(flex);
  });

  const expectExpanded = (...states: boolean[]) =>
    states.forEach((expanded, index) => {
      const toggle = screen.getByTestId(`block-${index}-toggle`);
      if (expanded) expect(toggle).toBeExpanded();
      else expect(toggle).toBeCollapsed();
    });

  it('opens the first exercise and an added one, and keeps the state through a move', async () => {
    await render(view({ draft: draft([exercise('Bench press'), exercise('Row')]) }));
    expectExpanded(true, false);
    expect(screen.getByTestId('block-1-summary')).toHaveTextContent('1 × 8');

    await press('template-add-exercise-button');
    await waitFor(() => expect(screen.getByTestId('exercise-picker-item-squat')).toBeTruthy());
    await press('exercise-picker-item-squat');
    expectExpanded(true, false, true);

    await type('block-0-set-0-reps', '6');
    await press('block-0-move-down');
    expectExpanded(false, true);
    expect(value('block-1-set-0-reps')).toBe('6');

    await press('block-1-toggle');
    expect(screen.queryByTestId('block-1-set-0-reps')).toBeNull();
    await press('block-1-toggle');
    expect(value('block-1-set-0-reps')).toBe('6');
  });

  it('expands a collapsed exercise with a set error on every failed save', async () => {
    await render(
      view({
        draft: draft([exercise('Bench press'), exercise('Row', [set({ target_reps_min: 1001 })])]),
      }),
    );
    expectExpanded(true, false);

    await press('template-save-button');
    expect(screen.getByTestId('block-1-set-0-error')).toBeTruthy();

    await press('block-1-toggle');
    expect(screen.queryByTestId('block-1-set-0-error')).toBeNull();
    await press('template-save-button');
    expect(screen.getByTestId('block-1-set-0-error')).toBeTruthy();
    expectExpanded(true, true);
    expect(onSave).not.toHaveBeenCalled();
  });

  it('expands an exercise over its set limit, whose error stays when collapsed', async () => {
    await render(
      view({ draft: draft([exercise('Bench press'), exercise('Row', manySets(101))]) }),
    );

    await press('template-save-button');
    expectExpanded(true, true);

    await press('block-1-toggle');
    expect(screen.getByTestId('block-1-error')).toHaveTextContent(
      'An exercise cannot exceed 100 sets.',
    );
  });

  it('saves the new order of moved exercises, which counts as a change', async () => {
    await render(view({ draft: draft([exercise('Bench press'), exercise('Row')]) }));

    await press('block-1-move-up');
    await press('template-save-button');

    expect(onSave.mock.calls[0][0].exercises.map((item) => item.exercise_id)).toEqual([
      'Row',
      'Bench press',
    ]);
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
  });

  it('announces and slides a moved exercise', async () => {
    await render(view({ draft: draft([exercise('Bench press'), exercise('Row')]) }));

    await press('block-1-move-up');

    expect(screen.getByTestId('reorder-announcement')).toHaveTextContent(
      'Row moved to position 1 of 2',
    );
    expect(screen.getAllByTestId(/^reorder-item-/).map((item) => Boolean(item.props.layout))).toEqual(
      [true, true],
    );
  });

  it.each([
    ['ios', 1],
    ['android', 0],
  ] as const)('announces the error banner by hand on %s: %i times', async (os, times) => {
    jest.replaceProperty(ReactNative.Platform, 'OS', os);
    const announce = jest
      .spyOn(ReactNative.AccessibilityInfo, 'announceForAccessibilityWithOptions')
      .mockImplementation(() => {});
    await render(view({ saveError: 'Name already used.' }));

    expect(announce).toHaveBeenCalledTimes(times);
    if (times) {
      expect(announce).toHaveBeenCalledWith('Name already used.', { queue: true });
    }
  });

  it('locks the form while saving', async () => {
    await render(view({ submitting: true }));

    for (const id of ['editor-back-button', 'add-exercise-button', 'save-button']) {
      expect(screen.getByTestId(`template-${id}`)).toBeDisabled();
    }
    expect(screen.getByTestId('template-name-input')).toHaveProp('editable', false);
    expect(screen.getByTestId('block-0-add-set')).toBeDisabled();
    await press('template-save-button');
    expect(onSave).not.toHaveBeenCalled();
  });
});
