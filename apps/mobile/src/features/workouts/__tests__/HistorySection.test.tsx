import type { ActivityHistoryListResponse } from '@elumia/api-client';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useRouter } from 'expo-router';
import { Dimensions, StyleSheet } from 'react-native';

import { ThemeProvider } from '@/features/theme/ThemeProvider';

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
