import type { ExerciseHistoryEntry, ExerciseHistoryResponse } from '@elumia/api-client';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useFocusEffect } from 'expo-router';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { ThemeProvider } from '@/features/theme/ThemeProvider';
import {
  ExerciseTrendSection,
  type ExerciseTrendSectionProps,
} from '@/features/workouts/ExerciseTrendSection';

type Load = NonNullable<ExerciseTrendSectionProps['loadHistory']>;

const entry = (id: string, weight: number | null): ExerciseHistoryEntry => ({
  session_id: id,
  session_title: id,
  performed_at: '2026-12-18T12:00:00Z',
  is_record_event: false,
  sets: [
    {
      set_id: `${id}-1`,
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
});

const history = (...items: ExerciseHistoryEntry[]) => ({
  data: {
    items,
    total: items.length,
    limit: 8,
    offset: 0,
    has_more: false,
  } satisfies ExerciseHistoryResponse,
});

const failure = (status: number) => ({
  error: { error: { code: 'failed', message: 'Offline.', details: null } },
  response: { status },
});

async function renderSection(loadHistory: Load, onOpen?: () => void) {
  await render(
    <GestureHandlerRootView>
      <ThemeProvider>
        <ExerciseTrendSection
          exerciseId="ex-bench"
          name="Bench press"
          modality="strength"
          unitSystem="metric"
          heading="Trend"
          testID="trend"
          onOpen={onOpen}
          loadHistory={loadHistory}
        />
      </ThemeProvider>
    </GestureHandlerRootView>,
  );
}

async function refocus() {
  const effect = (useFocusEffect as jest.Mock).mock.calls.at(-1)?.[0] as () => void;
  await act(async () => {
    effect();
  });
}

const absent = (...parts: string[]) =>
  parts.forEach((part) => expect(screen.queryByTestId(`trend-${part}`)).toBeNull());

describe('ExerciseTrendSection', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('asks for the newest 8 sessions and shows a skeleton, then the trend', async () => {
    let resolve!: (result: ReturnType<typeof history>) => void;
    const load = jest.fn<ReturnType<Load>, Parameters<Load>>(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    await renderSection(load);

    expect(screen.getByRole('header')).toHaveTextContent('Trend');
    expect(screen.getByTestId('trend-loading')).toBeTruthy();
    expect(load.mock.calls).toEqual([['ex-bench', { limit: 8, offset: 0 }]]);
    absent('chart', 'empty', 'error');

    await act(async () => resolve(history(entry('b', 80), entry('a', 75))));
    absent('loading', 'left-out', 'open-button');
    expect(screen.getByTestId('trend-value')).toHaveTextContent('80 kg');
    expect(screen.getByTestId('trend-date')).toHaveTextContent(/6 reps/);
    expect(screen.getByText('Weight of the best set, last 2 sessions')).toBeTruthy();
    expect(screen.getByTestId('trend-chart')).toHaveProp(
      'accessibilityLabel',
      'Bench press, weight of the best set',
    );
  });

  it('says how many sessions are left out', async () => {
    await renderSection(async () =>
      history(entry('c', 80), entry('b', 75), entry('a', null)),
    );

    await waitFor(() =>
      expect(screen.getByTestId('trend-left-out')).toHaveTextContent(
        '1 session without a weight is left out',
      ),
    );
  });

  it('shows the empty state without sessions', async () => {
    await renderSection(async () => history());

    await waitFor(() => expect(screen.getByTestId('trend-empty')).toBeTruthy());
    absent('chart', 'loading', 'error', 'left-out');
    expect(screen.queryByText(/of the best set/)).toBeNull();
  });

  it('retries a failed first load', async () => {
    const load = jest
      .fn<ReturnType<Load>, Parameters<Load>>()
      .mockResolvedValueOnce(failure(503))
      .mockResolvedValue(history(entry('a', 80)));
    await renderSection(load, jest.fn());

    await waitFor(() => expect(screen.getByTestId('trend-error')).toBeTruthy());
    expect(screen.getByTestId('trend-open-button')).toBeTruthy();
    absent('loading', 'empty', 'chart');

    await fireEvent.press(screen.getByTestId('trend-error-retry'));
    await waitFor(() => expect(screen.getByTestId('trend-chart')).toBeTruthy());
    absent('error');
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('keeps the data after a failed reload', async () => {
    const load = jest
      .fn<ReturnType<Load>, Parameters<Load>>()
      .mockResolvedValueOnce(history(entry('a', 80)))
      .mockResolvedValue(failure(503));
    await renderSection(load);
    await waitFor(() => expect(screen.getByTestId('trend-chart')).toBeTruthy());

    await refocus();

    await waitFor(() => expect(screen.getByTestId('trend-error')).toBeTruthy());
    expect(screen.getByTestId('trend-value')).toHaveTextContent('80 kg');
  });

  it('keeps only the heading after a 401', async () => {
    const load = jest.fn<ReturnType<Load>, Parameters<Load>>().mockResolvedValue(failure(401));
    await renderSection(load, jest.fn());

    await waitFor(() => expect(screen.queryByTestId('trend-loading')).toBeNull());
    expect(load).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('header')).toHaveTextContent('Trend');
    absent('error', 'empty', 'chart', 'left-out', 'open-button');
  });

  it('calls the open action', async () => {
    const onOpen = jest.fn();
    await renderSection(async () => history(entry('a', 80)), onOpen);
    await waitFor(() => expect(screen.getByTestId('trend-chart')).toBeTruthy());

    await fireEvent.press(screen.getByTestId('trend-open-button'));

    expect(onOpen).toHaveBeenCalledTimes(1);
  });
});
