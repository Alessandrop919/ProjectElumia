import type { ActivityHistoryListResponse, ExternalActivityResponse } from '@elumia/api-client';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useRouter } from 'expo-router';
import { Dimensions, StyleSheet } from 'react-native';

import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { EmptyFigure, type EmptyFigureKind } from '@/ui/figures/EmptyFigure';
import { ICON_PATHS } from '@/ui/primitives/Icon';

import { type DuplicateLock, HistorySection } from '../HistorySection';

jest.mock('expo-router', () => ({
  useRouter: jest.fn(),
  useFocusEffect: (effect: () => void) => {
    const { useEffect: useReactEffect } = jest.requireActual('react');
    useReactEffect(effect, [effect]);
  },
}));

const session = (id: string, pr_count: number) => ({
  kind: 'workout' as const,
  workout: {
    id,
    title: `Session ${id}`,
    performed_at: '2026-12-25T18:30:00Z',
    duration_seconds: null,
    set_count: 2,
    exercise_count: 1,
    modalities: ['strength' as const],
    total_volume_kg: 0,
    total_distance_km: 0,
    pr_count,
    created_at: '2026-12-25T18:30:00Z',
    updated_at: '2026-12-25T18:30:00Z',
    exercises: [
      {
        entry_order: 0,
        exercise_id: 'bench',
        exercise_slug: null,
        exercise_name: 'Bench press',
        modality: 'strength' as const,
        muscle_group: 'chest' as const,
        equipment: 'barbell' as const,
        set_count: 2,
        min_reps: 8,
        max_reps: 8,
        top_weight_kg: 80,
        top_distance_km: null,
        top_duration_seconds: null,
        has_pr: pr_count > 0,
        sets: [1, 2].map((set_number) => ({
          set_number,
          reps: 8,
          weight_kg: 80,
          duration_seconds: null,
          distance_km: null,
          is_pr: false,
        })),
      },
    ],
  },
});

const PAGE: ActivityHistoryListResponse = {
  items: [session('a', 2), session('b', 0)],
  total: 2,
  limit: 20,
  offset: 0,
  has_more: false,
};
const loadHistory = jest.fn(async () => ({ data: PAGE }));
const originalWindow = Dimensions.get('window');

function Harness(props: Partial<Parameters<typeof HistorySection>[0]>) {
  const lock: { current: DuplicateLock } = { current: 'idle' };
  return (
    <ThemeProvider>
      <HistorySection
        duplicateLockRef={lock}
        unitSystem="metric"
        loadHistory={loadHistory}
        {...props}
      />
    </ThemeProvider>
  );
}

// Nodes that draw this icon's path inside the element.
const drawn = (id: string, name: keyof typeof ICON_PATHS) =>
  screen.getByTestId(id).queryAll((node) => node.props.d === ICON_PATHS[name]);

const paths = (id: string) =>
  screen
    .getByTestId(id, { includeHiddenElements: true })
    .queryAll((node) => typeof node.props.d === 'string')
    .map((node) => node.props.d);

describe('HistorySection', () => {
  const push = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    (useRouter as jest.Mock).mockReturnValue({ push });
    Dimensions.set({ window: { ...originalWindow, width: 390 } });
  });

  afterAll(() => Dimensions.set({ window: originalWindow }));

  it('shows stars with a text equivalent, records, and a row that opens insights', async () => {
    await render(<Harness />);
    await waitFor(() => expect(screen.getByTestId('history-session-a')).toBeTruthy());

    expect(screen.getByTestId('history-stars-a').props['aria-label']).toBe('2 of 2 sets done');
    expect(screen.getByTestId('history-pr-a-text')).toHaveTextContent('★ 2 records');
    expect(screen.queryByTestId('history-pr-b-text')).toBeNull();
    expect(screen.getByTestId('history-row-a-0').props.accessibilityHint).toBe(
      '2 sets · 8 reps, 80 kg, personal record',
    );

    await fireEvent.press(screen.getByTestId('history-row-a-0'));
    expect(push).toHaveBeenLastCalledWith('/(app)/workouts/insights/bench');
  });

  it('marks durations and distances with icons and keeps them in the accessible names', async () => {
    const [{ workout }] = PAGE.items as ReturnType<typeof session>[];
    const run = {
      ...workout.exercises[0],
      entry_order: 1,
      exercise_id: 'run',
      exercise_name: 'Run',
      modality: 'cardio' as const,
      muscle_group: 'cardio' as const,
      set_count: 1,
      top_distance_km: 5,
      top_duration_seconds: 1500,
    };
    const load = async () => ({
      data: {
        ...PAGE,
        items: [
          {
            kind: 'workout' as const,
            workout: { ...workout, duration_seconds: 0, exercises: [...workout.exercises, run] },
          },
          session('b', 0),
        ],
      },
    });
    await render(<Harness loadHistory={load} />);
    await waitFor(() => expect(screen.getByTestId('history-session-a')).toBeTruthy());

    // A zero duration is still a value; a missing one draws no icon.
    expect(drawn('history-open-a', 'duration')).not.toHaveLength(0);
    expect(drawn('history-open-b', 'duration')).toHaveLength(0);
    expect(screen.getByTestId('history-open-a').props.accessibilityLabel).toMatch(
      /^Open Session a\. \d{4}-\d{2}-\d{2} · \d{2}:\d{2} · 00:00$/,
    );

    expect(drawn('history-row-a-1', 'distance')).not.toHaveLength(0);
    expect(drawn('history-row-a-1', 'duration')).not.toHaveLength(0);
    expect(drawn('history-row-a-0', 'distance')).toHaveLength(0);
    expect(drawn('history-row-a-0', 'duration')).toHaveLength(0);
    expect(screen.getByTestId('history-row-a-1').props.accessibilityHint).toBe(
      '1 set · 5.00 km, 25:00, personal record',
    );

    expect(screen.getByTestId('history-a-muscle-chest')).toHaveTextContent('Chest · 2 sets');
    expect(screen.getByTestId('history-a-muscle-cardio').props.accessibilityLabel).toBe(
      'Cardio, 1 set',
    );
  });

  it('marks an external activity that has a distance and no duration with its distance only', async () => {
    const activity = {
      record_id: 'e1',
      activity_type: 'running',
      start_at: '2026-12-15T23:30:00Z',
      utc_offset_minutes: 120,
      duration_seconds: null,
      distance_km: 5,
    } as ExternalActivityResponse;
    const load = async () => ({
      data: {
        ...PAGE,
        items: [{ kind: 'external_activity' as const, external_activity: activity }],
        total: 1,
      },
    });
    await render(<Harness loadHistory={load} />);
    await waitFor(() => expect(screen.getByTestId('history-external-e1')).toBeTruthy());

    expect(drawn('history-external-e1', 'distance')).not.toHaveLength(0);
    expect(drawn('history-external-e1', 'duration')).toHaveLength(0);
  });

  it.each([
    ['all', 'history-empty', 'workouts'],
    ['strength', 'history-empty-filter', 'logbook'],
  ] as const)('draws the figure of the empty %s list', async (filter, testID, kind) => {
    const figure = async (value: EmptyFigureKind) => {
      await render(
        <ThemeProvider>
          <EmptyFigure kind={value} testID="reference" />
        </ThemeProvider>,
      );
      return paths('reference');
    };
    const expected = await figure(kind);
    const empty = async () => ({ data: { ...PAGE, items: [], total: 0 } });

    await render(<Harness loadHistory={empty} />);
    await waitFor(() => expect(screen.getByTestId('history-empty')).toBeTruthy());
    if (filter !== 'all') {
      await fireEvent.press(screen.getByRole('radio', { name: 'Strength' }));
      await waitFor(() => expect(screen.getByTestId(testID)).toBeTruthy());
    }

    const drawnPaths = screen
      .getByTestId(testID)
      .queryAll((node) => typeof node.props.d === 'string')
      .map((node) => node.props.d);
    expect(drawnPaths).toEqual(expected);
  });

  it('dismisses a failed duplicate', async () => {
    const duplicate = jest.fn(async () => ({ error: new Error('offline') }));
    await render(<Harness duplicate={duplicate} />);
    await waitFor(() => expect(screen.getByTestId('history-duplicate-a')).toBeTruthy());

    await fireEvent.press(screen.getByTestId('history-duplicate-a'));
    await waitFor(() => expect(screen.getByTestId('history-duplicate-error-a')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('history-duplicate-error-a-dismiss'));
    expect(screen.queryByTestId('history-duplicate-error-a')).toBeNull();
  });

  it('puts the cards in two columns from 960px', async () => {
    const cellWidth = () =>
      StyleSheet.flatten(screen.getByTestId('history-session-a').parent!.props.style).width;

    await render(<Harness />);
    await waitFor(() => expect(screen.getByTestId('history-session-a')).toBeTruthy());
    expect(cellWidth()).toBe('100%');

    Dimensions.set({ window: { ...originalWindow, width: 1280 } });
    await waitFor(() => expect(cellWidth()).toBe('49%'));
  });
});
