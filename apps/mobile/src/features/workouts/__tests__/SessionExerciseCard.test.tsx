import type {
  ExerciseHistoryEntry,
  ExerciseHistoryResponse,
  WorkoutSetResponse,
} from '@elumia/api-client';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { ThemeProvider } from '@/features/theme/ThemeProvider';
import type { ExerciseTrendSectionProps } from '@/features/workouts/ExerciseTrendSection';
import {
  SessionExerciseCard,
  type SessionExerciseCardProps,
} from '@/features/workouts/SessionExerciseCard';
import { ICON_PATHS } from '@/ui/primitives/Icon';

type Load = NonNullable<ExerciseTrendSectionProps['loadHistory']>;

const PERFORMED_AT = '2026-12-18T12:00:00Z';

const strengthSet = (
  id: string,
  values: Partial<WorkoutSetResponse> = {},
): WorkoutSetResponse => ({
  id,
  exercise_id: 'ex-bench',
  exercise_slug: 'barbell-bench-press',
  exercise_name: 'Bench press',
  modality: 'strength',
  muscle_group: 'chest',
  equipment: 'barbell',
  entry_order: 0,
  set_number: 1,
  reps: 8,
  weight_kg: 80,
  duration_seconds: null,
  distance_km: null,
  rpe: null,
  is_pr: false,
  ...values,
});

const cardioSet = (
  id: string,
  values: Partial<WorkoutSetResponse> = {},
): WorkoutSetResponse =>
  strengthSet(id, {
    exercise_id: 'ex-run',
    exercise_slug: 'treadmill-run',
    exercise_name: 'Run',
    modality: 'cardio',
    muscle_group: 'cardio',
    equipment: 'cardio_machine',
    entry_order: 1,
    reps: null,
    weight_kg: null,
    duration_seconds: 1500,
    distance_km: 5,
    ...values,
  });

const historyEntry = (
  id: string,
  performedAt: string,
  values: {
    weight_kg?: number | null;
    reps?: number | null;
    distance_km?: number | null;
    duration_seconds?: number | null;
    is_record_event?: boolean;
  },
): ExerciseHistoryEntry => ({
  session_id: id,
  session_title: id,
  performed_at: performedAt,
  is_record_event: values.is_record_event ?? false,
  sets: [
    {
      set_id: `${id}-1`,
      entry_order: 0,
      set_number: 1,
      reps: values.reps ?? null,
      weight_kg: values.weight_kg ?? null,
      duration_seconds: values.duration_seconds ?? null,
      distance_km: values.distance_km ?? null,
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
  error: { error: { code: 'failed', message: 'Trend unavailable.', details: null } },
  response: { status },
});

async function renderCard(props: Partial<SessionExerciseCardProps> = {}) {
  await render(
    <GestureHandlerRootView>
      <ThemeProvider>
        <SessionExerciseCard
          sets={[
            strengthSet('s2', { set_number: 2, reps: 6, weight_kg: 85 }),
            strengthSet('s1', { set_number: 1, reps: 8, weight_kg: 80 }),
          ]}
          performedAt={PERFORMED_AT}
          unitSystem="metric"
          onOpen={jest.fn()}
          loadHistory={async () =>
            history(
              historyEntry('s-current', PERFORMED_AT, {
                weight_kg: 85,
                reps: 6,
                is_record_event: true,
              }),
              historyEntry('s-prev', '2026-12-11T12:00:00Z', { weight_kg: 80, reps: 8 }),
            )
          }
          {...props}
        />
      </ThemeProvider>
    </GestureHandlerRootView>,
  );
}

// Nodes that draw this icon's path inside the element.
const drawn = (id: string, name: keyof typeof ICON_PATHS) =>
  screen.getByTestId(id).queryAll((node) => node.props.d === ICON_PATHS[name]);

describe('SessionExerciseCard', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders nothing when sets are empty', async () => {
    await renderCard({ sets: [] });
    expect(screen.queryByTestId('session-exercise-card')).toBeNull();
  });

  it('renders artwork, Exercise Insights link with accessible name, compact sets, and trend bounded by `until`', async () => {
    const onOpen = jest.fn();
    const load = jest
      .fn<ReturnType<Load>, Parameters<Load>>()
      .mockResolvedValue(
        history(
          historyEntry('s-current', PERFORMED_AT, { weight_kg: 85, reps: 6 }),
          historyEntry('s-prev', '2026-12-11T12:00:00Z', { weight_kg: 80, reps: 8 }),
        ),
      );

    await renderCard({ onOpen, loadHistory: load });

    expect(screen.getByTestId('session-exercise-card-artwork')).toBeOnTheScreen();
    expect(screen.getByTestId('session-exercise-card-sets')).toHaveTextContent(
      '8 × 80 · 6 × 85 kg',
    );
    expect(screen.queryByTestId('session-exercise-card-pr')).toBeNull();

    // Link wraps artwork and excludes exercise name / set count text.
    const link = screen.getByRole('link', { name: 'Open insights for Bench press' });
    expect(link).not.toHaveTextContent(/Bench press|Strength/);
    expect(screen.getByRole('header', { name: 'Bench press' })).toBeOnTheScreen();
    expect(screen.getByText('Strength · 2 sets')).toBeOnTheScreen();

    await fireEvent.press(link);
    expect(onOpen).toHaveBeenCalledTimes(1);

    await fireEvent.press(screen.getByTestId('session-exercise-card-name'));
    expect(onOpen).toHaveBeenCalledTimes(2);

    await waitFor(() =>
      expect(screen.getByTestId('session-exercise-card-trend-chart')).toBeOnTheScreen(),
    );
    expect(load.mock.calls).toEqual([
      ['ex-bench', { limit: 8, offset: 0, until: PERFORMED_AT }],
    ]);
    // Current session (at `until`) is selected first in the trend, with no section heading.
    expect(screen.getByTestId('session-exercise-card-trend-value')).toHaveTextContent('85 kg');
    expect(screen.getByTestId('session-exercise-card-trend-date')).toHaveTextContent(
      /18 December · 6 reps/,
    );
    expect(screen.queryByRole('header', { name: 'Trend' })).toBeNull();
  });

  it('renders record stars (★) and RPE in compact sets and converts to imperial units', async () => {
    await renderCard({
      unitSystem: 'imperial',
      sets: [
        strengthSet('s1', { set_number: 1, reps: 8, weight_kg: 60, is_pr: true, rpe: 8 }),
        strengthSet('s2', { set_number: 2, reps: 6, weight_kg: 62.5, rpe: 9 }),
      ],
      loadHistory: async () =>
        history(
          historyEntry('s-current', PERFORMED_AT, {
            weight_kg: 62.5,
            reps: 6,
            is_record_event: true,
          }),
        ),
    });

    expect(screen.getByTestId('session-exercise-card-pr')).toHaveTextContent('★ Record');
    expect(screen.getByTestId('session-exercise-card-set-pr-0')).toHaveTextContent('★');
    expect(screen.queryByTestId('session-exercise-card-set-pr-1')).toBeNull();
    expect(screen.getByTestId('session-exercise-card-set-rpe-0')).toHaveTextContent('RPE 8');
    expect(screen.getByTestId('session-exercise-card-set-rpe-1')).toHaveTextContent('RPE 9');
    expect(screen.getByTestId('session-exercise-card-sets')).toHaveTextContent(
      '8 × 132.3 ★ RPE 8 · 6 × 137.8 lb RPE 9',
    );

    await waitFor(() =>
      expect(screen.getByTestId('session-exercise-card-trend-chart')).toBeOnTheScreen(),
    );
    // Single-session trend state in imperial.
    expect(screen.getByTestId('session-exercise-card-trend-value')).toHaveTextContent('137.8 lb');
    expect(screen.getByText('Weight of the best set, 1 session')).toBeOnTheScreen();
    expect(screen.getByTestId('trend-star-s-current')).toBeOnTheScreen();
    expect(screen.queryAllByTestId(/^trend-link-/)).toHaveLength(0);
  });

  it('handles bodyweight, mixed weighted/bodyweight, and missing-rep strength sets', async () => {
    await renderCard({
      sets: [
        strengthSet('s1', { set_number: 1, reps: 8, weight_kg: 80 }),
        strengthSet('s2', { set_number: 2, reps: 12, weight_kg: 0 }),
        strengthSet('s3', { set_number: 3, reps: null, weight_kg: 20 }),
        strengthSet('s4', { set_number: 4, reps: null, weight_kg: null }),
      ],
    });

    expect(screen.getByTestId('session-exercise-card-sets')).toHaveTextContent(
      '8 × 80 kg · 12 × BW · 20 kg · BW',
    );
  });

  it.each([
    ['metric', '25:00 / 5.00 km ★ RPE 7 · 15:00 / 3.00 km · 10:00 · 2.00 km · 00:00 · —', '5.00 km'],
    [
      'imperial',
      '25:00 / 3.11 mi ★ RPE 7 · 15:00 / 1.86 mi · 10:00 · 1.24 mi · 00:00 · —',
      '3.11 mi',
    ],
  ] as const)(
    'formats cardio sets and cardio trend in %s units',
    async (unitSystem, expectedSetsText, expectedTrendValue) => {
      await renderCard({
        unitSystem,
        sets: [
          cardioSet('c1', { set_number: 1, duration_seconds: 1500, distance_km: 5, is_pr: true, rpe: 7 }),
          cardioSet('c2', { set_number: 2, duration_seconds: 900, distance_km: 3 }),
          cardioSet('c3', { set_number: 3, duration_seconds: 600, distance_km: 0 }),
          cardioSet('c4', { set_number: 4, duration_seconds: null, distance_km: 2 }),
          cardioSet('c5', { set_number: 5, duration_seconds: 0, distance_km: null }),
          cardioSet('c6', { set_number: 6, duration_seconds: null, distance_km: null }),
        ],
        loadHistory: async () =>
          history(
            historyEntry('c-now', PERFORMED_AT, {
              distance_km: 5,
              duration_seconds: 1500,
              is_record_event: true,
            }),
          ),
      });

      expect(screen.getByRole('link', { name: 'Open insights for Run' })).toBeOnTheScreen();
      expect(screen.getByText('Cardio · 6 sets')).toBeOnTheScreen();
      expect(screen.getByTestId('session-exercise-card-sets')).toHaveTextContent(expectedSetsText);

      await waitFor(() =>
        expect(screen.getByTestId('session-exercise-card-trend-chart')).toBeOnTheScreen(),
      );
      expect(screen.getByTestId('session-exercise-card-trend-value')).toHaveTextContent(
        expectedTrendValue,
      );
      expect(screen.getByText('Distance of the best set, 1 session')).toBeOnTheScreen();
    },
  );

  it.each([
    ['both values', { duration_seconds: 1, distance_km: 0.01 }, 1, 1],
    ['zero distance', { duration_seconds: 1, distance_km: 0 }, 1, 0],
    ['negative distance', { duration_seconds: 1, distance_km: -0.01 }, 1, 0],
    ['zero duration beside a distance', { duration_seconds: 0, distance_km: 0.01 }, 0, 1],
    ['zero duration alone', { duration_seconds: 0, distance_km: null }, 1, 0],
    ['negative duration', { duration_seconds: -1, distance_km: 0.01 }, 0, 1],
  ])('marks cardio values with their icons: %s', async (_case, values, duration, distance) => {
    await renderCard({ sets: [cardioSet('c1', values)] });

    expect(drawn('session-exercise-card-set-0', 'duration').length > 0).toBe(duration === 1);
    expect(drawn('session-exercise-card-set-0', 'distance').length > 0).toBe(distance === 1);
    expect(screen.queryAllByRole('img', { name: 'Duration' })).toHaveLength(duration);
    expect(screen.queryAllByRole('img', { name: 'Distance' })).toHaveLength(distance);
  });

  it('adds no metric icon to strength sets', async () => {
    await renderCard();

    expect(drawn('session-exercise-card-sets', 'duration')).toHaveLength(0);
    expect(drawn('session-exercise-card-sets', 'distance')).toHaveLength(0);
  });

  it('isolates a failed trend load with retry while sibling cards stay usable (AC-7)', async () => {
    const failingLoad = jest
      .fn<ReturnType<Load>, Parameters<Load>>()
      .mockResolvedValueOnce(failure(503))
      .mockResolvedValue(
        history(historyEntry('bench-now', PERFORMED_AT, { weight_kg: 80, reps: 8 })),
      );
    const healthyLoad = jest
      .fn<ReturnType<Load>, Parameters<Load>>()
      .mockResolvedValue(
        history(historyEntry('run-now', PERFORMED_AT, { distance_km: 5, duration_seconds: 1500 })),
      );
    const onOpenRun = jest.fn();

    await render(
      <GestureHandlerRootView>
        <ThemeProvider>
          <SessionExerciseCard
            testID="card-bench"
            sets={[strengthSet('b1')]}
            performedAt={PERFORMED_AT}
            unitSystem="metric"
            onOpen={jest.fn()}
            loadHistory={failingLoad}
          />
          <SessionExerciseCard
            testID="card-run"
            sets={[cardioSet('r1')]}
            performedAt={PERFORMED_AT}
            unitSystem="metric"
            onOpen={onOpenRun}
            loadHistory={healthyLoad}
          />
        </ThemeProvider>
      </GestureHandlerRootView>,
    );

    await waitFor(() => expect(screen.getByTestId('card-bench-trend-error')).toBeOnTheScreen());
    expect(screen.getByTestId('card-bench-trend-error')).toHaveTextContent(/Trend unavailable\./);
    expect(screen.getByTestId('card-bench-trend-error-retry')).toBeOnTheScreen();
    expect(screen.getByTestId('card-run-trend-chart')).toBeOnTheScreen();
    expect(screen.getByTestId('card-run-trend-value')).toHaveTextContent('5.00 km');

    // Sibling section remains interactive while the first card has an error.
    await fireEvent.press(screen.getByRole('link', { name: 'Open insights for Run' }));
    expect(onOpenRun).toHaveBeenCalledTimes(1);

    // Retrying the failed section recovers only that section.
    await fireEvent.press(screen.getByTestId('card-bench-trend-error-retry'));
    await waitFor(() => expect(screen.getByTestId('card-bench-trend-chart')).toBeOnTheScreen());
    expect(screen.queryByTestId('card-bench-trend-error')).toBeNull();
    expect(screen.getByTestId('card-bench-trend-value')).toHaveTextContent('80 kg');
    expect(failingLoad).toHaveBeenCalledTimes(2);
    expect(healthyLoad).toHaveBeenCalledTimes(1);
  });
});
