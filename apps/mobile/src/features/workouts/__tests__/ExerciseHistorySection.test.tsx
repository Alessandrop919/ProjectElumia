import type {
  ExerciseHistoryEntry,
  ExerciseHistoryResponse,
  ExerciseHistorySet,
} from '@elumia/api-client';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { useRouter } from 'expo-router';

import {
  ExerciseHistorySection,
  type ExerciseHistorySectionProps,
  formatSetValue,
  formatShortDate,
} from '@/features/workouts/ExerciseHistorySection';
import { ThemeProvider } from '@/features/theme/ThemeProvider';

type Loader = NonNullable<ExerciseHistorySectionProps['loadHistory']>;
type Result = Awaited<ReturnType<Loader>>;

const set = (overrides: Partial<ExerciseHistorySet> = {}): ExerciseHistorySet => ({
  set_id: 'set-1',
  entry_order: 0,
  set_number: 1,
  reps: 8,
  weight_kg: 80,
  duration_seconds: null,
  distance_km: null,
  rpe: null,
  is_best: false,
  ...overrides,
});

const entry = (
  id: string,
  overrides: Partial<ExerciseHistoryEntry> = {},
): ExerciseHistoryEntry => ({
  session_id: id,
  session_title: `Session ${id}`,
  performed_at: '2026-12-15T12:00:00Z',
  is_record_event: false,
  sets: [set({ set_id: `${id}-s1` })],
  ...overrides,
});

const entries = (count: number, prefix = 'p') =>
  Array.from({ length: count }, (_, index) => entry(`${prefix}${index + 1}`));

const page = (
  items: ExerciseHistoryEntry[],
  overrides: Partial<ExerciseHistoryResponse> = {},
): Result => ({
  data: { items, total: items.length, limit: 20, offset: 0, has_more: false, ...overrides },
});

const failure = (status: number, message: string): Result => ({
  error: { error: { code: 'x', message, details: null } },
  response: { status },
});

function deferred() {
  let resolve!: (result: Result) => void;
  const promise = new Promise<Result>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

const section = (loadHistory: Loader, props: Partial<ExerciseHistorySectionProps> = {}) => (
  <ThemeProvider>
    <ExerciseHistorySection
      exerciseId="ex-1"
      modality="strength"
      unitSystem="metric"
      refreshToken={0}
      loadHistory={loadHistory}
      {...props}
    />
  </ThemeProvider>
);

const cards = () => screen.queryAllByTestId(/^insights-history-card-/);
const press = (testID: string) => fireEvent.press(screen.getByTestId(testID));
const settle = (run: () => void = () => {}) => act(async () => run());

describe('ExerciseHistorySection', () => {
  it('shows a skeleton, then cards with sets, RPE, best and record, linking to the session', async () => {
    const first = deferred();
    const push = jest.fn();
    (useRouter as jest.Mock).mockReturnValue({ push });
    const load = jest.fn<ReturnType<Loader>, Parameters<Loader>>(() => first.promise);

    await render(section(load));
    expect(screen.getByTestId('insights-history-loading')).toBeTruthy();
    expect(screen.queryByTestId('insights-history-total')).toBeNull();

    await settle(() =>
      first.resolve(
        page([
          entry('a', {
            is_record_event: true,
            sets: [set(), set({ set_id: 'set-2', set_number: 2, rpe: 9, is_best: true })],
          }),
          entry('b'),
        ]),
      ),
    );

    expect(load.mock.calls).toEqual([['ex-1', { limit: 20, offset: 0 }]]);
    expect(screen.queryByTestId('insights-history-loading')).toBeNull();
    expect(screen.getByRole('header', { name: 'History' })).toBeTruthy();
    expect(screen.getByTestId('insights-history-total').props.children).toBe('2 sessions');

    const card = within(screen.getByTestId('insights-history-card-a'));
    expect(card.getByText('Session a')).toBeTruthy();
    expect(card.getByTestId('insights-history-date-a').props.children).toBe('2026-12-15');
    expect(card.getByText('★ Record')).toBeTruthy();
    expect(card.getByTestId('insights-history-set-value-a-0').props.children).toBe('80 kg × 8');
    expect(card.queryByTestId('insights-history-set-rpe-a-0')).toBeNull();
    expect(card.getByTestId('insights-history-set-rpe-a-1').props.children).toBe('RPE 9');
    expect(card.queryByTestId('insights-history-best-a-0')).toBeNull();
    expect(card.getByTestId('insights-history-best-a-1')).toBeTruthy();
    expect(screen.queryByTestId('insights-history-pr-b')).toBeNull();
    expect(screen.queryByTestId('insights-history-load-more')).toBeNull();
    expect(screen.getByLabelText('Open Session a, 2026-12-15, personal record')).toBeTruthy();
    expect(screen.getByLabelText('Open Session b, 2026-12-15')).toBeTruthy();

    await press('insights-history-card-b');
    expect(push).toHaveBeenCalledWith('/(app)/workouts/b');
  });

  it('shows the empty state for no sessions', async () => {
    await render(section(async () => page([])));

    expect(screen.getByTestId('insights-history-empty')).toBeTruthy();
    expect(screen.getByTestId('insights-history-empty-figure', { includeHiddenElements: true }))
      .toBeTruthy();
    expect(screen.getByTestId('insights-history-total').props.children).toBe('0 sessions');
  });

  it('keeps a full page without Load more when it is the last one', async () => {
    await render(section(async () => page(entries(20))));

    expect(cards()).toHaveLength(20);
    expect(screen.queryByTestId('insights-history-load-more')).toBeNull();
  });

  it('loads from the loaded count, drops repeated sessions, and keeps cards on failure', async () => {
    const results = [
      page(entries(20), { total: 22, has_more: true }),
      failure(503, 'Network offline.'),
      // The first item repeats the last one of page 1.
      page([entry('p20'), entry('p21')], { total: 22, has_more: true }),
      page([entry('p22')], { total: 22 }),
    ];
    const load = jest.fn<ReturnType<Loader>, Parameters<Loader>>(async () => results.shift()!);
    await render(section(load));

    await press('insights-history-load-more');
    expect(screen.getByTestId('insights-history-more-error')).toBeTruthy();
    expect(screen.getByText('Network offline.')).toBeTruthy();
    expect(screen.queryByTestId('insights-history-load-error')).toBeNull();
    expect(cards()).toHaveLength(20);

    await press('insights-history-more-error-retry');
    expect(screen.queryByTestId('insights-history-more-error')).toBeNull();
    expect(cards()).toHaveLength(21);

    await press('insights-history-load-more');
    expect(cards()).toHaveLength(22);
    expect(screen.queryByTestId('insights-history-load-more')).toBeNull();
    expect(load.mock.calls.map(([, query]) => query)).toEqual([
      { limit: 20, offset: 0 },
      { limit: 20, offset: 20 },
      { limit: 20, offset: 20 },
      { limit: 20, offset: 21 },
    ]);
  });

  it('retries a failed first load', async () => {
    const results: (() => Promise<Result>)[] = [
      () => Promise.reject(new Error('down')),
      async () => page(entries(1)),
    ];
    await render(section(() => results.shift()!()));

    expect(screen.getByTestId('insights-history-load-error')).toBeTruthy();
    expect(screen.queryByTestId('insights-history-loading')).toBeNull();
    expect(screen.queryByTestId('insights-history-empty')).toBeNull();

    await press('insights-history-load-error-retry');
    expect(screen.queryByTestId('insights-history-load-error')).toBeNull();
    expect(cards()).toHaveLength(1);
    expect(screen.getByTestId('insights-history-total').props.children).toBe('1 session');
  });

  it('keeps loaded cards when a refresh fails', async () => {
    const results = [page(entries(2)), failure(500, 'Refresh failed.')];
    const load: Loader = async () => results.shift()!;
    const view = await render(section(load));

    await view.rerender(section(load, { refreshToken: 1 }));
    await settle();

    expect(screen.getByTestId('insights-history-load-error')).toBeTruthy();
    expect(cards()).toHaveLength(2);
  });

  it('shows no error on 401', async () => {
    await render(section(async () => failure(401, 'Unauthorized')));

    expect(screen.queryByTestId('insights-history-load-error')).toBeNull();
    expect(screen.queryByText('Unauthorized')).toBeNull();
  });

  it('restarts from offset 0 on refresh, blocks Load more, and ignores the stale page', async () => {
    const stale = deferred();
    const fresh = deferred();
    const results = [
      Promise.resolve(page(entries(20), { total: 21, has_more: true })),
      stale.promise,
      fresh.promise,
    ];
    const load = jest.fn<ReturnType<Loader>, Parameters<Loader>>(() => results.shift()!);
    const view = await render(section(load));

    await press('insights-history-load-more');
    // A second press while loading sends nothing.
    await press('insights-history-load-more');
    expect(load).toHaveBeenCalledTimes(2);

    await view.rerender(section(load, { refreshToken: 1 }));
    await settle();
    expect(load.mock.calls[2][1]).toEqual({ limit: 20, offset: 0 });
    await press('insights-history-load-more');
    expect(load).toHaveBeenCalledTimes(3);

    await settle(() => stale.resolve(page([entry('stale')], { total: 21 })));
    expect(screen.queryByTestId('insights-history-card-stale')).toBeNull();
    expect(cards()).toHaveLength(20);

    await settle(() => fresh.resolve(page([entry('fresh')])));
    expect(cards().map((card) => card.props.testID)).toEqual(['insights-history-card-fresh']);
    expect(screen.queryByTestId('insights-history-load-more')).toBeNull();
  });

  it('formats set values by modality and unit system', () => {
    const cardio = set({ reps: null, weight_kg: null, distance_km: 5, duration_seconds: 1500 });

    expect(formatSetValue(set(), 'strength', 'imperial')).toBe('176.4 lb × 8');
    expect(formatSetValue(set({ reps: null }), 'strength', 'metric')).toBe('80 kg');
    expect(formatSetValue(set({ weight_kg: null, reps: 1 }), 'strength', 'metric')).toBe('1 rep');
    expect(formatSetValue(set({ weight_kg: 0, reps: 12 }), 'strength', 'metric')).toBe('12 reps');
    expect(formatSetValue(set({ weight_kg: null, reps: null }), 'strength', 'metric')).toBe('—');
    expect(formatSetValue(cardio, 'cardio', 'imperial')).toBe('3.11 mi · 25:00');
    expect(formatSetValue({ ...cardio, distance_km: 0 }, 'cardio', 'metric')).toBe('25:00');
    expect(
      formatSetValue({ ...cardio, distance_km: null, duration_seconds: null }, 'cardio', 'metric'),
    ).toBe('—');
    expect(formatShortDate(null)).toBe('—');
    expect(formatShortDate('not a date')).toBe('not a date');
  });
});
