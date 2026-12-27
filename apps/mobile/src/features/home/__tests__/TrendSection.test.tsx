import {
  type ExerciseHistoryResponse,
  listExerciseHistory,
  type WorkoutSessionSummaryResponse,
} from '@elumia/api-client';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { TrendSection, type TrendSectionProps } from '@/features/home/TrendSection';
import { ThemeProvider } from '@/features/theme/ThemeProvider';

jest.mock('@elumia/api-client', () => ({
  ...jest.requireActual('@elumia/api-client'),
  listExerciseHistory: jest.fn(),
}));

const mockHistory = listExerciseHistory as unknown as jest.Mock;

const session = (exerciseId: string, name: string) =>
  ({
    id: `s-${exerciseId}`,
    exercises: [
      { exercise_id: exerciseId, exercise_name: name, modality: 'strength', entry_order: 0 },
    ],
  }) as unknown as WorkoutSessionSummaryResponse;

const BENCH = session('ex-bench', 'Bench press');
const SQUAT = session('ex-squat', 'Squat');

const history = (weight: number) => ({
  data: {
    items: [
      {
        session_id: 'a',
        session_title: 'a',
        performed_at: '2026-12-18T12:00:00Z',
        is_record_event: false,
        sets: [
          {
            set_id: 'a-1',
            entry_order: 0,
            set_number: 1,
            reps: 6,
            weight_kg: weight,
            duration_seconds: null,
            distance_km: null,
            rpe: null,
            is_best: true,
          },
        ],
      },
    ],
    total: 1,
    limit: 8,
    offset: 0,
    has_more: false,
  } satisfies ExerciseHistoryResponse,
});

const PROPS: TrendSectionProps = {
  sessions: [BENCH],
  loading: false,
  error: null,
  retry: () => {},
  unitSystem: 'metric',
  onOpen: () => {},
};

const tree = (props: Partial<TrendSectionProps>) => (
  <GestureHandlerRootView>
    <ThemeProvider>
      <TrendSection {...PROPS} {...props} />
    </ThemeProvider>
  </GestureHandlerRootView>
);

const absent = (...parts: string[]) =>
  parts.forEach((part) => expect(screen.queryByTestId(`home-trend-${part}`)).toBeNull());

describe('TrendSection', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockHistory.mockResolvedValue(history(80));
  });

  it('shows a skeleton under a plain heading while the sessions load', async () => {
    await render(tree({ sessions: null, loading: true }));

    expect(screen.getByRole('header')).toHaveTextContent('Exercise trend');
    expect(screen.getByTestId('home-trend-loading')).toBeTruthy();
    absent('empty', 'list-error', 'chart', 'open-button');
    expect(mockHistory).not.toHaveBeenCalled();
  });

  it('retries a failed first load of the sessions, with no empty state', async () => {
    const retry = jest.fn();
    await render(tree({ sessions: null, error: 'Offline.', retry }));

    expect(screen.getByTestId('home-trend-list-error')).toHaveTextContent(/Offline\./);
    absent('empty', 'loading', 'chart');
    await fireEvent.press(screen.getByTestId('home-trend-list-error-retry'));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('keeps only the heading when the sessions never loaded, as after a 401', async () => {
    await render(tree({ sessions: null }));

    expect(screen.getByRole('header')).toHaveTextContent('Exercise trend');
    absent('empty', 'loading', 'list-error', 'chart', 'open-button');
    expect(mockHistory).not.toHaveBeenCalled();
  });

  it('shows the empty state without sessions', async () => {
    await render(tree({ sessions: [] }));

    expect(screen.getByTestId('home-trend-empty')).toHaveTextContent(
      'Log a workout to see your trend here',
    );
    absent('loading', 'list-error', 'chart', 'open-button');
    expect(mockHistory).not.toHaveBeenCalled();
  });

  it('shows the trend under the name of the exercise and opens it', async () => {
    const onOpen = jest.fn();
    await render(tree({ onOpen }));
    await waitFor(() => expect(screen.getByTestId('home-trend-chart')).toBeTruthy());

    expect(screen.getByRole('header')).toHaveTextContent('Bench press');
    expect(mockHistory.mock.calls[0][0].path).toEqual({ exercise_id: 'ex-bench' });
    await fireEvent.press(screen.getByTestId('home-trend-open-button'));
    expect(onOpen).toHaveBeenCalledWith('ex-bench');
  });

  it('keeps the trend on screen when the reload of the sessions fails', async () => {
    await render(tree({ error: 'Offline.' }));
    await waitFor(() => expect(screen.getByTestId('home-trend-chart')).toBeTruthy());

    expect(screen.getByTestId('home-trend-list-error')).toBeTruthy();
    expect(screen.getByTestId('home-trend-value')).toHaveTextContent('80 kg');
  });

  it('never shows the values of an exercise under the name of another', async () => {
    let answerBench!: (result: ReturnType<typeof history>) => void;
    let answerSquat!: (result: ReturnType<typeof history>) => void;
    mockHistory
      .mockImplementationOnce(() => new Promise((done) => (answerBench = done)))
      .mockImplementationOnce(() => new Promise((done) => (answerSquat = done)));
    const view = await render(tree({}));

    await view.rerender(tree({ sessions: [SQUAT] }));

    expect(screen.getByRole('header')).toHaveTextContent('Squat');
    expect(screen.getByTestId('home-trend-loading')).toBeTruthy();
    // The old request answers late.
    await act(async () => answerBench(history(80)));
    absent('chart', 'value');
    await act(async () => answerSquat(history(120)));
    expect(screen.getByTestId('home-trend-value')).toHaveTextContent('120 kg');
  });

  it('drops the loaded values as soon as the exercise changes', async () => {
    const view = await render(tree({}));
    await waitFor(() => expect(screen.getByTestId('home-trend-value')).toBeTruthy());
    mockHistory.mockImplementation(() => new Promise(() => {}));

    await view.rerender(tree({ sessions: [SQUAT] }));

    expect(screen.getByRole('header')).toHaveTextContent('Squat');
    expect(screen.getByTestId('home-trend-loading')).toBeTruthy();
    absent('chart', 'value');
  });
});
