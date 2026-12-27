import type {
  ExerciseHistoryEntry,
  ExerciseHistoryResponse,
  ExerciseInsightsResponse,
  MeResponse,
} from '@elumia/api-client';
import type { Session } from '@supabase/supabase-js';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import ExerciseInsightsScreen from '@/app/(app)/workouts/insights/[exerciseId]';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { supabase } from '@/lib/supabase';

const METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

function makeMe(unitSystem: 'metric' | 'imperial'): MeResponse {
  return {
    user_id: '11111111-1111-1111-1111-111111111111',
    onboarding_state: 'completed',
    profile: {
      display_name: 'Ada Lovelace',
      locale: 'en-US',
      timezone: 'UTC',
      unit_system: unitSystem,
      avatar_url: '',
      theme_mode: 'dark',
      dark_theme: 'umbra',
      light_theme: 'aphelion',
      created_at: '2026-12-12T00:00:00Z',
      updated_at: '2026-12-12T00:00:00Z',
    },
  };
}

const STRENGTH_INSIGHTS: ExerciseInsightsResponse = {
  exercise: {
    id: 'ex-bench',
    slug: 'barbell-bench-press',
    name: 'Barbell Bench Press',
    modality: 'strength',
    muscle_group: 'chest',
    equipment: 'barbell',
    is_custom: false,
  },
  session_count: 3,
  first_performed_at: '2026-12-01T12:00:00Z',
  last_performed_at: '2026-12-15T12:00:00Z',
  strength: {
    heaviest_weight_kg: 100,
    max_reps: 10,
    best_e1rm_kg: 116.67,
  },
  cardio: null,
  record_events: [
    {
      session_id: 'sess-1',
      session_title: 'Push A',
      performed_at: '2026-12-01T12:00:00Z',
      record_set: {
        set_id: 'set-1',
        entry_order: 0,
        set_number: 1,
        reps: 8,
        weight_kg: 80,
        duration_seconds: null,
        distance_km: null,
        rpe: null,
        is_best: true,
      },
    },
    {
      session_id: 'sess-3',
      session_title: 'Push Heavy',
      performed_at: '2026-12-15T12:00:00Z',
      record_set: {
        set_id: 'set-2',
        entry_order: 0,
        set_number: 2,
        reps: 5,
        weight_kg: 100,
        duration_seconds: null,
        distance_km: null,
        rpe: 9,
        is_best: true,
      },
    },
  ],
};

const BODYWEIGHT_INSIGHTS: ExerciseInsightsResponse = {
  exercise: {
    id: 'ex-pullup',
    slug: 'pull-up',
    name: 'Pull-Up',
    modality: 'strength',
    muscle_group: 'back',
    equipment: 'bodyweight',
    is_custom: false,
  },
  session_count: 2,
  first_performed_at: '2026-12-02T12:00:00Z',
  last_performed_at: '2026-12-10T12:00:00Z',
  strength: {
    heaviest_weight_kg: null,
    max_reps: 12,
    best_e1rm_kg: null,
  },
  cardio: null,
  record_events: [
    {
      session_id: 'sess-bw',
      session_title: 'Upper Pull',
      performed_at: '2026-12-10T12:00:00Z',
      record_set: {
        set_id: 'set-bw',
        entry_order: 0,
        set_number: 1,
        reps: 12,
        weight_kg: null,
        duration_seconds: null,
        distance_km: null,
        rpe: null,
        is_best: true,
      },
    },
  ],
};

const CARDIO_INSIGHTS: ExerciseInsightsResponse = {
  exercise: {
    id: 'ex-run',
    slug: 'outdoor-run',
    name: 'Outdoor Run',
    modality: 'cardio',
    muscle_group: 'cardio',
    equipment: 'none',
    is_custom: false,
  },
  session_count: 2,
  first_performed_at: '2026-12-03T12:00:00Z',
  last_performed_at: '2026-12-14T12:00:00Z',
  strength: null,
  cardio: {
    longest_distance_km: 5,
    longest_duration_seconds: 1500,
    best_pace_seconds_per_km: 300,
  },
  record_events: [
    {
      session_id: 'sess-run-1',
      session_title: 'Morning Run',
      performed_at: '2026-12-03T12:00:00Z',
      record_set: {
        set_id: 'set-r1',
        entry_order: 0,
        set_number: 1,
        reps: null,
        weight_kg: null,
        duration_seconds: 1500,
        distance_km: 5,
        rpe: null,
        is_best: true,
      },
    },
    {
      session_id: 'sess-run-2',
      session_title: 'Treadmill Time',
      performed_at: '2026-12-14T12:00:00Z',
      record_set: {
        set_id: 'set-r2',
        entry_order: 0,
        set_number: 1,
        reps: null,
        weight_kg: null,
        duration_seconds: 1500,
        distance_km: null,
        rpe: null,
        is_best: true,
      },
    },
  ],
};

const EMPTY_INSIGHTS: ExerciseInsightsResponse = {
  exercise: {
    id: 'ex-unused',
    slug: 'front-squat',
    name: 'Front Squat',
    modality: 'strength',
    muscle_group: 'legs',
    equipment: 'barbell',
    is_custom: false,
  },
  session_count: 0,
  first_performed_at: null,
  last_performed_at: null,
  strength: {
    heaviest_weight_kg: null,
    max_reps: null,
    best_e1rm_kg: null,
  },
  cardio: null,
  record_events: [],
};

function makeStrengthEntry(
  sessionId: string,
  title: string,
  performedAt: string,
  isRecordEvent: boolean,
  sets?: ExerciseHistoryEntry['sets'],
): ExerciseHistoryEntry {
  return {
    session_id: sessionId,
    session_title: title,
    performed_at: performedAt,
    is_record_event: isRecordEvent,
    sets: sets ?? [
      {
        set_id: `${sessionId}-s1`,
        entry_order: 0,
        set_number: 1,
        reps: 8,
        weight_kg: 80,
        duration_seconds: null,
        distance_km: null,
        rpe: null,
        is_best: false,
      },
      {
        set_id: `${sessionId}-s2`,
        entry_order: 0,
        set_number: 2,
        reps: 5,
        weight_kg: 100,
        duration_seconds: null,
        distance_km: null,
        rpe: 9,
        is_best: true,
      },
    ],
  };
}

const STRENGTH_HISTORY: ExerciseHistoryResponse = {
  items: [
    makeStrengthEntry('sess-3', 'Push Heavy', '2026-12-15T12:00:00Z', true, [
      {
        set_id: 's3-1',
        entry_order: 0,
        set_number: 1,
        reps: 8,
        weight_kg: 80,
        duration_seconds: null,
        distance_km: null,
        rpe: null,
        is_best: false,
      },
      {
        set_id: 's3-2',
        entry_order: 0,
        set_number: 2,
        reps: 5,
        weight_kg: 100,
        duration_seconds: null,
        distance_km: null,
        rpe: 9,
        is_best: true,
      },
      {
        set_id: 's3-3',
        entry_order: 0,
        set_number: 3,
        reps: 6,
        weight_kg: 90,
        duration_seconds: null,
        distance_km: null,
        rpe: 8,
        is_best: false,
      },
    ]),
    makeStrengthEntry('sess-2', 'Push Volume', '2026-12-08T12:00:00Z', false, [
      {
        set_id: 's2-1',
        entry_order: 0,
        set_number: 1,
        reps: 6,
        weight_kg: 95,
        duration_seconds: null,
        distance_km: null,
        rpe: null,
        is_best: true,
      },
      {
        set_id: 's2-2',
        entry_order: 0,
        set_number: 2,
        reps: 8,
        weight_kg: 85,
        duration_seconds: null,
        distance_km: null,
        rpe: null,
        is_best: false,
      },
    ]),
  ],
  total: 2,
  limit: 20,
  offset: 0,
  has_more: false,
};

const BODYWEIGHT_HISTORY: ExerciseHistoryResponse = {
  items: [
    {
      session_id: 'sess-bw',
      session_title: 'Upper Pull',
      performed_at: '2026-12-10T12:00:00Z',
      is_record_event: true,
      sets: [
        {
          set_id: 'set-bw',
          entry_order: 0,
          set_number: 1,
          reps: 12,
          weight_kg: null,
          duration_seconds: null,
          distance_km: null,
          rpe: null,
          is_best: true,
        },
      ],
    },
  ],
  total: 1,
  limit: 20,
  offset: 0,
  has_more: false,
};

const CARDIO_HISTORY: ExerciseHistoryResponse = {
  items: [
    {
      session_id: 'sess-run-2',
      session_title: 'Treadmill Time',
      performed_at: '2026-12-14T12:00:00Z',
      is_record_event: true,
      sets: [
        {
          set_id: 'set-r2',
          entry_order: 0,
          set_number: 1,
          reps: null,
          weight_kg: null,
          duration_seconds: 1500,
          distance_km: null,
          rpe: null,
          is_best: true,
        },
      ],
    },
    {
      session_id: 'sess-run-1',
      session_title: 'Morning Run',
      performed_at: '2026-12-03T12:00:00Z',
      is_record_event: false,
      sets: [
        {
          set_id: 'set-r1',
          entry_order: 0,
          set_number: 1,
          reps: null,
          weight_kg: null,
          duration_seconds: 1500,
          distance_km: 5,
          rpe: null,
          is_best: true,
        },
        {
          set_id: 'set-r1b',
          entry_order: 0,
          set_number: 2,
          reps: null,
          weight_kg: null,
          duration_seconds: 600,
          distance_km: 1.5,
          rpe: null,
          is_best: false,
        },
      ],
    },
  ],
  total: 2,
  limit: 20,
  offset: 0,
  has_more: false,
};

function json(status: number, body?: unknown): Response {
  const payload = body === undefined ? '' : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: (name: string) => (name.toLowerCase() === 'content-type' ? 'application/json' : null),
    },
    text: async () => payload,
    json: async () => body,
  } as unknown as Response;
}

function Providers({ children }: { children: ReactNode }) {
  return (
    <GestureHandlerRootView>
      <SafeAreaProvider initialMetrics={METRICS}>
        <ThemeProvider>
          <AuthProvider>{children}</AuthProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

/** Runs every focus effect once, as a real refocus does: the page's and the trend's. */
async function refocus() {
  const effects = new Set(
    (useFocusEffect as jest.Mock).mock.calls.map(([effect]) => effect as () => void),
  );
  expect(effects.size).toBeGreaterThan(0);
  await act(async () => {
    effects.forEach((effect) => effect());
  });
}

describe('ExerciseInsightsScreen', () => {
  const originalFetch = globalThis.fetch;
  let push: jest.Mock;
  let back: jest.Mock;
  let replace: jest.Mock;
  let canGoBack: jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
    push = jest.fn();
    back = jest.fn();
    replace = jest.fn();
    canGoBack = jest.fn(() => true);

    (useRouter as jest.Mock).mockReturnValue({
      push,
      back,
      replace,
      canGoBack,
      navigate: jest.fn(),
    });
    (useLocalSearchParams as jest.Mock).mockReturnValue({ exerciseId: 'ex-bench' });
    (supabase.auth.getSession as jest.Mock).mockResolvedValue({
      data: {
        session: { access_token: 'token', user: { id: '11111111-1111-1111-1111-111111111111' } } as unknown as Session,
      },
      error: null,
    });
    (supabase.auth.onAuthStateChange as jest.Mock).mockImplementation(() => ({
      data: { subscription: { unsubscribe: jest.fn() } },
    }));
  });

  afterAll(() => {
    globalThis.fetch = originalFetch;
  });

  function mockApi(
    unitSystem: 'metric' | 'imperial',
    handler: (pathname: string, url: URL) => Response | Promise<Response>,
  ) {
    globalThis.fetch = jest.fn(async (input: string | Request) => {
      const url = new URL(typeof input === 'string' ? input : input.url);
      if (url.pathname === '/v1/me') {
        return json(200, makeMe(unitSystem));
      }
      return handler(url.pathname, url);
    }) as unknown as typeof fetch;
  }

  function mockInsightsAndHistory(
    unitSystem: 'metric' | 'imperial',
    insights: ExerciseInsightsResponse,
    history: ExerciseHistoryResponse,
  ) {
    mockApi(unitSystem, (pathname) => {
      if (pathname.endsWith('/history')) {
        return json(200, history);
      }
      return json(200, insights);
    });
  }

  it('renders strength summary and record timeline in metric and navigates to session', async () => {
    mockInsightsAndHistory('metric', STRENGTH_INSIGHTS, STRENGTH_HISTORY);
    await render(
      <Providers>
        <ExerciseInsightsScreen />
      </Providers>,
    );

    await waitFor(() => expect(screen.getByTestId('insights-history-card-sess-3')).toBeTruthy());

    expect(screen.getByTestId('insights-exercise-name').props.children).toBe('Barbell Bench Press');
    expect(screen.getByTestId('insights-exercise-meta').props.children).toBe('Chest · Barbell');
    expect(screen.getByTestId('insights-summary-sessions').props.children).toBe('3');
    expect(screen.getByTestId('insights-summary-first').props.children).toBe('2026-12-01');
    expect(screen.getByTestId('insights-summary-last').props.children).toBe('2026-12-15');
    expect(screen.getByTestId('insights-summary-heaviest').props.children).toBe('100 kg');
    expect(screen.getByTestId('insights-summary-most-reps').props.children).toBe('10');
    expect(screen.getByTestId('insights-summary-e1rm').props.children).toBe('116.67 kg');

    expect(screen.getByTestId('insights-record-date-0').props.children).toBe('2026-12-01');
    expect(screen.getByTestId('insights-record-value-0').props.children).toBe('80 kg × 8');
    expect(screen.getByTestId('insights-record-date-1').props.children).toBe('2026-12-15');
    expect(screen.getByTestId('insights-record-value-1').props.children).toBe('100 kg × 5');

    expect(screen.getByTestId('insights-record-star-0').props.children).toBe('★');
    expect(
      screen.getByLabelText('Open Push A, 2026-12-01, 80 kg × 8, personal record'),
    ).toBeTruthy();

    await fireEvent.press(screen.getByTestId('insights-record-1'));
    expect(push).toHaveBeenCalledWith('/(app)/workouts/sess-3');
  });

  it('renders strength summary and record values in imperial', async () => {
    mockInsightsAndHistory('imperial', STRENGTH_INSIGHTS, STRENGTH_HISTORY);
    await render(
      <Providers>
        <ExerciseInsightsScreen />
      </Providers>,
    );

    await waitFor(() => expect(screen.getByTestId('insights-history-card-sess-3')).toBeTruthy());
    expect(screen.getByTestId('insights-summary-heaviest').props.children).toBe('220.5 lb');
    expect(screen.getByTestId('insights-summary-e1rm').props.children).toBe('257.2 lb');
    expect(screen.getByTestId('insights-record-value-0').props.children).toBe('176.4 lb × 8');
    expect(screen.getByTestId('insights-record-value-1').props.children).toBe('220.5 lb × 5');
  });

  it('hides Est. 1RM and shows — for null strength values on bodyweight exercises', async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ exerciseId: 'ex-pullup' });
    mockInsightsAndHistory('metric', BODYWEIGHT_INSIGHTS, BODYWEIGHT_HISTORY);
    await render(
      <Providers>
        <ExerciseInsightsScreen />
      </Providers>,
    );

    await waitFor(() => expect(screen.getByTestId('insights-history-card-sess-bw')).toBeTruthy());
    expect(screen.getByTestId('insights-summary-heaviest').props.children).toBe('—');
    expect(screen.getByTestId('insights-summary-most-reps').props.children).toBe('12');
    expect(screen.queryByTestId('insights-summary-e1rm')).toBeNull();
    expect(screen.queryByText(/Est\. 1RM/i)).toBeNull();
    expect(screen.getByTestId('insights-record-value-0').props.children).toBe('12 reps');
  });

  it('renders cardio summary and record values in metric', async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ exerciseId: 'ex-run' });
    mockInsightsAndHistory('metric', CARDIO_INSIGHTS, CARDIO_HISTORY);
    await render(
      <Providers>
        <ExerciseInsightsScreen />
      </Providers>,
    );

    await waitFor(() => expect(screen.getByTestId('insights-history-card-sess-run-1')).toBeTruthy());
    expect(screen.getByTestId('insights-summary-longest-distance').props.children).toBe('5.00 km');
    expect(screen.getByTestId('insights-summary-longest-duration').props.children).toBe('25:00');
    expect(screen.getByTestId('insights-summary-best-pace').props.children).toBe('5:00 /km');
    expect(screen.getByTestId('insights-record-value-0').props.children).toBe('5.00 km · 25:00');
    expect(screen.getByTestId('insights-record-value-1').props.children).toBe('25:00');
  });

  it('renders cardio summary and record values in imperial', async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ exerciseId: 'ex-run' });
    mockInsightsAndHistory('imperial', CARDIO_INSIGHTS, CARDIO_HISTORY);
    await render(
      <Providers>
        <ExerciseInsightsScreen />
      </Providers>,
    );

    await waitFor(() => expect(screen.getByTestId('insights-history-card-sess-run-1')).toBeTruthy());
    expect(screen.getByTestId('insights-summary-longest-distance').props.children).toBe('3.11 mi');
    expect(screen.getByTestId('insights-summary-longest-duration').props.children).toBe('25:00');
    expect(screen.getByTestId('insights-summary-best-pace').props.children).toBe('8:03 /mi');
    expect(screen.getByTestId('insights-record-value-0').props.children).toBe('3.11 mi · 25:00');
    expect(screen.getByTestId('insights-record-value-1').props.children).toBe('25:00');
  });

  it('shows loading, then retryable error, then empty state', async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ exerciseId: 'ex-unused' });
    let resolveFirst!: (response: Response) => void;
    let attempts = 0;

    mockApi('metric', (pathname) => {
      if (pathname !== '/v1/exercises/ex-unused/insights') {
        return json(404, { error: { code: 'not_found', message: 'Not found', details: null } });
      }
      attempts += 1;
      if (attempts === 1) {
        return new Promise<Response>((resolve) => {
          resolveFirst = resolve;
        });
      }
      return json(200, EMPTY_INSIGHTS);
    });

    await render(
      <Providers>
        <ExerciseInsightsScreen />
      </Providers>,
    );

    await waitFor(() => expect(attempts).toBe(1));
    expect(screen.getByTestId('insights-loading')).toBeTruthy();

    await act(async () => {
      resolveFirst(json(503, { error: { code: 'unavailable', message: 'Offline.', details: null } }));
    });
    await waitFor(() => expect(screen.getByTestId('insights-load-error')).toBeTruthy());
    expect(screen.queryByTestId('insights-loading')).toBeNull();
    expect(screen.queryByTestId('insights-empty')).toBeNull();

    await fireEvent.press(screen.getByTestId('insights-load-error-retry'));
    await waitFor(() => expect(screen.getByTestId('insights-empty')).toBeTruthy());
    expect(screen.getByTestId('insights-exercise-name').props.children).toBe('Front Squat');
    expect(screen.getByText('No sessions with this exercise yet')).toBeTruthy();
    expect(screen.queryByTestId('insights-summary-card')).toBeNull();
    expect(screen.queryByTestId('insights-records-card')).toBeNull();
  });

  it('shows unavailable state on 404 with a working back button', async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ exerciseId: 'ex-missing' });
    canGoBack.mockReturnValue(false);
    mockApi('metric', () =>
      json(404, { error: { code: 'not_found', message: 'Exercise not found', details: null } }),
    );

    await render(
      <Providers>
        <ExerciseInsightsScreen />
      </Providers>,
    );

    await waitFor(() => expect(screen.getByTestId('insights-not-found')).toBeTruthy());
    expect(screen.getByText('This exercise is no longer available')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('insights-back-button'));
    expect(replace).toHaveBeenCalledWith('/(app)/workouts');

    canGoBack.mockReturnValue(true);
    await fireEvent.press(screen.getByTestId('insights-back-button'));
    expect(back).toHaveBeenCalledTimes(1);
  });

  it('clears the unavailable state when a refocus load fails after a 404', async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ exerciseId: 'ex-missing' });
    let calls = 0;
    mockApi('metric', () => {
      calls += 1;
      return calls === 1
        ? json(404, { error: { code: 'not_found', message: 'Exercise not found', details: null } })
        : json(503, { error: { code: 'unavailable', message: 'Offline.', details: null } });
    });

    await render(
      <Providers>
        <ExerciseInsightsScreen />
      </Providers>,
    );

    await waitFor(() => expect(screen.getByTestId('insights-not-found')).toBeTruthy());

    await refocus();

    await waitFor(() => expect(screen.getByTestId('insights-load-error')).toBeTruthy());
    expect(screen.queryByTestId('insights-not-found')).toBeNull();
  });

  it('refetches insights on refocus and updates displayed metrics', async () => {
    let calls = 0;
    mockApi('metric', (pathname) => {
      if (pathname === '/v1/exercises/ex-bench/insights') {
        calls += 1;
        return json(200, {
          ...STRENGTH_INSIGHTS,
          session_count: calls === 1 ? 3 : 4,
          strength: {
            ...STRENGTH_INSIGHTS.strength!,
            heaviest_weight_kg: calls === 1 ? 100 : 105,
          },
        });
      }
      if (pathname === '/v1/exercises/ex-bench/history') {
        return json(200, STRENGTH_HISTORY);
      }
      return json(404, {});
    });

    await render(
      <Providers>
        <ExerciseInsightsScreen />
      </Providers>,
    );

    await waitFor(() => expect(screen.getByTestId('insights-history-card-sess-3')).toBeTruthy());
    expect(screen.getByTestId('insights-summary-sessions').props.children).toBe('3');
    expect(screen.getByTestId('insights-summary-heaviest').props.children).toBe('100 kg');
    expect(calls).toBe(1);

    await refocus();

    await waitFor(() =>
      expect(screen.getByTestId('insights-summary-sessions').props.children).toBe('4'),
    );
    await waitFor(() => expect(screen.getByTestId('insights-history-card-sess-3')).toBeTruthy());
    expect(screen.getByTestId('insights-summary-heaviest').props.children).toBe('105 kg');
    expect(calls).toBe(2);
  });

  it('renders history cards newest first with Best, ★ Record only on record events, and card navigation', async () => {
    mockInsightsAndHistory('metric', STRENGTH_INSIGHTS, STRENGTH_HISTORY);

    await render(
      <Providers>
        <ExerciseInsightsScreen />
      </Providers>,
    );

    await waitFor(() => expect(screen.getByTestId('insights-history-card-sess-3')).toBeTruthy());

    const cards = screen.getAllByTestId(/^insights-history-card-/);
    expect(cards.map((node) => node.props.testID)).toEqual([
      'insights-history-card-sess-3',
      'insights-history-card-sess-2',
    ]);

    const card3 = screen.getByTestId('insights-history-card-sess-3');
    expect(within(card3).getByText('Push Heavy')).toBeTruthy();
    expect(within(card3).getByTestId('insights-history-date-sess-3').props.children).toBe(
      '2026-12-15',
    );
    expect(within(card3).getByTestId('insights-history-pr-sess-3')).toBeTruthy();
    expect(within(card3).getByText('★ Record')).toBeTruthy();
    expect(within(card3).getAllByText('Best')).toHaveLength(1);
    expect(screen.getByTestId('insights-history-set-value-sess-3-0').props.children).toBe(
      '80 kg × 8',
    );
    expect(screen.getByTestId('insights-history-set-value-sess-3-1').props.children).toBe(
      '100 kg × 5',
    );
    expect(screen.getByTestId('insights-history-set-value-sess-3-2').props.children).toBe(
      '90 kg × 6',
    );

    const card2 = screen.getByTestId('insights-history-card-sess-2');
    expect(within(card2).getByText('Push Volume')).toBeTruthy();
    expect(within(card2).queryByTestId('insights-history-pr-sess-2')).toBeNull();
    expect(within(card2).queryByText('★ Record')).toBeNull();
    expect(within(card2).getAllByText('Best')).toHaveLength(1);

    await fireEvent.press(card2);
    expect(push).toHaveBeenCalledWith('/(app)/workouts/sess-2');
  });

  it('paginates with Load more at offset=20, keeps loaded cards on failure, and hides Load more at end', async () => {
    const page1 = Array.from({ length: 20 }, (_, i) =>
      makeStrengthEntry(
        `sess-p1-${i + 1}`,
        `Session ${i + 1}`,
        `2026-12-${String(20 - i).padStart(2, '0')}T12:00:00Z`,
        i === 0,
      ),
    );
    const page2 = [
      makeStrengthEntry('sess-p2-1', 'Session 21', '2026-11-30T12:00:00Z', false),
      makeStrengthEntry('sess-p2-2', 'Session 22', '2026-11-29T12:00:00Z', false),
    ];

    const historyRequests: { limit: string | null; offset: string | null }[] = [];
    let page2Attempts = 0;

    mockApi('metric', (pathname, url) => {
      if (pathname === '/v1/exercises/ex-bench/insights') {
        return json(200, { ...STRENGTH_INSIGHTS, session_count: 22 });
      }
      if (pathname === '/v1/exercises/ex-bench/history') {
        if (url.searchParams.get('limit') === '8') {
          return json(200, STRENGTH_HISTORY);
        }
        const offset = url.searchParams.get('offset');
        const limit = url.searchParams.get('limit');
        historyRequests.push({ limit, offset });

        if (offset === '0') {
          return json(200, {
            items: page1,
            total: 22,
            limit: 20,
            offset: 0,
            has_more: true,
          } satisfies ExerciseHistoryResponse);
        }
        if (offset === '20') {
          page2Attempts += 1;
          if (page2Attempts === 1) {
            return json(503, { error: { code: 'unavailable', message: 'Network offline.', details: null } });
          }
          return json(200, {
            items: page2,
            total: 22,
            limit: 20,
            offset: 20,
            has_more: false,
          } satisfies ExerciseHistoryResponse);
        }
      }
      return json(404, {});
    });

    await render(
      <Providers>
        <ExerciseInsightsScreen />
      </Providers>,
    );

    await waitFor(() => expect(screen.getByTestId('insights-history-load-more')).toBeTruthy());
    expect(historyRequests).toEqual([{ limit: '20', offset: '0' }]);
    expect(screen.getAllByTestId(/^insights-history-card-/)).toHaveLength(20);

    await fireEvent.press(screen.getByTestId('insights-history-load-more'));

    await waitFor(() => expect(screen.getByTestId('insights-history-more-error')).toBeTruthy());
    expect(historyRequests).toEqual([
      { limit: '20', offset: '0' },
      { limit: '20', offset: '20' },
    ]);
    expect(screen.getAllByTestId(/^insights-history-card-/)).toHaveLength(20);
    expect(screen.getByTestId('insights-history-load-more')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('insights-history-more-error-retry'));

    await waitFor(() => expect(screen.getByTestId('insights-history-card-sess-p2-2')).toBeTruthy());
    expect(screen.getAllByTestId(/^insights-history-card-/)).toHaveLength(22);
    expect(screen.queryByTestId('insights-history-more-error')).toBeNull();
    expect(screen.queryByTestId('insights-history-load-more')).toBeNull();
  });

  it('restarts history from offset=0 on refocus and ignores stale in-flight page responses', async () => {
    const page1 = Array.from({ length: 20 }, (_, i) =>
      makeStrengthEntry(
        `sess-init-${i + 1}`,
        `Initial ${i + 1}`,
        `2026-12-${String(20 - i).padStart(2, '0')}T12:00:00Z`,
        false,
      ),
    );
    const freshPage1 = [
      makeStrengthEntry('sess-fresh-1', 'Fresh Session', '2026-12-20T12:00:00Z', true),
    ];
    const stalePage2 = [
      makeStrengthEntry('sess-stale-21', 'Stale Page 2', '2026-11-28T12:00:00Z', false),
    ];

    let resolveStalePage2!: (response: Response) => void;
    let resolveFreshPage1!: (response: Response) => void;
    let offset0Calls = 0;
    const requestedOffsets: (string | null)[] = [];

    mockApi('metric', (pathname, url) => {
      if (pathname === '/v1/exercises/ex-bench/insights') {
        return json(200, STRENGTH_INSIGHTS);
      }
      if (pathname === '/v1/exercises/ex-bench/history') {
        if (url.searchParams.get('limit') === '8') {
          return json(200, STRENGTH_HISTORY);
        }
        const offset = url.searchParams.get('offset');
        requestedOffsets.push(offset);
        if (offset === '0') {
          offset0Calls += 1;
          if (offset0Calls === 1) {
            return json(200, {
              items: page1,
              total: 21,
              limit: 20,
              offset: 0,
              has_more: true,
            } satisfies ExerciseHistoryResponse);
          }
          return new Promise<Response>((resolve) => {
            resolveFreshPage1 = resolve;
          });
        }
        if (offset === '20') {
          return new Promise<Response>((resolve) => {
            resolveStalePage2 = resolve;
          });
        }
      }
      return json(404, {});
    });

    await render(
      <Providers>
        <ExerciseInsightsScreen />
      </Providers>,
    );

    await waitFor(() => expect(screen.getByTestId('insights-history-load-more')).toBeTruthy());
    expect(requestedOffsets).toEqual(['0']);

    await fireEvent.press(screen.getByTestId('insights-history-load-more'));
    await waitFor(() => expect(requestedOffsets).toEqual(['0', '20']));

    await refocus();

    await waitFor(() => expect(requestedOffsets).toEqual(['0', '20', '0']));

    await act(async () => {
      resolveStalePage2(
        json(200, {
          items: stalePage2,
          total: 21,
          limit: 20,
          offset: 20,
          has_more: false,
        } satisfies ExerciseHistoryResponse),
      );
    });
    expect(screen.queryByTestId('insights-history-card-sess-stale-21')).toBeNull();

    await act(async () => {
      resolveFreshPage1(
        json(200, {
          items: freshPage1,
          total: 1,
          limit: 20,
          offset: 0,
          has_more: false,
        } satisfies ExerciseHistoryResponse),
      );
    });

    await waitFor(() => expect(screen.getByTestId('insights-history-card-sess-fresh-1')).toBeTruthy());
    expect(screen.queryByTestId('insights-history-card-sess-init-1')).toBeNull();
    expect(screen.queryByTestId('insights-history-card-sess-stale-21')).toBeNull();
    expect(screen.queryByTestId('insights-history-load-more')).toBeNull();
  });

  it('places the trend between Summary and Personal records, with its own request', async () => {
    const queries: string[] = [];
    mockApi('metric', (pathname, url) => {
      if (pathname.endsWith('/history')) {
        queries.push(url.search);
        return json(200, STRENGTH_HISTORY);
      }
      return json(200, STRENGTH_INSIGHTS);
    });

    await render(
      <Providers>
        <ExerciseInsightsScreen />
      </Providers>,
    );

    await waitFor(() => expect(screen.getByTestId('insights-trend-chart')).toBeTruthy());
    expect(screen.getByTestId('insights-trend-value')).toHaveTextContent('100 kg');
    expect(screen.queryByTestId('insights-trend-open-button')).toBeNull();
    const headings = screen.getAllByRole('header').map((header) => header.props.children);
    expect(headings.slice(headings.indexOf('Summary'))).toEqual([
      'Summary',
      'Trend',
      'Personal records',
      'History',
    ]);
    expect(queries.sort()).toEqual(['?limit=20&offset=0', '?limit=8&offset=0']);
  });

  it('formats history set values in imperial lb and mi', async () => {
    mockInsightsAndHistory('imperial', STRENGTH_INSIGHTS, STRENGTH_HISTORY);

    const strengthView = await render(
      <Providers>
        <ExerciseInsightsScreen />
      </Providers>,
    );

    await waitFor(() => expect(screen.getByTestId('insights-history-card-sess-3')).toBeTruthy());
    expect(screen.getByTestId('insights-history-set-value-sess-3-0').props.children).toBe(
      '176.4 lb × 8',
    );
    expect(screen.getByTestId('insights-history-set-value-sess-3-1').props.children).toBe(
      '220.5 lb × 5',
    );

    strengthView.unmount();

    (useLocalSearchParams as jest.Mock).mockReturnValue({ exerciseId: 'ex-run' });
    mockInsightsAndHistory('imperial', CARDIO_INSIGHTS, CARDIO_HISTORY);

    await render(
      <Providers>
        <ExerciseInsightsScreen />
      </Providers>,
    );

    await waitFor(() => expect(screen.getByTestId('insights-history-card-sess-run-1')).toBeTruthy());
    expect(screen.getByTestId('insights-history-set-value-sess-run-2-0').props.children).toBe(
      '25:00',
    );
    expect(screen.getByTestId('insights-history-set-value-sess-run-1-0').props.children).toBe(
      '3.11 mi · 25:00',
    );
  });
});
