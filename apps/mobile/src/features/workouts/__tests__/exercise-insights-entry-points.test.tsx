import type {
  ActivityHistoryListResponse,
  ExerciseResponse,
  MeResponse,
  WorkoutSessionDetailResponse,
  WorkoutSessionSummaryResponse,
} from '@elumia/api-client';
import type { Session } from '@supabase/supabase-js';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { useLocalSearchParams, useRouter, useSegments } from 'expo-router';
import type { ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import WorkoutDetailScreen from '@/app/(app)/workouts/[id]';
import ExerciseCatalogScreen from '@/app/(app)/workouts/exercises';
import WorkoutHistoryScreen from '@/app/(app)/workouts/index';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { supabase } from '@/lib/supabase';

const METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const ME: MeResponse = {
  user_id: '11111111-1111-1111-1111-111111111111',
  onboarding_state: 'completed',
  profile: {
    display_name: 'Ada Lovelace',
    locale: 'en-US',
    timezone: 'UTC',
    unit_system: 'metric',
    avatar_url: '',
    theme_mode: 'dark',
    dark_theme: 'umbra',
    light_theme: 'aphelion',
    created_at: '2026-12-12T00:00:00Z',
    updated_at: '2026-12-12T00:00:00Z',
  },
};

const STANDARD_EXERCISE: ExerciseResponse = {
  id: 'ex-bench',
  slug: 'barbell-bench-press',
  name: 'Barbell Bench Press',
  modality: 'strength',
  muscle_group: 'chest',
  equipment: 'barbell',
  is_custom: false,
  is_in_use: true,
  created_at: '2026-12-12T00:00:00Z',
  updated_at: '2026-12-12T00:00:00Z',
};

const CUSTOM_EXERCISE: ExerciseResponse = {
  id: 'ex-custom',
  slug: null,
  name: 'Zercher Squat',
  modality: 'strength',
  muscle_group: 'legs',
  equipment: 'barbell',
  is_custom: true,
  is_in_use: false,
  created_at: '2026-12-15T00:00:00Z',
  updated_at: '2026-12-15T00:00:00Z',
};

const SESSION_DETAIL: WorkoutSessionDetailResponse = {
  id: 'sess-1',
  template_id: null,
  title: 'Push + Squat',
  performed_at: '2026-12-15T14:30:00Z',
  duration_seconds: 2700,
  notes: null,
  total_volume_kg: 1000,
  total_distance_km: 0,
  pr_count: 1,
  sets: [
    {
      id: 'set-1',
      exercise_id: STANDARD_EXERCISE.id,
      exercise_slug: STANDARD_EXERCISE.slug,
      exercise_name: STANDARD_EXERCISE.name,
      muscle_group: STANDARD_EXERCISE.muscle_group,
      equipment: STANDARD_EXERCISE.equipment,
      modality: STANDARD_EXERCISE.modality,
      entry_order: 0,
      set_number: 1,
      reps: 8,
      weight_kg: 80,
      duration_seconds: null,
      distance_km: null,
      rpe: null,
      is_pr: true,
    },
    {
      id: 'set-2',
      exercise_id: CUSTOM_EXERCISE.id,
      exercise_slug: CUSTOM_EXERCISE.slug,
      exercise_name: CUSTOM_EXERCISE.name,
      muscle_group: CUSTOM_EXERCISE.muscle_group,
      equipment: CUSTOM_EXERCISE.equipment,
      modality: CUSTOM_EXERCISE.modality,
      entry_order: 1,
      set_number: 1,
      reps: 5,
      weight_kg: 60,
      duration_seconds: null,
      distance_km: null,
      rpe: null,
      is_pr: false,
    },
  ],
  created_at: '2026-12-15T14:30:00Z',
  updated_at: '2026-12-15T14:30:00Z',
};

const SESSION_SUMMARY: WorkoutSessionSummaryResponse = {
  id: 'sess-1',
  title: 'Push + Squat',
  performed_at: '2026-12-15T14:30:00Z',
  duration_seconds: 2700,
  set_count: 2,
  exercise_count: 2,
  modalities: ['strength'],
  total_volume_kg: 1000,
  total_distance_km: 0,
  pr_count: 1,
  created_at: '2026-12-15T14:30:00Z',
  updated_at: '2026-12-15T14:30:00Z',
  exercises: [
    {
      exercise_id: STANDARD_EXERCISE.id,
      exercise_slug: STANDARD_EXERCISE.slug,
      exercise_name: STANDARD_EXERCISE.name,
      modality: STANDARD_EXERCISE.modality,
      muscle_group: STANDARD_EXERCISE.muscle_group,
      equipment: STANDARD_EXERCISE.equipment,
      entry_order: 0,
      set_count: 1,
      min_reps: 8,
      max_reps: 8,
      top_weight_kg: 80,
      top_duration_seconds: null,
      top_distance_km: null,
      has_pr: true,
      sets: [
        {
          set_number: 1,
          reps: 8,
          weight_kg: 80,
          duration_seconds: null,
          distance_km: null,
          is_pr: true,
        },
      ],
    },
    {
      exercise_id: CUSTOM_EXERCISE.id,
      exercise_slug: CUSTOM_EXERCISE.slug,
      exercise_name: CUSTOM_EXERCISE.name,
      modality: CUSTOM_EXERCISE.modality,
      muscle_group: CUSTOM_EXERCISE.muscle_group,
      equipment: CUSTOM_EXERCISE.equipment,
      entry_order: 1,
      set_count: 1,
      min_reps: 5,
      max_reps: 5,
      top_weight_kg: 60,
      top_duration_seconds: null,
      top_distance_km: null,
      has_pr: false,
      sets: [
        {
          set_number: 1,
          reps: 5,
          weight_kg: 60,
          duration_seconds: null,
          distance_km: null,
          is_pr: false,
        },
      ],
    },
  ],
};

function json(status: number, body?: unknown): Response {
  const payload = body === undefined ? '' : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: (name: string) =>
        name.toLowerCase() === 'content-type' ? 'application/json' : null,
    },
    text: async () => payload,
    json: async () => body,
  } as unknown as Response;
}

function Providers({ children }: { children: ReactNode }) {
  return (
    <SafeAreaProvider initialMetrics={METRICS}>
      <ThemeProvider>
        <AuthProvider>{children}</AuthProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

describe('Exercise insights entry points', () => {
  const originalFetch = globalThis.fetch;
  let push: jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
    push = jest.fn();
    (useRouter as jest.Mock).mockReturnValue({
      push,
      replace: jest.fn(),
      navigate: jest.fn(),
      back: jest.fn(),
      dismissTo: jest.fn(),
      canGoBack: () => true,
      setParams: jest.fn(),
    });
    (useSegments as jest.Mock).mockReturnValue(['(app)', 'workouts']);
    (useLocalSearchParams as jest.Mock).mockReturnValue({});
    (supabase.auth.getSession as jest.Mock).mockResolvedValue({
      data: {
        session: { access_token: 'token', user: { id: ME.user_id } } as unknown as Session,
      },
      error: null,
    });
    (supabase.auth.onAuthStateChange as jest.Mock).mockImplementation(() => ({
      data: { subscription: { unsubscribe: jest.fn() } },
    }));

    globalThis.fetch = jest.fn(async (input: string | Request) => {
      const url = new URL(typeof input === 'string' ? input : input.url);
      if (url.pathname === '/v1/me') {
        return json(200, ME);
      }
      if (url.pathname === `/v1/workouts/${SESSION_DETAIL.id}`) {
        return json(200, SESSION_DETAIL);
      }
      if (url.pathname === '/v1/activity-history') {
        const list: ActivityHistoryListResponse = {
          items: [{ kind: 'workout', workout: SESSION_SUMMARY }],
          total: 1,
          limit: 20,
          offset: 0,
          has_more: false,
        };
        return json(200, list);
      }
      if (url.pathname === '/v1/exercises') {
        return json(200, [STANDARD_EXERCISE, CUSTOM_EXERCISE]);
      }
      return json(404, { error: { code: 'not_found', message: 'Not found', details: null } });
    }) as unknown as typeof fetch;
  });

  afterAll(() => {
    globalThis.fetch = originalFetch;
  });

  it('opens insights from session detail block headers in read mode only, never in edit mode', async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ id: SESSION_DETAIL.id });
    await render(
      <Providers>
        <WorkoutDetailScreen />
      </Providers>,
    );

    await waitFor(() =>
      expect(screen.getByTestId('workout-detail-block-link-0')).toBeTruthy(),
    );

    const standardLink = screen.getByRole('link', {
      name: `Open insights for ${STANDARD_EXERCISE.name}`,
    });
    const customLink = screen.getByRole('link', {
      name: `Open insights for ${CUSTOM_EXERCISE.name}`,
    });
    await fireEvent.press(standardLink);
    await fireEvent.press(customLink);

    expect(push).toHaveBeenNthCalledWith(
      1,
      `/(app)/workouts/insights/${STANDARD_EXERCISE.id}`,
    );
    expect(push).toHaveBeenNthCalledWith(
      2,
      `/(app)/workouts/insights/${CUSTOM_EXERCISE.id}`,
    );

    push.mockClear();
    await fireEvent.press(screen.getByTestId('workout-detail-edit-button'));
    await waitFor(() => expect(screen.getByTestId('workout-editor')).toBeTruthy());

    expect(screen.queryAllByRole('link')).toHaveLength(0);
    expect(screen.queryByLabelText(/Open insights for/)).toBeNull();
    expect(screen.queryByTestId('workout-detail-block-link-0')).toBeNull();
    expect(push).not.toHaveBeenCalled();
  });

  it('splits History card so rows are sibling insight links outside the session pressable', async () => {
    await render(
      <Providers>
        <WorkoutHistoryScreen />
      </Providers>,
    );

    await waitFor(() =>
      expect(screen.getByTestId(`history-session-${SESSION_SUMMARY.id}`)).toBeTruthy(),
    );

    const sessionPressable = screen.getByTestId(`history-open-${SESSION_SUMMARY.id}`);
    expect(sessionPressable.props.accessibilityRole).toBe('button');
    expect(sessionPressable.props.accessibilityLabel).toMatch(/^Open Push \+ Squat\. /);
    expect(sessionPressable.props.accessibilityLabel).not.toContain(STANDARD_EXERCISE.name);
    expect(sessionPressable.props.accessibilityLabel).not.toContain(CUSTOM_EXERCISE.name);
    expect(sessionPressable.props.accessibilityLabel).not.toContain('top ');

    expect(within(sessionPressable).queryAllByRole('link')).toHaveLength(0);
    expect(within(sessionPressable).queryByTestId(`history-row-${SESSION_SUMMARY.id}-0`)).toBeNull();
    expect(within(sessionPressable).queryByTestId(`history-row-${SESSION_SUMMARY.id}-1`)).toBeNull();

    const card = screen.getByTestId(`history-session-${SESSION_SUMMARY.id}`);
    expect(within(card).getAllByRole('link')).toHaveLength(2);

    const standardRow = screen.getByRole('link', {
      name: `Open insights for ${STANDARD_EXERCISE.name}`,
    });
    const customRow = screen.getByRole('link', {
      name: `Open insights for ${CUSTOM_EXERCISE.name}`,
    });
    expect(standardRow.props.testID).toBe(`history-row-${SESSION_SUMMARY.id}-0`);
    expect(customRow.props.testID).toBe(`history-row-${SESSION_SUMMARY.id}-1`);

    await fireEvent.press(standardRow);
    await fireEvent.press(customRow);
    await fireEvent.press(sessionPressable);

    expect(push).toHaveBeenNthCalledWith(
      1,
      `/(app)/workouts/insights/${STANDARD_EXERCISE.id}`,
    );
    expect(push).toHaveBeenNthCalledWith(
      2,
      `/(app)/workouts/insights/${CUSTOM_EXERCISE.id}`,
    );
    expect(push).toHaveBeenNthCalledWith(3, `/(app)/workouts/${SESSION_SUMMARY.id}`);
  });

  it('opens insights from catalog row bodies while keeping Edit and Delete separate', async () => {
    await render(
      <Providers>
        <ExerciseCatalogScreen />
      </Providers>,
    );

    await waitFor(() =>
      expect(screen.getByTestId(`catalog-link-${CUSTOM_EXERCISE.id}`)).toBeTruthy(),
    );

    await fireEvent.press(screen.getByTestId(`catalog-edit-${CUSTOM_EXERCISE.id}`));
    expect(screen.getByTestId('exercise-form')).toBeTruthy();
    expect(push).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('exercise-form-cancel'));

    await fireEvent.press(screen.getByTestId(`catalog-delete-${CUSTOM_EXERCISE.id}`));
    expect(screen.getByTestId('exercise-delete-surface')).toBeTruthy();
    expect(push).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('exercise-delete-cancel'));

    const standardLink = screen.getByRole('link', {
      name: `Open insights for ${STANDARD_EXERCISE.name}`,
    });
    const customLink = screen.getByRole('link', {
      name: `Open insights for ${CUSTOM_EXERCISE.name}`,
    });
    await fireEvent.press(standardLink);
    await fireEvent.press(customLink);

    expect(push).toHaveBeenNthCalledWith(
      1,
      `/(app)/workouts/insights/${STANDARD_EXERCISE.id}`,
    );
    expect(push).toHaveBeenNthCalledWith(
      2,
      `/(app)/workouts/insights/${CUSTOM_EXERCISE.id}`,
    );
  });
});
