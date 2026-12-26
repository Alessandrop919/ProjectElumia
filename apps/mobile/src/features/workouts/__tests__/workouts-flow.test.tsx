import type {
  ExerciseResponse,
  MeResponse,
  WorkoutSessionDetailResponse,
  WorkoutSessionWriteRequest,
} from '@elumia/api-client';
import type { Session } from '@supabase/supabase-js';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { Stack, useLocalSearchParams, useRouter, useSegments } from 'expo-router';
import type { ReactNode } from 'react';
import { Appearance, BackHandler, StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import WorkoutDetailScreen from '@/app/(app)/workouts/[id]';
import NewWorkoutScreen from '@/app/(app)/workouts/new';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { clearCachedAppearance, writeCachedAppearance } from '@/features/theme/appearance-storage';
import { ThemeProvider } from '@/features/theme/ThemeProvider';
import {
  ConstellationChart,
  type ConstellationExerciseSeries,
} from '@/features/workouts/ConstellationChart';
import { WorkoutEditorView } from '@/features/workouts/WorkoutEditorView';
import { supabase } from '@/lib/supabase';

const INITIAL_SAFE_AREA_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const MOCK_SESSION = {
  access_token: 'mock-access-token',
  refresh_token: 'mock-refresh-token',
  expires_in: 3600,
  token_type: 'bearer',
  user: {
    id: '11111111-1111-1111-1111-111111111111',
    email: 'ada@example.com',
  },
} as unknown as Session;

function makeMe(unitSystem: 'metric' | 'imperial'): MeResponse {
  return {
    user_id: '11111111-1111-1111-1111-111111111111',
    onboarding_state: 'completed',
    profile: {
      display_name: 'Ada Lovelace',
      locale: 'en-US',
      timezone: 'UTC',
      unit_system: unitSystem,
      avatar_url: 'https://api.dicebear.com/9.x/bottts-neutral/png?seed=ada1234567890abc&size=128',
      theme_mode: 'dark',
      dark_theme: 'umbra',
      light_theme: 'aphelion',
      created_at: '2026-12-12T00:00:00Z',
      updated_at: '2026-12-12T00:00:00Z',
    },
  };
}

const BENCH_EXERCISE: ExerciseResponse = {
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

const RUN_EXERCISE: ExerciseResponse = {
  id: 'ex-run',
  slug: 'outdoor-run',
  name: 'Outdoor Run',
  modality: 'cardio',
  muscle_group: 'cardio',
  equipment: 'none',
  is_custom: false,
  is_in_use: false,
  created_at: '2026-12-12T00:00:00Z',
  updated_at: '2026-12-12T00:00:00Z',
};

const CUSTOM_ZERCHER: ExerciseResponse = {
  id: 'ex-custom-zercher',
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

const HYBRID_SESSION_DETAIL: WorkoutSessionDetailResponse = {
  id: 'sess-101',
  template_id: null,
  title: 'Hybrid Push + Run',
  performed_at: '2026-12-15T14:30:00Z',
  duration_seconds: 2700,
  notes: 'Strong lockout on final set.',
  total_volume_kg: 1224.8,
  total_distance_km: 5.0,
  pr_count: 2,
  sets: [
    {
      id: 'set-1',
      exercise_id: 'ex-bench',
      exercise_slug: 'barbell-bench-press',
      exercise_name: 'Barbell Bench Press',
      muscle_group: 'chest',
      equipment: 'barbell',
      modality: 'strength',
      entry_order: 0,
      set_number: 1,
      reps: 8,
      weight_kg: 61.23,
      duration_seconds: null,
      distance_km: null,
      rpe: 8.5,
      is_pr: true,
    },
    {
      id: 'set-2',
      exercise_id: 'ex-bench',
      exercise_slug: 'barbell-bench-press',
      exercise_name: 'Barbell Bench Press',
      muscle_group: 'chest',
      equipment: 'barbell',
      modality: 'strength',
      entry_order: 0,
      set_number: 2,
      reps: 8,
      weight_kg: 61.23,
      duration_seconds: null,
      distance_km: null,
      rpe: 9.0,
      is_pr: false,
    },
    {
      id: 'set-3',
      exercise_id: 'ex-custom-zercher',
      exercise_slug: null,
      exercise_name: 'Zercher Squat',
      muscle_group: 'legs',
      equipment: 'barbell',
      modality: 'strength',
      entry_order: 1,
      set_number: 1,
      reps: 5,
      weight_kg: null,
      duration_seconds: null,
      distance_km: null,
      rpe: null,
      is_pr: false,
    },
    {
      id: 'set-4',
      exercise_id: 'ex-run',
      exercise_slug: 'outdoor-run',
      exercise_name: 'Outdoor Run',
      muscle_group: 'cardio',
      equipment: 'none',
      modality: 'cardio',
      entry_order: 2,
      set_number: 1,
      reps: null,
      weight_kg: null,
      duration_seconds: 1500,
      distance_km: 5.0,
      rpe: null,
      is_pr: true,
    },
  ],
  created_at: '2026-12-15T14:30:00Z',
  updated_at: '2026-12-15T14:30:00Z',
};

function makeJsonResponse(status: number, body: unknown): Response {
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

async function getRequestDetails(
  call: unknown[],
): Promise<{ url: string; method: string; body: unknown }> {
  const first = call[0] as string | Request;
  const second = (call[1] ?? {}) as RequestInit;
  const url = typeof first === 'string' ? first : first.url;
  const method = (
    typeof first !== 'string' && first.method ? first.method : (second.method ?? 'GET')
  ).toUpperCase();
  let parsedBody: unknown = undefined;
  if (typeof second.body === 'string' && second.body.length > 0) {
    parsedBody = JSON.parse(second.body);
  } else if (typeof first !== 'string' && typeof first.clone === 'function') {
    const rawText = await first.clone().text();
    if (rawText.length > 0) {
      parsedBody = JSON.parse(rawText);
    }
  }
  return { url, method, body: parsedBody };
}

function TestProviders({ children }: { children: ReactNode }) {
  return (
    <SafeAreaProvider initialMetrics={INITIAL_SAFE_AREA_METRICS}>
      <ThemeProvider>
        <AuthProvider>{children}</AuthProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

describe('Workouts Logger, Detail, PR Badges, Zero-Drift Edit & Clone Flows', () => {
  const originalFetch = globalThis.fetch;
  let mockFetch: jest.Mock;
  let mockReplace: jest.Mock;
  let mockPush: jest.Mock;
  let mockBack: jest.Mock;
  let mockDismissTo: jest.Mock;
  let mockCanGoBack: jest.Mock;
  let mockSetParams: jest.Mock;
  let hardwareBackListener: (() => boolean) | null = null;

  beforeEach(async () => {
    await clearCachedAppearance();
    writeCachedAppearance({
      themeMode: 'dark',
      darkTheme: 'umbra',
      lightTheme: 'aphelion',
    });
    jest.clearAllMocks();
    jest.spyOn(Appearance, 'getColorScheme').mockReturnValue('dark');

    hardwareBackListener = null;
    jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, cb) => {
      hardwareBackListener = cb as () => boolean;
      return {
        remove: jest.fn(() => {
          hardwareBackListener = null;
        }),
      };
    });

    mockFetch = jest.fn();
    globalThis.fetch = mockFetch as unknown as typeof fetch;

    mockReplace = jest.fn();
    mockPush = jest.fn();
    mockBack = jest.fn();
    mockDismissTo = jest.fn();
    mockCanGoBack = jest.fn(() => true);
    mockSetParams = jest.fn();
    (useRouter as jest.Mock).mockReturnValue({
      push: mockPush,
      replace: mockReplace,
      navigate: jest.fn(),
      back: mockBack,
      dismissTo: mockDismissTo,
      canGoBack: mockCanGoBack,
      setParams: mockSetParams,
    });
    (useSegments as jest.Mock).mockReturnValue(['(app)', 'workouts']);
    (useLocalSearchParams as jest.Mock).mockReturnValue({});

    (supabase.auth.getSession as jest.Mock).mockResolvedValue({
      data: { session: MOCK_SESSION },
      error: null,
    });
    (supabase.auth.onAuthStateChange as jest.Mock).mockImplementation(() => ({
      data: { subscription: { unsubscribe: jest.fn() } },
    }));
    (supabase.auth.signOut as jest.Mock).mockResolvedValue({ error: null });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(() => {
    globalThis.fetch = originalFetch;
  });

  it('creates a hybrid workout with accordion metadata, muscle-sectioned picker, inline custom exercise, [+RPE] toggle, prefill, validation, and anti-double-submit lock', async () => {
    let resolveCreate!: (res: Response) => void;
    const deferredCreate = new Promise<Response>((resolve) => {
      resolveCreate = resolve;
    });

    let createCallCount = 0;
    let createMode: 'fail_once' | 'defer' = 'fail_once';
    const capturedCreateBodies: unknown[] = [];

    mockFetch.mockImplementation(async (input: unknown, init?: RequestInit) => {
      const { url, method, body } = await getRequestDetails([input, init]);
      if (url.endsWith('/v1/me')) {
        return makeJsonResponse(200, makeMe('metric'));
      }
      if (url.endsWith('/v1/exercises') && method === 'GET') {
        return makeJsonResponse(200, [BENCH_EXERCISE, RUN_EXERCISE]);
      }
      if (url.endsWith('/v1/exercises') && method === 'POST') {
        return makeJsonResponse(201, CUSTOM_ZERCHER);
      }
      if (url.endsWith('/v1/workouts') && method === 'POST') {
        createCallCount += 1;
        capturedCreateBodies.push(body);
        if (createMode === 'fail_once') {
          createMode = 'defer';
          return makeJsonResponse(422, {
            error: {
              code: 'validation_error',
              message: 'Server rejected payload check.',
              details: null,
            },
          });
        }
        return deferredCreate;
      }
      return makeJsonResponse(404, { error: { code: 'not_found', message: 'Not found' } });
    });

    await render(
      <TestProviders>
        <NewWorkoutScreen />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('workout-title-input')).toBeTruthy();
    });

    // Metadata accordion starts collapsed so exercise blocks start above the fold
    expect(screen.queryByTestId('workout-metadata-accordion-body')).toBeNull();
    await fireEvent.press(screen.getByTestId('workout-metadata-accordion-toggle'));
    expect(screen.getByTestId('workout-metadata-accordion-body')).toBeTruthy();

    await fireEvent.changeText(screen.getByTestId('workout-duration-input'), '45');
    await fireEvent.changeText(screen.getByTestId('workout-notes-input'), 'Strong pace');

    // The inline add button only appears once there is a block to put it under
    expect(screen.queryByTestId('workout-inline-add-exercise-button')).toBeNull();

    // Open the exercise picker and inspect muscle-group sections + search + inline + Custom
    await fireEvent.press(screen.getByTestId('workout-add-exercise-button'));
    await waitFor(() => {
      expect(screen.getByTestId('exercise-picker-section-chest')).toBeTruthy();
      expect(screen.getByTestId('exercise-picker-section-cardio')).toBeTruthy();
    });

    // Select Barbell Bench Press
    await fireEvent.press(screen.getByTestId('exercise-picker-item-barbell-bench-press'));
    await waitFor(() => {
      expect(screen.getByTestId('workout-block-0')).toBeTruthy();
    });

    // Strength rows read reps then weight, in the header and the tab order
    expect(
      within(screen.getByTestId('workout-block-0'))
        // The column titles are hidden from screen readers: each input has its own name.
        .getAllByText(/^(Reps|kg)$/, { includeHiddenElements: true })
        .map((node) => node.props.children),
    ).toEqual(['Reps', 'kg']);
    expect(
      screen.getAllByTestId(/^block-0-set-0-(reps|weight)$/).map((node) => node.props.testID),
    ).toEqual(['block-0-set-0-reps', 'block-0-set-0-weight']);

    // Last-set removal is disabled when only 1 set remains
    const removeFirstSetBtn = screen.getByTestId('block-0-set-0-remove');
    expect(removeFirstSetBtn.props.accessibilityState).toMatchObject({ disabled: true });

    // Per-block [+RPE] toggle defaults off, then enables RPE input
    expect(screen.queryByTestId('block-0-set-0-rpe')).toBeNull();
    await fireEvent.press(screen.getByTestId('block-0-rpe-toggle'));
    expect(screen.getByTestId('block-0-set-0-rpe')).toBeTruthy();

    // Fill Set 1 with localized comma decimal & reps, then + Add Set prefills previous set
    await fireEvent.changeText(screen.getByTestId('block-0-set-0-weight'), '82,5');
    await fireEvent.changeText(screen.getByTestId('block-0-set-0-reps'), '8');
    await fireEvent.changeText(screen.getByTestId('block-0-set-0-rpe'), '8,5');
    await fireEvent.press(screen.getByTestId('block-0-add-set'));

    expect(screen.getByTestId('block-0-set-1-weight').props.value).toBe('82,5');
    expect(screen.getByTestId('block-0-set-1-reps').props.value).toBe('8');
    expect(screen.getByTestId('block-0-set-1-rpe').props.value).toBe('8,5');

    // Remove the 2nd set so 1 set remains again
    await fireEvent.press(screen.getByTestId('block-0-set-1-remove'));
    expect(screen.queryByTestId('block-0-set-1-weight')).toBeNull();

    // Add a second, custom exercise from the button under the last block
    await fireEvent.press(screen.getByTestId('workout-inline-add-exercise-button'));
    await waitFor(() => {
      expect(screen.getByTestId('exercise-picker-custom-toggle')).toBeTruthy();
    });
    await fireEvent.press(screen.getByTestId('exercise-picker-custom-toggle'));
    await fireEvent.changeText(screen.getByTestId('custom-exercise-name-input'), 'Zercher Squat');
    await fireEvent.press(screen.getByTestId('custom-exercise-submit-button'));

    await waitFor(() => {
      expect(screen.getByTestId('workout-block-1')).toBeTruthy();
    });

    // Add a cardio exercise (Outdoor Run)
    await fireEvent.press(screen.getByTestId('workout-add-exercise-button'));
    await waitFor(() => {
      expect(screen.getByTestId('exercise-picker-item-outdoor-run')).toBeTruthy();
    });
    await fireEvent.press(screen.getByTestId('exercise-picker-item-outdoor-run'));
    await waitFor(() => {
      expect(screen.getByTestId('workout-block-2')).toBeTruthy();
    });

    // Fill Zercher Squat with 0 weight (bodyweight -> null) & 5 reps, and Outdoor Run with invalid duration first
    await fireEvent.changeText(screen.getByTestId('block-1-set-0-weight'), '0');
    await fireEvent.changeText(screen.getByTestId('block-1-set-0-reps'), '5');
    await fireEvent.changeText(screen.getByTestId('block-2-set-0-duration'), 'invalid');

    // Trigger Level-1 local validation (empty title + invalid cardio duration): form state must remain intact!
    await fireEvent.press(screen.getByTestId('workout-save-button'));
    expect(screen.getByTestId('workout-title-input-error')).toBeTruthy();
    expect(screen.getByTestId('block-2-set-0-error')).toBeTruthy();
    expect(screen.getByTestId('block-0-set-0-weight').props.value).toBe('82,5');
    expect(createCallCount).toBe(0);

    // Fix title and cardio duration (65:30 -> 3930s) and distance
    await fireEvent.changeText(screen.getByTestId('workout-title-input'), 'Morning Hybrid');
    await fireEvent.changeText(screen.getByTestId('block-2-set-0-duration'), '65:30');
    await fireEvent.changeText(screen.getByTestId('block-2-set-0-distance'), '5,25');

    // Reorder block 2 up (swaps Outdoor Run and Zercher Squat)
    await fireEvent.press(screen.getByTestId('block-2-move-up'));

    // First submit returns 422 from server -> ErrorBanner shown and form state preserved
    await fireEvent.press(screen.getByTestId('workout-save-button'));
    await waitFor(() => {
      expect(screen.getByTestId('workout-editor-error-banner-message').props.children).toBe(
        'Server rejected payload check.',
      );
    });
    expect(screen.getByTestId('workout-title-input').props.value).toBe('Morning Hybrid');

    // Second submit with rapid double-tap -> anti-double-submit lock sends only ONE POST
    await fireEvent.press(screen.getByTestId('workout-save-button'));
    await fireEvent.press(screen.getByTestId('workout-save-button'));
    expect(createCallCount).toBe(2);
    expect(
      screen.getByTestId('workout-inline-add-exercise-button').props.accessibilityState,
    ).toMatchObject({ disabled: true });

    const submitted = capturedCreateBodies[1] as {
      title: string;
      duration_seconds: number;
      notes: string;
      sets: {
        exercise_id: string;
        entry_order: number;
        set_number: number;
        reps?: number;
        weight_kg?: number | null;
        duration_seconds?: number;
        distance_km?: number | null;
        rpe?: number | null;
      }[];
    };

    expect(submitted.title).toBe('Morning Hybrid');
    expect(submitted.duration_seconds).toBe(2700);
    expect(submitted.notes).toBe('Strong pace');
    expect(submitted.sets).toEqual([
      {
        exercise_id: 'ex-bench',
        entry_order: 0,
        set_number: 1,
        reps: 8,
        weight_kg: 82.5,
        rpe: 8.5,
      },
      {
        exercise_id: 'ex-run',
        entry_order: 1,
        set_number: 1,
        duration_seconds: 3930,
        distance_km: 5.25,
        rpe: null,
      },
      {
        exercise_id: 'ex-custom-zercher',
        entry_order: 2,
        set_number: 1,
        reps: 5,
        weight_kg: null,
        rpe: null,
      },
    ]);

    await act(async () => {
      resolveCreate(makeJsonResponse(201, { ...HYBRID_SESSION_DETAIL, id: 'sess-created-1' }));
    });

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith('/(app)/workouts/sess-created-1?saved=1');
    });
  });

  it('renders detail set stars, records, custom SVG fallback, and performs zero-drift imperial edit round-trip', async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ id: 'sess-101', saved: '1' });
    const capturedPutBodies: unknown[] = [];

    mockFetch.mockImplementation(async (input: unknown, init?: RequestInit) => {
      const { url, method, body } = await getRequestDetails([input, init]);
      if (url.endsWith('/v1/me')) {
        return makeJsonResponse(200, makeMe('imperial'));
      }
      if (url.endsWith('/v1/workouts/sess-101') && method === 'GET') {
        return makeJsonResponse(200, HYBRID_SESSION_DETAIL);
      }
      if (url.endsWith('/v1/workouts/sess-101') && method === 'PUT') {
        capturedPutBodies.push(body);
        const req = body as { title: string };
        return makeJsonResponse(200, { ...HYBRID_SESSION_DETAIL, title: req.title });
      }
      return makeJsonResponse(404, { error: { code: 'not_found', message: 'Not found' } });
    });

    await render(
      <TestProviders>
        <WorkoutDetailScreen />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('workout-detail-title').props.children).toBe('Hybrid Push + Run');
    });

    // Post-save record message, set stars, and records
    expect(screen.getByTestId('workout-detail-pr-banner')).toBeTruthy();
    expect(
      screen.getByTestId('workout-detail-pr-banner-tag', { includeHiddenElements: true }),
    ).toHaveTextContent('★ 2');
    expect(screen.getByTestId('workout-detail-set-stars')).toBeTruthy();
    expect(screen.getByTestId('workout-detail-pr-badge-0-0')).toHaveTextContent('★ 135 lb');
    expect(screen.getByTestId('workout-detail-pr-badge-2-0')).toHaveTextContent('★ 3.11 mi');

    // Custom exercise renders the SVG fallback instead of Image
    expect(screen.getByTestId('workout-detail-thumb-0-image')).toBeTruthy();
    expect(screen.getByTestId('custom-artwork-svg-freeweight')).toBeTruthy();

    // Enter Edit mode from sticky bottom action bar
    await fireEvent.press(screen.getByTestId('workout-detail-edit-button'));
    await waitFor(() => {
      expect(screen.getByTestId('workout-editor')).toBeTruthy();
    });

    // Block 0 had rpe != null so [+RPE] was auto-enabled; Block 2 had no RPE so hidden
    expect(screen.getByTestId('block-0-set-0-rpe').props.value).toBe('8.5');
    expect(screen.queryByTestId('block-2-set-0-rpe')).toBeNull();

    // Imperial inputs show converted display strings ("135", "3.11")
    expect(screen.getByTestId('block-0-set-0-weight').props.value).toBe('135');
    expect(screen.getByTestId('block-2-set-0-distance').props.value).toBe('3.11');

    // Edit ONLY title and set 2 weight ("225" lb); leave set 1 (61.23 kg) and run (5.0 km) untouched
    await fireEvent.changeText(screen.getByTestId('workout-title-input'), 'Hybrid Push + Run v2');
    await fireEvent.changeText(screen.getByTestId('block-0-set-1-weight'), '225');
    await fireEvent.press(screen.getByTestId('workout-save-button'));

    await waitFor(() => {
      expect(screen.getByTestId('workout-detail-title').props.children).toBe(
        'Hybrid Push + Run v2',
      );
    });

    expect(capturedPutBodies).toHaveLength(1);
    const putPayload = capturedPutBodies[0] as {
      title: string;
      performed_at?: string;
      sets: { weight_kg?: number | null; distance_km?: number | null }[];
    };

    // Omitted performed_at preserves existing server timestamp; untouched cells send exact original canonical values
    expect(putPayload.performed_at).toBeUndefined();
    expect(putPayload.sets[0].weight_kg).toBe(61.23);
    expect(putPayload.sets[1].weight_kg).toBe(102.06);
    expect(putPayload.sets[3].distance_km).toBe(5.0);
  });

  it('duplicates a session and enforces ?mode=edit cloned-session banner, gesture lock, Back-navigation guard, and Discard / Delete flows', async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ id: 'sess-101' });
    const screenSpy = jest.spyOn(Stack, 'Screen');

    let deleteCount = 0;
    mockFetch.mockImplementation(async (input: unknown, init?: RequestInit) => {
      const { url, method } = await getRequestDetails([input, init]);
      if (url.endsWith('/v1/me')) {
        return makeJsonResponse(200, makeMe('metric'));
      }
      if (url.endsWith('/v1/workouts/sess-101') && method === 'GET') {
        return makeJsonResponse(200, HYBRID_SESSION_DETAIL);
      }
      if (url.endsWith('/v1/workouts/sess-101/duplicate') && method === 'POST') {
        return makeJsonResponse(201, { ...HYBRID_SESSION_DETAIL, id: 'sess-clone-202' });
      }
      if (url.endsWith('/v1/workouts/sess-clone-202') && method === 'GET') {
        return makeJsonResponse(200, { ...HYBRID_SESSION_DETAIL, id: 'sess-clone-202' });
      }
      if (url.endsWith('/v1/workouts/sess-clone-202') && method === 'DELETE') {
        deleteCount += 1;
        return makeJsonResponse(204, undefined);
      }
      if (url.endsWith('/v1/workouts/sess-101') && method === 'DELETE') {
        deleteCount += 1;
        return makeJsonResponse(204, undefined);
      }
      return makeJsonResponse(404, { error: { code: 'not_found', message: 'Not found' } });
    });

    // Render 1: test Delete confirmation flow on original session
    const deleteRender = await render(
      <TestProviders>
        <WorkoutDetailScreen />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('workout-detail-delete-button')).toBeTruthy();
    });
    expect(screenSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({ options: { gestureEnabled: true } }),
      undefined,
    );

    await fireEvent.press(screen.getByTestId('workout-detail-delete-button'));
    await fireEvent.press(screen.getByTestId('workout-delete-confirm-modal-cancel'));
    expect(screen.queryByTestId('workout-delete-confirm-modal')).toBeNull();
    expect(deleteCount).toBe(0);
    await fireEvent.press(screen.getByTestId('workout-detail-delete-button'));
    expect(screen.getByTestId('workout-delete-confirm-modal')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('workout-delete-confirm-modal-confirm'));
    await waitFor(() => {
      expect(deleteCount).toBe(1);
      expect(mockDismissTo).toHaveBeenCalledWith('/(app)/workouts?view=history');
    });
    await deleteRender.unmount();

    // Render 2: test Duplicate navigation (navigatingRef locks after success)
    mockReplace.mockClear();
    mockDismissTo.mockClear();
    const dupRender = await render(
      <TestProviders>
        <WorkoutDetailScreen />
      </TestProviders>,
    );
    await waitFor(() => {
      expect(screen.getByTestId('workout-detail-duplicate-button')).toBeTruthy();
    });
    await fireEvent.press(screen.getByTestId('workout-detail-duplicate-button'));
    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith('/(app)/workouts/sess-clone-202?mode=edit');
    });
    await dupRender.unmount();

    // Render 3: render cloned session in ?mode=edit and test Back guard Keep + Discard clone
    mockReplace.mockClear();
    mockDismissTo.mockClear();
    (useLocalSearchParams as jest.Mock).mockReturnValue({
      id: 'sess-clone-202',
      mode: 'edit',
    });

    const cloneRender = await render(
      <TestProviders>
        <WorkoutDetailScreen />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('workout-cloned-banner')).toBeTruthy();
    });
    expect(screenSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({ options: { gestureEnabled: false } }),
      undefined,
    );

    // Hardware back triggers Back-navigation guard modal
    expect(hardwareBackListener).toBeTruthy();
    await act(async () => {
      const handled = hardwareBackListener?.();
      expect(handled).toBe(true);
    });
    await waitFor(() => {
      expect(screen.getByTestId('workout-clone-back-guard-modal')).toBeTruthy();
    });

    // "Continue editing" keeps user in edit mode
    await fireEvent.press(screen.getByTestId('clone-guard-continue'));
    expect(screen.queryByTestId('workout-clone-back-guard-modal')).toBeNull();
    expect(screen.getByTestId('workout-cloned-banner')).toBeTruthy();

    // Closing the sheet also means continue editing
    await fireEvent.press(screen.getByTestId('workout-detail-back-button'));
    await fireEvent.press(screen.getByTestId('workout-clone-back-guard-modal-backdrop'));
    expect(screen.queryByTestId('workout-clone-back-guard-modal')).toBeNull();
    expect(screen.getByTestId('workout-cloned-banner')).toBeTruthy();
    expect(mockDismissTo).not.toHaveBeenCalled();
    expect(deleteCount).toBe(1);

    // Top-bar Back -> "Keep as-is" navigates without calling DELETE
    await fireEvent.press(screen.getByTestId('workout-detail-back-button'));
    expect(screen.getByTestId('workout-clone-back-guard-modal')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('clone-guard-keep'));
    expect(mockDismissTo).toHaveBeenCalledWith('/(app)/workouts?view=history');
    expect(deleteCount).toBe(1);

    // Top-bar Back -> "Discard clone" inside Back guard deletes clone and navigates away
    mockReplace.mockClear();
    mockDismissTo.mockClear();
    await fireEvent.press(screen.getByTestId('workout-detail-back-button'));
    expect(screen.getByTestId('workout-clone-back-guard-modal')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('clone-guard-discard'));
    await waitFor(() => {
      expect(deleteCount).toBe(2);
      expect(mockDismissTo).toHaveBeenCalledWith('/(app)/workouts?view=history');
    });
    await cloneRender.unmount();

    // Render 4: explicit banner Discard button deletes clone and returns to History
    mockReplace.mockClear();
    mockDismissTo.mockClear();
    await render(
      <TestProviders>
        <WorkoutDetailScreen />
      </TestProviders>,
    );
    await waitFor(() => {
      expect(screen.getByTestId('workout-cloned-discard-button')).toBeTruthy();
    });
    await fireEvent.press(screen.getByTestId('workout-cloned-discard-button'));
    await waitFor(() => {
      expect(deleteCount).toBe(3);
      expect(mockDismissTo).toHaveBeenCalledWith('/(app)/workouts?view=history');
    });
  });

  it('keeps canonical values on sets cloned by + Add Set in imperial edit mode', async () => {
    const onSubmit = jest.fn<Promise<void>, [WorkoutSessionWriteRequest]>(async () => {});
    const base = HYBRID_SESSION_DETAIL.sets;

    await render(
      <TestProviders>
        <WorkoutEditorView
          title="Edit Workout"
          onBack={jest.fn()}
          unitSystem="imperial"
          initialSession={{
            ...HYBRID_SESSION_DETAIL,
            sets: [
              { ...base[0], weight_kg: 80 },
              { ...base[3], entry_order: 1, distance_km: 5 },
            ],
          }}
          onSubmit={onSubmit}
        />
      </TestProviders>,
    );

    await fireEvent.press(screen.getByTestId('block-0-add-set'));
    await fireEvent.press(screen.getByTestId('block-1-add-set'));
    await fireEvent.press(screen.getByTestId('workout-save-button'));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledTimes(1);
    });
    const { sets } = onSubmit.mock.calls[0][0] as {
      sets: { weight_kg?: number | null; distance_km?: number | null }[];
    };
    expect([sets[0].weight_kg, sets[1].weight_kg]).toEqual([80, 80]);
    expect([sets[2].distance_km, sets[3].distance_km]).toEqual([5, 5]);
  });

  it('drops ?mode=edit after saving a cloned session without remounting the screen', async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ id: 'sess-101', mode: 'edit' });
    let getCount = 0;
    mockFetch.mockImplementation(async (input: unknown, init?: RequestInit) => {
      const { url, method } = await getRequestDetails([input, init]);
      if (url.endsWith('/v1/me')) {
        return makeJsonResponse(200, makeMe('metric'));
      }
      if (url.endsWith('/v1/workouts/sess-101') && method === 'GET') {
        getCount += 1;
        return makeJsonResponse(200, HYBRID_SESSION_DETAIL);
      }
      if (url.endsWith('/v1/workouts/sess-101') && method === 'PUT') {
        return makeJsonResponse(200, HYBRID_SESSION_DETAIL);
      }
      return makeJsonResponse(404, { error: { code: 'not_found', message: 'Not found' } });
    });

    const view = await render(
      <TestProviders>
        <WorkoutDetailScreen />
      </TestProviders>,
    );
    await waitFor(() => {
      expect(screen.getByTestId('workout-cloned-banner')).toBeTruthy();
    });
    await fireEvent.press(screen.getByTestId('workout-save-button'));
    await waitFor(() => {
      expect(mockSetParams).toHaveBeenCalledWith({ editing: undefined, mode: undefined });
    });

    // The router then re-renders the same screen without the param
    (useLocalSearchParams as jest.Mock).mockReturnValue({ id: 'sess-101' });
    await view.rerender(
      <TestProviders>
        <WorkoutDetailScreen />
      </TestProviders>,
    );

    expect(screen.getByTestId('workout-detail-pr-banner')).toBeTruthy();
    expect(screen.queryByTestId('workout-cloned-banner')).toBeNull();
    expect(getCount).toBe(1);
  });

  it('falls back to Home when Back has no history on the new workout screen', async () => {
    mockCanGoBack.mockReturnValue(false);
    mockFetch.mockImplementation(async () => makeJsonResponse(200, makeMe('metric')));

    await render(
      <TestProviders>
        <NewWorkoutScreen />
      </TestProviders>,
    );
    await fireEvent.press(screen.getByTestId('new-workout-back-button'));

    expect(mockBack).not.toHaveBeenCalled();
    expect(mockReplace).toHaveBeenCalledWith('/(app)/home');
  });

  it('asks before leaving a new workout with unsaved input', async () => {
    mockFetch.mockImplementation(async () => makeJsonResponse(200, makeMe('metric')));

    await render(
      <TestProviders>
        <NewWorkoutScreen />
      </TestProviders>,
    );

    // Clean form: hardware back is left to the navigator
    expect(hardwareBackListener?.()).toBe(false);

    await fireEvent.changeText(screen.getByTestId('workout-title-input'), 'Leg Day');
    await fireEvent.press(screen.getByTestId('new-workout-back-button'));
    expect(screen.getByTestId('workout-discard-changes')).toBeTruthy();
    expect(mockBack).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId('workout-discard-changes-cancel'));
    expect(screen.queryByTestId('workout-discard-changes')).toBeNull();
    expect(screen.getByTestId('workout-title-input').props.value).toBe('Leg Day');

    await act(async () => {
      expect(hardwareBackListener?.()).toBe(true);
    });
    await fireEvent.press(screen.getByTestId('workout-discard-changes-confirm'));
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it('keeps the skeleton, with no error, when the session load answers 401', async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ id: 'sess-101' });
    let loads = 0;
    mockFetch.mockImplementation(async (input: unknown, init?: RequestInit) => {
      const { url } = await getRequestDetails([input, init]);
      if (url.endsWith('/v1/me')) {
        return makeJsonResponse(200, makeMe('metric'));
      }
      loads += 1;
      return makeJsonResponse(401, {
        error: { code: 'unauthorized', message: 'Sign in again.', details: null },
      });
    });

    await render(
      <TestProviders>
        <WorkoutDetailScreen />
      </TestProviders>,
    );
    await waitFor(() => expect(loads).toBe(1));
    await act(async () => {});

    expect(screen.getByTestId('workout-detail-loading')).toBeTruthy();
    expect(screen.queryByTestId('workout-detail-load-error')).toBeNull();
  });

  it('drops the editing marker left in the URL by a reload', async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ id: 'sess-101', editing: '1' });
    mockFetch.mockImplementation(async (input: unknown, init?: RequestInit) => {
      const { url } = await getRequestDetails([input, init]);
      return url.endsWith('/v1/me')
        ? makeJsonResponse(200, makeMe('metric'))
        : makeJsonResponse(200, HYBRID_SESSION_DETAIL);
    });

    await render(
      <TestProviders>
        <WorkoutDetailScreen />
      </TestProviders>,
    );
    await waitFor(() => {
      expect(screen.getByTestId('workout-detail-edit-button')).toBeTruthy();
    });
    expect(mockSetParams).toHaveBeenCalledWith({ editing: undefined });
    expect(mockSetParams).toHaveBeenCalledTimes(1);

    // The marker of an edit started afterwards stays.
    await fireEvent.press(screen.getByTestId('workout-detail-edit-button'));
    expect(mockSetParams).toHaveBeenLastCalledWith({ editing: '1' });
  });

  it('drops the editing marker when the reloaded session cannot be loaded', async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ id: 'sess-101', editing: '1' });
    mockFetch.mockImplementation(async (input: unknown, init?: RequestInit) => {
      const { url } = await getRequestDetails([input, init]);
      return url.endsWith('/v1/me')
        ? makeJsonResponse(200, makeMe('metric'))
        : makeJsonResponse(404, {
            error: { code: 'not_found', message: 'Workout not found.', details: null },
          });
    });

    await render(
      <TestProviders>
        <WorkoutDetailScreen />
      </TestProviders>,
    );
    await waitFor(() => {
      expect(mockSetParams).toHaveBeenCalledWith({ editing: undefined });
    });
  });

  it('asks before cancelling an edit only when something changed', async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ id: 'sess-101' });
    mockFetch.mockImplementation(async (input: unknown, init?: RequestInit) => {
      const { url } = await getRequestDetails([input, init]);
      return url.endsWith('/v1/me')
        ? makeJsonResponse(200, makeMe('metric'))
        : makeJsonResponse(200, HYBRID_SESSION_DETAIL);
    });

    await render(
      <TestProviders>
        <WorkoutDetailScreen />
      </TestProviders>,
    );
    await waitFor(() => {
      expect(screen.getByTestId('workout-detail-edit-button')).toBeTruthy();
    });

    await fireEvent.press(screen.getByTestId('workout-detail-edit-button'));
    // Not `mode: 'edit'`: a reload would treat the saved session as a discardable clone.
    expect(mockSetParams).toHaveBeenLastCalledWith({ editing: '1' });
    await fireEvent.press(screen.getByTestId('workout-detail-back-button'));
    expect(mockSetParams).toHaveBeenLastCalledWith({ editing: undefined, mode: undefined });
    expect(screen.queryByTestId('workout-discard-changes')).toBeNull();
    expect(screen.queryByTestId('workout-editor')).toBeNull();

    await fireEvent.press(screen.getByTestId('workout-detail-edit-button'));
    await fireEvent.changeText(screen.getByTestId('workout-title-input'), 'Renamed');
    await act(async () => {
      expect(hardwareBackListener?.()).toBe(true);
    });
    expect(screen.getByTestId('workout-discard-changes')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('workout-discard-changes-confirm'));
    expect(screen.queryByTestId('workout-editor')).toBeNull();
    expect(screen.getByTestId('workout-detail-title').props.children).toBe('Hybrid Push + Run');
  });

  it('ignores hardware back while a new workout or an edit is being saved', async () => {
    const pending = new Promise<Response>(() => {});
    mockFetch.mockImplementation(async (input: unknown, init?: RequestInit) => {
      const { url, method } = await getRequestDetails([input, init]);
      if (url.endsWith('/v1/me')) {
        return makeJsonResponse(200, makeMe('metric'));
      }
      if (url.endsWith('/v1/exercises')) {
        return makeJsonResponse(200, [BENCH_EXERCISE]);
      }
      return method === 'GET' ? makeJsonResponse(200, HYBRID_SESSION_DETAIL) : pending;
    });

    const creating = await render(
      <TestProviders>
        <NewWorkoutScreen />
      </TestProviders>,
    );
    await fireEvent.changeText(screen.getByTestId('workout-title-input'), 'Leg Day');
    await fireEvent.press(screen.getByTestId('workout-add-exercise-button'));
    await waitFor(() => {
      expect(screen.getByTestId('exercise-picker-item-barbell-bench-press')).toBeTruthy();
    });
    await fireEvent.press(screen.getByTestId('exercise-picker-item-barbell-bench-press'));
    await fireEvent.changeText(screen.getByTestId('block-0-set-0-reps'), '5');
    await fireEvent.press(screen.getByTestId('workout-save-button'));
    await act(async () => {
      expect(hardwareBackListener?.()).toBe(true);
    });
    expect(screen.queryByTestId('workout-discard-changes')).toBeNull();
    await creating.unmount();

    (useLocalSearchParams as jest.Mock).mockReturnValue({ id: 'sess-101' });
    await render(
      <TestProviders>
        <WorkoutDetailScreen />
      </TestProviders>,
    );
    await waitFor(() => {
      expect(screen.getByTestId('workout-detail-edit-button')).toBeTruthy();
    });
    await fireEvent.press(screen.getByTestId('workout-detail-edit-button'));
    await fireEvent.changeText(screen.getByTestId('workout-title-input'), 'Renamed');
    await fireEvent.press(screen.getByTestId('workout-save-button'));
    await act(async () => {
      expect(hardwareBackListener?.()).toBe(true);
    });
    expect(screen.queryByTestId('workout-discard-changes')).toBeNull();
  });

  it('handles detail load error retry and bypasses clone Back guard when session is null', async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({
      id: 'sess-missing',
      mode: 'edit',
    });

    let getAttempts = 0;
    mockFetch.mockImplementation(async (input: unknown, init?: RequestInit) => {
      const { url, method } = await getRequestDetails([input, init]);
      if (url.endsWith('/v1/me')) {
        return makeJsonResponse(200, makeMe('metric'));
      }
      if (url.endsWith('/v1/workouts/sess-missing') && method === 'GET') {
        getAttempts += 1;
        if (getAttempts === 1) {
          return makeJsonResponse(503, {
            error: { code: 'service_unavailable', message: 'Temporary database outage.' },
          });
        }
        return makeJsonResponse(200, { ...HYBRID_SESSION_DETAIL, id: 'sess-missing' });
      }
      return makeJsonResponse(404, { error: { code: 'not_found', message: 'Not found' } });
    });

    await render(
      <TestProviders>
        <WorkoutDetailScreen />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('workout-detail-load-error')).toHaveTextContent(
        /Temporary database outage\./,
      );
    });

    // While session is null in ?mode=edit, hardware back is NOT intercepted and Back CTA navigates directly
    await act(async () => {
      const handled = hardwareBackListener?.();
      expect(handled).toBe(false);
    });
    await fireEvent.press(screen.getByTestId('workout-detail-back-button'));
    expect(screen.queryByTestId('workout-clone-back-guard-modal')).toBeNull();
    expect(mockDismissTo).toHaveBeenCalledWith('/(app)/workouts?view=history');

    // Retrying recovers cleanly into cloned edit view
    await fireEvent.press(screen.getByTestId('workout-detail-load-error-retry'));
    await waitFor(() => {
      expect(screen.getByTestId('workout-cloned-banner')).toBeTruthy();
    });
  });

  it('validates WorkoutEditorView date/time, future bound, RPE step/range, local banner priority, and displays block exercise names', async () => {
    const onSubmit = jest.fn<Promise<void>, [WorkoutSessionWriteRequest]>(async () => {});
    const onDismissBannerError = jest.fn();

    await render(
      <TestProviders>
        <WorkoutEditorView
          title="Edit Workout"
          onBack={jest.fn()}
          unitSystem="metric"
          initialSession={HYBRID_SESSION_DETAIL}
          bannerError="Stale server error"
          onDismissBannerError={onDismissBannerError}
          onSubmit={onSubmit}
        />
      </TestProviders>,
    );

    // Block body clearly renders exercise name alongside modality/set count
    expect(screen.getByTestId('block-0-exercise-name').props.children).toBe(
      'Barbell Bench Press',
    );

    // Expand metadata accordion and test invalid calendar date + future > +5 min
    await fireEvent.press(screen.getByTestId('workout-metadata-accordion-toggle'));
    await fireEvent.changeText(screen.getByTestId('workout-date-input'), '2026-02-30');
    await fireEvent.changeText(screen.getByTestId('workout-time-input'), '10:00');
    await fireEvent.press(screen.getByTestId('workout-save-button'));

    expect(screen.getByTestId('workout-datetime-error').props.children).toBe(
      'Use YYYY-MM-DD and 24-hour HH:MM format.',
    );
    // Local validation banner overrides stale server banner and dismisses it
    expect(onDismissBannerError).toHaveBeenCalled();
    expect(screen.getByTestId('workout-editor-error-banner-message').props.children).toBe(
      'Fix the highlighted fields before saving.',
    );
    expect(onSubmit).not.toHaveBeenCalled();

    // Future timestamp > +5 min is rejected
    await fireEvent.changeText(screen.getByTestId('workout-date-input'), '2099-01-01');
    await fireEvent.press(screen.getByTestId('workout-save-button'));
    expect(screen.getByTestId('workout-datetime-error').props.children).toBe(
      'Workout date/time cannot be more than 5 minutes in the future.',
    );

    // Fix date/time to valid past timestamp, test invalid RPE step (8.3) and out-of-range (10.5)
    await fireEvent.changeText(screen.getByTestId('workout-date-input'), '2026-12-10');
    await fireEvent.changeText(screen.getByTestId('workout-time-input'), '09:15');
    await fireEvent.changeText(screen.getByTestId('block-0-set-0-rpe'), '8.3');
    await fireEvent.press(screen.getByTestId('workout-save-button'));
    expect(screen.getByTestId('block-0-set-0-error').props.children).toBe(
      'RPE must be between 1.0 and 10.0 in 0.5 steps.',
    );

    await fireEvent.changeText(screen.getByTestId('block-0-set-0-rpe'), '10.5');
    await fireEvent.press(screen.getByTestId('workout-save-button'));
    expect(screen.getByTestId('block-0-set-0-error').props.children).toBe(
      'RPE must be between 1.0 and 10.0 in 0.5 steps.',
    );

    // Fix RPE and verify edited performed_at is submitted as ISO string
    await fireEvent.changeText(screen.getByTestId('block-0-set-0-rpe'), '8.5');
    await fireEvent.press(screen.getByTestId('workout-save-button'));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledTimes(1);
    });
    const submittedPayload = onSubmit.mock.calls[0][0] as { performed_at?: string };
    const expectedIso = new Date(2026, 11, 10, 9, 15, 0, 0).toISOString();
    expect(submittedPayload.performed_at).toBe(expectedIso);
  });

  it('renders ConstellationChart for empty series, flat/equal values, and duration-only cardio', async () => {
    const emptyRender = await render(
      <TestProviders>
        <ConstellationChart series={[]} testID="chart-empty" />
      </TestProviders>,
    );
    expect(screen.queryByTestId('chart-empty')).toBeNull();
    await emptyRender.unmount();

    const flatAndDurationOnlySeries: ConstellationExerciseSeries[] = [
      {
        exercise_id: 'ex-flat',
        exercise_name: 'Barbell Squat',
        modality: 'strength',
        entry_order: 0,
        sets: [
          {
            set_number: 1,
            reps: 5,
            weight_kg: 100,
            duration_seconds: null,
            distance_km: null,
            is_pr: false,
          },
          {
            set_number: 2,
            reps: 5,
            weight_kg: 100,
            duration_seconds: null,
            distance_km: null,
            is_pr: false,
          },
        ],
      },
      {
        exercise_id: 'ex-plank-cardio',
        exercise_name: 'Jump Rope',
        modality: 'cardio',
        entry_order: 1,
        sets: [
          {
            set_number: 1,
            reps: null,
            weight_kg: null,
            duration_seconds: 180,
            distance_km: null,
            is_pr: true,
          },
        ],
      },
    ];

    const chartRender = await render(
      <TestProviders>
        <ConstellationChart series={flatAndDurationOnlySeries} testID="chart-flat" />
      </TestProviders>,
    );

    const flatNode = screen.getByTestId('chart-flat-node-0-0');
    const cardioPrNode = screen.getByTestId('chart-flat-node-1-0');
    expect(Number.isFinite(Number(flatNode.props.cy))).toBe(true);
    expect(Number.isFinite(Number(cardioPrNode.props.cy))).toBe(true);
    expect(screen.getByTestId('chart-flat-pr-ring-1-1')).toBeTruthy();
    await chartRender.unmount();

    const singleSetSeries: ConstellationExerciseSeries[] = [flatAndDurationOnlySeries[1]];
    await render(
      <TestProviders>
        <ConstellationChart series={singleSetSeries} testID="chart-single" />
      </TestProviders>,
    );
    expect(StyleSheet.flatten(screen.getByTestId('chart-single-axis-row').props.style)).toMatchObject(
      {
        justifyContent: 'center',
      },
    );
  });
});
