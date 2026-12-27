import type { ExerciseResponse } from '@elumia/api-client';
import { createExercise, listExercises } from '@elumia/api-client';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { ExercisePickerSheet } from '@/features/workouts/ExercisePickerSheet';

jest.mock('@elumia/api-client', () => ({
  ...jest.requireActual('@elumia/api-client'),
  createExercise: jest.fn(),
  listExercises: jest.fn(),
}));

const list = listExercises as jest.Mock;
const create = createExercise as jest.Mock;
const onClose = jest.fn();
const onSelectExercise = jest.fn();

const LOAD_ERROR = 'Unable to load exercises. Check your connection and try again.';

const exercise = (overrides: Partial<ExerciseResponse>): ExerciseResponse => ({
  id: 'id',
  slug: null,
  name: 'Exercise',
  modality: 'strength',
  muscle_group: 'chest',
  equipment: 'barbell',
  is_custom: false,
  is_in_use: false,
  created_at: '2026-12-25T12:00:00Z',
  updated_at: '2026-12-25T12:00:00Z',
  ...overrides,
});

const CATALOG = [
  exercise({ id: 'custom-1', name: 'Sled Pull', muscle_group: 'legs', is_custom: true }),
  exercise({
    id: 'run',
    slug: 'outdoor-run',
    name: 'Outdoor Run',
    modality: 'cardio',
    muscle_group: 'cardio',
    equipment: 'cardio_machine',
  }),
  exercise({ id: 'bench', slug: 'barbell-bench-press', name: 'Barbell Bench Press' }),
  exercise({ id: 'row', name: 'Seated Row', muscle_group: 'back', equipment: 'cable' }),
];

const sheet = (visible = true) => (
  <ThemeProvider>
    <ExercisePickerSheet
      visible={visible}
      onClose={onClose}
      onSelectExercise={onSelectExercise}
    />
  </ThemeProvider>
);

const settle = () => act(async () => {});
const open = async () => {
  const view = await render(sheet());
  await settle();
  return view;
};
const press = (testID: string) => fireEvent.press(screen.getByTestId(testID));
const search = (text: string) =>
  fireEvent.changeText(screen.getByTestId('exercise-picker-search'), text);
const items = () =>
  screen.queryAllByTestId(/^exercise-picker-item-/).map((node) => node.props.testID);
const sections = () =>
  screen.queryAllByTestId(/^exercise-picker-section-/).map((node) => node.props.children);

describe('ExercisePickerSheet', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    list.mockResolvedValue({ data: CATALOG });
  });

  it('shows standard exercises by muscle group, then the custom ones', async () => {
    await open();

    expect(sections()).toEqual(['Chest', 'Back', 'Cardio', 'Custom']);
    expect(items()).toEqual([
      'exercise-picker-item-barbell-bench-press',
      'exercise-picker-item-row',
      'exercise-picker-item-outdoor-run',
      'exercise-picker-item-custom-1',
    ]);
  });

  it.each([
    ['  BENCH ', 'barbell-bench-press'],
    ['back', 'row'],
    ['cardio_machine', 'outdoor-run'],
  ])('searches name, muscle group, and equipment: %j', async (text, key) => {
    await open();
    await search(text);

    expect(items()).toEqual([`exercise-picker-item-${key}`]);
  });

  it('selects an exercise, then closes', async () => {
    await open();
    await press('exercise-picker-item-row');

    expect(onSelectExercise).toHaveBeenCalledWith(CATALOG[3]);
    expect(onSelectExercise.mock.invocationCallOrder[0]).toBeLessThan(
      onClose.mock.invocationCallOrder[0],
    );
  });

  it('creates from an empty search result, then selects and closes', async () => {
    const created = exercise({ id: 'new', name: 'Zercher', is_custom: true });
    create.mockResolvedValue({ data: created });
    await open();
    await search(' Zercher ');
    expect(screen.getByTestId('exercise-picker-empty')).toHaveTextContent(
      /No matching exercises/,
    );

    await press('exercise-picker-empty-action');
    expect(screen.getByTestId('custom-exercise-name-input')).toHaveProp('value', 'Zercher');
    await press('custom-exercise-submit-button');

    expect(create.mock.calls[0][0].body.name).toBe('Zercher');
    expect(onSelectExercise).toHaveBeenCalledWith(created);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('custom-exercise-form-card')).toBeNull();
  });

  it('starts an empty form from the header and keeps the search on cancel', async () => {
    await open();
    await search('row');
    await press('exercise-picker-custom-toggle');
    expect(screen.getByTestId('custom-exercise-name-input')).toHaveProp('value', '');
    await press('custom-exercise-cancel-button');

    expect(screen.queryByTestId('custom-exercise-form-card')).toBeNull();
    expect(screen.getByTestId('exercise-picker-search')).toHaveProp('value', 'row');
    expect(onClose).not.toHaveBeenCalled();
  });

  it.each([
    ['an error answer', () => list.mockResolvedValueOnce({ response: { status: 500 } })],
    ['a thrown request', () => list.mockRejectedValueOnce(new Error('offline'))],
  ])('offers a retry after %s', async (_name, fail) => {
    fail();
    await open();
    expect(screen.getByTestId('exercise-picker-error')).toBeOnTheScreen();
    expect(screen.queryByTestId('exercise-picker-empty')).toBeNull();

    await press('exercise-picker-error-retry');
    await settle();

    expect(screen.queryByTestId('exercise-picker-error')).toBeNull();
    expect(items()).toHaveLength(4);
  });

  it('stays silent on 401', async () => {
    list.mockResolvedValue({ error: {}, response: { status: 401 } });
    await open();

    expect(screen.queryByTestId('exercise-picker-error')).toBeNull();
    expect(screen.queryByTestId('exercise-picker-loading')).toBeNull();
  });

  it('reloads on reopen, keeping loaded data when that fails', async () => {
    const view = await open();
    await search('row');
    list.mockResolvedValueOnce({ response: { status: 500 } });

    await view.rerender(sheet(false));
    await view.rerender(sheet());
    await settle();

    expect(list).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId('exercise-picker-search')).toHaveProp('value', '');
    expect(screen.getByTestId('exercise-picker-error')).toHaveTextContent(new RegExp(LOAD_ERROR));
    expect(items()).toHaveLength(4);
  });

  it('ignores the answer of an earlier opening', async () => {
    let answerFirst: (value: unknown) => void = () => {};
    list.mockReturnValueOnce(new Promise((resolve) => (answerFirst = resolve)));
    const view = await open();
    expect(screen.getByTestId('exercise-picker-loading')).toBeOnTheScreen();

    await view.rerender(sheet(false));
    await view.rerender(sheet());
    await settle();
    await act(async () => answerFirst({ data: [] }));

    expect(items()).toHaveLength(4);
  });
});
