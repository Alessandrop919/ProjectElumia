import type { ExerciseResponse } from '@elumia/api-client';
import { createExercise, updateExercise } from '@elumia/api-client';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { ThemeProvider } from '@/features/theme/ThemeProvider';
import {
  CustomExerciseSheet,
  type CustomExerciseSheetProps,
} from '@/features/workouts/CustomExerciseSheet';

jest.mock('@elumia/api-client', () => ({
  ...jest.requireActual('@elumia/api-client'),
  createExercise: jest.fn(),
  updateExercise: jest.fn(),
}));

const create = createExercise as jest.Mock;
const update = updateExercise as jest.Mock;
const onClose = jest.fn();
const onSaved = jest.fn();

const SAVE_ERROR = 'Unable to save exercise. Check your connection and try again.';

const EXERCISE: ExerciseResponse = {
  id: 'ex-1',
  slug: null,
  name: 'Sled Pull',
  modality: 'strength',
  muscle_group: 'legs',
  equipment: 'barbell',
  is_custom: true,
  is_in_use: false,
  created_at: '2026-12-25T12:00:00Z',
  updated_at: '2026-12-25T12:00:00Z',
};

const sheet = (props: Partial<CustomExerciseSheetProps> = {}) => (
  <ThemeProvider>
    <CustomExerciseSheet
      visible
      exercise={null}
      onClose={onClose}
      onSaved={onSaved}
      {...props}
    />
  </ThemeProvider>
);

const failure = (status: number, message: string, details: unknown = null) => ({
  error: { error: { code: 'error', message, details } },
  response: { status },
});

const typeName = (name: string) =>
  fireEvent.changeText(screen.getByTestId('exercise-form-name'), name);
const submit = () => fireEvent.press(screen.getByTestId('exercise-form-submit'));
const checked = (testID: string) => expect(screen.getByTestId(testID)).toBeChecked();

describe('CustomExerciseSheet', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    create.mockResolvedValue({ data: EXERCISE, response: { status: 201 } });
    update.mockResolvedValue({ data: EXERCISE, response: { status: 200 } });
  });

  it.each([
    ['', 'Enter an exercise name.'],
    ['   ', 'Enter an exercise name.'],
    ['a'.repeat(81), 'Exercise name must be 80 characters or fewer.'],
  ])('rejects the name %j without a request', async (name, message) => {
    await render(sheet());
    await typeName(name);
    await submit();

    expect(screen.getByTestId('exercise-form-name-error')).toHaveTextContent(message);
    expect(create).not.toHaveBeenCalled();
  });

  it.each([
    ['a', 'a'],
    ['a'.repeat(80), 'a'.repeat(80)],
    [`  ${'a'.repeat(80)}  `, 'a'.repeat(80)],
  ])('creates with the trimmed name %j and hands the exercise back', async (typed, name) => {
    await render(sheet());
    await typeName(typed);
    await submit();

    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0][0].body).toEqual({
      name,
      modality: 'strength',
      muscle_group: 'chest',
      equipment: 'dumbbell',
    });
    expect(update).not.toHaveBeenCalled();
    expect(onSaved).toHaveBeenCalledWith(EXERCISE);
  });

  it('prefills an edit and updates that exercise', async () => {
    await render(sheet({ exercise: EXERCISE }));

    expect(screen.getByTestId('exercise-form-name')).toHaveProp('value', 'Sled Pull');
    checked('exercise-form-modality-strength');
    checked('exercise-form-muscle-group-legs');
    checked('exercise-form-equipment-barbell');
    await submit();

    expect(update.mock.calls[0][0]).toMatchObject({
      path: { exercise_id: 'ex-1' },
      body: { name: 'Sled Pull', muscle_group: 'legs', equipment: 'barbell' },
    });
    expect(create).not.toHaveBeenCalled();
    expect(onSaved).toHaveBeenCalledWith(EXERCISE);
  });

  it('applies the cardio defaults and leaves them for strength', async () => {
    await render(sheet());

    await fireEvent.press(screen.getByTestId('exercise-form-modality-cardio'));
    checked('exercise-form-muscle-group-cardio');
    checked('exercise-form-equipment-cardio_machine');

    await fireEvent.press(screen.getByTestId('exercise-form-modality-strength'));
    checked('exercise-form-muscle-group-chest');
    checked('exercise-form-equipment-dumbbell');
  });

  it('restores the saved group and equipment when the saved modality returns', async () => {
    await render(sheet({ exercise: EXERCISE }));

    await fireEvent.press(screen.getByTestId('exercise-form-modality-cardio'));
    await fireEvent.press(screen.getByTestId('exercise-form-modality-strength'));

    checked('exercise-form-muscle-group-legs');
    checked('exercise-form-equipment-barbell');
  });

  it('locks the modality of an exercise in use', async () => {
    await render(sheet({ exercise: { ...EXERCISE, is_in_use: true } }));

    expect(screen.getByTestId('exercise-form-modality-cardio')).toBeDisabled();
    expect(screen.getByText(/Modality is locked/)).toBeOnTheScreen();
  });

  it('shows a server field error under the name', async () => {
    create.mockResolvedValue(
      failure(422, 'Request validation failed.', [
        { loc: ['body', 'name'], msg: 'Name is not allowed.' },
      ]),
    );
    await render(sheet());
    await typeName('Sled');
    await submit();

    expect(screen.getByTestId('exercise-form-name-error')).toHaveTextContent(
      'Name is not allowed.',
    );
    expect(screen.getByTestId('exercise-form-error')).toHaveTextContent(
      /Request validation failed\./,
    );
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('reloads on a 409 and goes back to the newly locked modality', async () => {
    update.mockResolvedValue(failure(409, 'Modality is locked.'));
    const onConflict = jest.fn().mockResolvedValue([{ ...EXERCISE, is_in_use: true }]);
    await render(sheet({ exercise: EXERCISE, onConflict }));
    await fireEvent.press(screen.getByTestId('exercise-form-modality-cardio'));
    await submit();

    expect(onConflict).toHaveBeenCalledTimes(1);
    checked('exercise-form-modality-strength');
    checked('exercise-form-muscle-group-legs');
    checked('exercise-form-equipment-barbell');
    expect(screen.getByTestId('exercise-form-error')).toHaveTextContent(/Modality is locked\./);
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('shows nothing on a 401', async () => {
    create.mockResolvedValue(failure(401, 'Not authenticated.'));
    await render(sheet());
    await typeName('Sled');
    await submit();

    expect(screen.queryByTestId('exercise-form-error')).toBeNull();
    expect(screen.queryByTestId('exercise-form-name-error')).toBeNull();
    expect(onSaved).not.toHaveBeenCalled();
    expect(screen.getByTestId('exercise-form-submit')).toBeEnabled();
  });

  it('keeps the entry after a network failure and saves on retry', async () => {
    create.mockRejectedValueOnce(new Error(''));
    await render(sheet());
    await typeName('Sled');
    await submit();

    expect(screen.getByTestId('exercise-form-error')).toHaveTextContent(new RegExp(SAVE_ERROR));
    await fireEvent.press(screen.getByTestId('exercise-form-error-retry'));
    expect(create).toHaveBeenCalledTimes(2);
    expect(onSaved).toHaveBeenCalledWith(EXERCISE);
  });

  it('sends one request and blocks dismissal while saving', async () => {
    let resolve: (value: unknown) => void = () => {};
    create.mockReturnValue(new Promise((done) => (resolve = done)));
    await render(sheet());
    await typeName('Sled');
    const button = screen.getByTestId('exercise-form-submit');
    await fireEvent.press(button);
    await fireEvent.press(button);

    expect(create).toHaveBeenCalledTimes(1);
    expect(button).toBeBusy();
    expect(screen.getByTestId('exercise-form-cancel')).toBeDisabled();
    expect(screen.getByTestId('exercise-form-backdrop')).toBeDisabled();
    await fireEvent(screen.getByTestId('exercise-form'), 'requestClose');
    expect(onClose).not.toHaveBeenCalled();

    await act(async () => resolve({ data: EXERCISE }));
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it('keeps the picker testIDs, label, and starting name', async () => {
    await render(sheet({ origin: 'picker', initialName: 'Zercher' }));

    expect(screen.getByTestId('custom-exercise-name-input')).toHaveProp('value', 'Zercher');
    expect(screen.getByTestId('custom-exercise-submit-button')).toHaveTextContent(
      'Create and add',
    );
    await fireEvent.press(screen.getByTestId('custom-exercise-cancel-button'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('keeps the typed name when the same exercise is reloaded as in use', async () => {
    const view = await render(sheet({ exercise: EXERCISE }));
    await typeName('Sled Drag');
    await view.rerender(sheet({ exercise: { ...EXERCISE, is_in_use: true } }));

    expect(screen.getByTestId('exercise-form-name')).toHaveProp('value', 'Sled Drag');
    expect(screen.getByTestId('exercise-form-modality-cardio')).toBeDisabled();
  });

  it('shows the picker error text when the picker save fails', async () => {
    create.mockResolvedValue({ error: {}, response: { status: 500 } });
    await render(sheet({ origin: 'picker', initialName: 'Sled' }));
    await fireEvent.press(screen.getByTestId('custom-exercise-submit-button'));

    expect(screen.getByTestId('custom-exercise-error-banner')).toHaveTextContent(
      /Unable to create custom exercise\. Please try again\./,
    );
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('starts over on each opening', async () => {
    const view = await render(sheet());
    await typeName('Sled');
    await view.rerender(sheet({ visible: false }));
    await view.rerender(sheet());

    expect(screen.getByTestId('exercise-form-name')).toHaveProp('value', '');
  });
});
