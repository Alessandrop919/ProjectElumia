import type { WorkoutSessionDetailResponse, WorkoutSetResponse } from '@elumia/api-client';
import { fireEvent, render, screen } from '@testing-library/react-native';
import * as ReactNative from 'react-native';

import { ThemeProvider } from '@/features/theme/ThemeProvider';

import { SessionDetailView, type SessionDetailViewProps } from '../SessionDetailView';

jest.mock('expo-router', () => ({ useSegments: () => ['(app)', 'workouts', '[id]'] }));
jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('react-native-safe-area-context/jest/mock').default,
);

const set = (id: string, values: Partial<WorkoutSetResponse> = {}): WorkoutSetResponse => ({
  id,
  exercise_id: 'bench',
  exercise_slug: null,
  exercise_name: 'Bench press',
  modality: 'strength',
  muscle_group: 'chest',
  equipment: 'barbell',
  entry_order: 0,
  set_number: 1,
  reps: 8,
  weight_kg: 60,
  duration_seconds: null,
  distance_km: null,
  rpe: null,
  is_pr: false,
  ...values,
});

const run = (id: string, values: Partial<WorkoutSetResponse> = {}) =>
  set(id, {
    exercise_id: 'run',
    exercise_name: 'Run',
    modality: 'cardio',
    muscle_group: 'cardio',
    equipment: 'cardio_machine',
    entry_order: 1,
    reps: null,
    weight_kg: null,
    duration_seconds: 1500,
    ...values,
  });

const session = (
  values: Partial<WorkoutSessionDetailResponse> = {},
): WorkoutSessionDetailResponse => ({
  id: 'session',
  title: 'Push day',
  // Local time, so the text does not depend on the time zone of the machine.
  performed_at: new Date(2026, 11, 25, 8, 5).toISOString(),
  duration_seconds: 3600,
  notes: 'Felt good.',
  total_volume_kg: 480,
  total_distance_km: 5,
  pr_count: 2,
  template_id: null,
  created_at: '2026-12-25T08:00:00Z',
  updated_at: '2026-12-25T08:00:00Z',
  // Out of order on purpose.
  sets: [
    run('r1', { distance_km: 5, is_pr: true }),
    set('b2', { set_number: 2, rpe: 9 }),
    set('b1', { is_pr: true }),
  ],
  ...values,
});

const handlers = {
  onBack: jest.fn(),
  onEdit: jest.fn(),
  onDuplicate: jest.fn(),
  onDelete: jest.fn(),
  onSaveAsTemplate: jest.fn(),
  onOpenExercise: jest.fn(),
  onDismissMutationError: jest.fn(),
};

async function renderView(props: Partial<SessionDetailViewProps> = {}) {
  await render(
    <ThemeProvider>
      <SessionDetailView session={session()} unitSystem="metric" {...handlers} {...props} />
    </ThemeProvider>,
  );
}

const originalWindow = ReactNative.Dimensions.get('window');
const setWindowWidth = (width: number) =>
  ReactNative.Dimensions.set({ window: { ...originalWindow, width } });

const textOf = (testID: string) => screen.getByTestId(testID);

describe('SessionDetailView', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    setWindowWidth(390);
  });

  afterAll(() => {
    ReactNative.Dimensions.set({ window: originalWindow });
  });

  it('shows the summary, the set stars, and every set in workout order', async () => {
    await renderView();

    expect(textOf('workout-detail-title')).toHaveTextContent('Push day');
    expect(textOf('workout-detail-performed-at')).toHaveTextContent('2026-12-25 · 08:05');
    expect(textOf('workout-detail-duration')).toHaveTextContent('1:00:00');
    expect(textOf('workout-detail-volume')).toHaveTextContent('480 kg');
    expect(textOf('workout-detail-distance')).toHaveTextContent('5.00 km');
    expect(textOf('workout-detail-notes')).toHaveTextContent('Felt good.');
    expect(textOf('workout-detail-header-pr-tag')).toHaveTextContent('★ 2 records');
    expect(screen.getByRole('img', { name: '3 of 3 sets done' })).toBeOnTheScreen();
    expect(textOf('workout-detail-block-0')).toHaveTextContent(/Bench press.*Strength · 2 sets/);
    expect(textOf('workout-detail-block-1')).toHaveTextContent(/Run.*Cardio · 1 set/);
    expect(textOf('workout-detail-block-pr-0')).toHaveTextContent('★ Record');
    expect(textOf('workout-detail-set-0-0')).toHaveTextContent('Set 160 kg × 8★ 60 kg');
    expect(textOf('workout-detail-set-0-1')).toHaveTextContent('Set 260 kg × 8RPE 9');
    expect(textOf('workout-detail-set-1-0')).toHaveTextContent('Set 125:00 · 5.00 km★ 5.00 km');
    expect(textOf('workout-detail-pr-badge-0-0')).toHaveProp(
      'accessibilityLabel',
      'Personal record, 60 kg',
    );
    expect(screen.queryByTestId('workout-detail-pr-badge-0-1')).toBeNull();
    expect(screen.queryByTestId('workout-detail-pr-banner')).toBeNull();
  });

  it('keeps the exercise name and set count outside the insights link', async () => {
    await renderView();

    const link = textOf('workout-detail-block-link-0');
    expect(link).not.toHaveTextContent(/Bench press|Strength/);
    expect(screen.getByRole('header', { name: 'Bench press' })).toBeOnTheScreen();
    await fireEvent.press(textOf('workout-detail-block-name-0'));
    expect(handlers.onOpenExercise).toHaveBeenCalledWith('bench');
  });

  it('keeps an exercise that appears twice as two blocks, in entry order', async () => {
    await renderView({
      session: session({
        sets: [
          set('again', { entry_order: 2, weight_kg: 70 }),
          run('r1'),
          set('first', { entry_order: 0 }),
        ],
      }),
    });

    expect(textOf('workout-detail-block-0')).toHaveTextContent(/Bench press.*60 kg/);
    expect(textOf('workout-detail-block-1')).toHaveTextContent(/Run.*25:00/);
    expect(textOf('workout-detail-block-2')).toHaveTextContent(/Bench press.*70 kg/);
    expect(screen.queryByTestId('workout-detail-block-3')).toBeNull();
  });

  it('uses imperial units', async () => {
    await renderView({ unitSystem: 'imperial' });

    expect(textOf('workout-detail-volume')).toHaveTextContent('1,058 lb');
    expect(textOf('workout-detail-distance')).toHaveTextContent('3.11 mi');
    expect(textOf('workout-detail-pr-badge-0-0')).toHaveTextContent('★ 132.3 lb');
  });

  it('shows a session with no sets and no optional values', async () => {
    await renderView({
      session: session({ sets: [], duration_seconds: null, notes: null, pr_count: 0 }),
      justSaved: true,
    });

    for (const id of ['duration', 'volume', 'distance']) {
      expect(textOf(`workout-detail-${id}`)).toHaveTextContent('—');
    }
    for (const id of [
      'workout-detail-set-stars',
      'workout-detail-block-0',
      'workout-detail-notes',
      'workout-detail-header-pr-tag',
      'workout-detail-pr-banner',
    ]) {
      expect(screen.queryByTestId(id)).toBeNull();
    }
    expect(textOf('workout-detail-edit-button')).toBeEnabled();
  });

  it('shows cardio values without strength ones, and records without weight or distance', async () => {
    await renderView({
      session: session({
        sets: [
          run('r1', { distance_km: 0, is_pr: true }),
          set('p1', { entry_order: 0, weight_kg: 0, reps: 12, is_pr: true }),
        ],
      }),
    });

    expect(textOf('workout-detail-set-0-0')).toHaveTextContent('Set 1BW × 12★ 12 reps');
    expect(textOf('workout-detail-set-1-0')).toHaveTextContent('Set 125:00★ 25:00');
  });

  it('shows no volume for a cardio session', async () => {
    await renderView({ session: session({ sets: [run('r1')] }) });

    expect(textOf('workout-detail-volume')).toHaveTextContent('—');
    expect(textOf('workout-detail-distance')).toHaveTextContent('5.00 km');
    expect(screen.queryByTestId('workout-detail-block-pr-0')).toBeNull();
  });

  it.each([
    [1, '★ 1', 'New personal record achieved in this session.'],
    [2, '★ 2', '2 new personal records achieved in this session.'],
  ])('shows the record message after a save with %i records', async (count, tag, message) => {
    await renderView({ session: session({ pr_count: count }), justSaved: true });

    expect(textOf('workout-detail-pr-banner')).toHaveTextContent(message, { exact: false });
    expect(
      screen.getByTestId('workout-detail-pr-banner-tag', { includeHiddenElements: true }),
    ).toHaveTextContent(tag);
  });

  it('reports back, the four actions, and the insights link', async () => {
    await renderView();

    for (const [id, handler] of [
      ['back-button', handlers.onBack],
      ['edit-button', handlers.onEdit],
      ['duplicate-button', handlers.onDuplicate],
      ['save-as-template-button', handlers.onSaveAsTemplate],
      ['delete-button', handlers.onDelete],
    ] as const) {
      await fireEvent.press(textOf(`workout-detail-${id}`));
      expect(handler).toHaveBeenCalledTimes(1);
    }
    await fireEvent.press(screen.getByRole('link', { name: 'Open insights for Run' }));
    expect(handlers.onOpenExercise).toHaveBeenCalledWith('run');
  });

  it('locks back and the actions while busy, and marks the duplicate in progress', async () => {
    await renderView({ busy: true, duplicating: true });

    for (const id of ['back', 'edit', 'duplicate', 'save-as-template', 'delete']) {
      expect(textOf(`workout-detail-${id}-button`)).toBeDisabled();
    }
    expect(textOf('workout-detail-duplicate-button')).toBeBusy();
  });

  it('shows a mutation error that can be dismissed', async () => {
    await renderView({ mutationError: 'Unable to delete workout.' });

    expect(textOf('workout-detail-mutation-error-message')).toHaveTextContent(
      'Unable to delete workout.',
    );
    await fireEvent.press(textOf('workout-detail-mutation-error-dismiss'));
    expect(handlers.onDismissMutationError).toHaveBeenCalledTimes(1);
  });

  it.each([
    [959, 'main'],
    [960, 'side'],
  ])('at %ipx puts the summary in the %s column', async (width, column) => {
    setWindowWidth(width);
    await renderView();

    const ids = (testID: string) =>
      textOf(testID).queryAll((node) => node.props.testID === 'workout-detail-summary-card');
    expect(ids(`workout-detail-screen-${column}`)).toHaveLength(1);
    expect(screen.getAllByTestId('workout-detail-summary-card')).toHaveLength(1);
  });
});
