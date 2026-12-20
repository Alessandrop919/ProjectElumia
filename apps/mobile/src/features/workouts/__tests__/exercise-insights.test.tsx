import type { ExerciseInsightsResponse, MeResponse } from '@elumia/api-client';
import type { Session } from '@supabase/supabase-js';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import ExerciseInsightsScreen from '@/app/(app)/workouts/insights/[exerciseId]';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { DEFAULT_THEME_CONTEXT_VALUE, ThemeProvider } from '@/features/theme/ThemeProvider';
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
    <SafeAreaProvider initialMetrics={METRICS}>
      <ThemeProvider>
        <AuthProvider>{children}</AuthProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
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
    handler: (pathname: string) => Response | Promise<Response>,
  ) {
    globalThis.fetch = jest.fn(async (input: string | Request) => {
      const url = new URL(typeof input === 'string' ? input : input.url);
      if (url.pathname === '/v1/me') {
        return json(200, makeMe(unitSystem));
      }
      return handler(url.pathname);
    }) as unknown as typeof fetch;
  }

  it('renders strength summary and record timeline in metric and navigates to session', async () => {
    mockApi('metric', () => json(200, STRENGTH_INSIGHTS));
    await render(
      <Providers>
        <ExerciseInsightsScreen />
      </Providers>,
    );

    await waitFor(() => expect(screen.getByTestId('insights-summary-card')).toBeTruthy());

    expect(screen.getByTestId('insights-exercise-name').props.children).toBe('Barbell Bench Press');
    expect(screen.getByTestId('insights-exercise-meta').props.children).toBe('CHEST · Barbell');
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

    const star = screen.getByTestId('insights-record-star-0');
    expect(star.props.children).toBe('★');
    expect(star.props.style).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ color: DEFAULT_THEME_CONTEXT_VALUE.colors.brandAmber }),
      ]),
    );

    await fireEvent.press(screen.getByTestId('insights-record-1'));
    expect(push).toHaveBeenCalledWith('/(app)/workouts/sess-3');
  });

  it('renders strength summary and record values in imperial', async () => {
    mockApi('imperial', () => json(200, STRENGTH_INSIGHTS));
    await render(
      <Providers>
        <ExerciseInsightsScreen />
      </Providers>,
    );

    await waitFor(() => expect(screen.getByTestId('insights-summary-card')).toBeTruthy());
    expect(screen.getByTestId('insights-summary-heaviest').props.children).toBe('220.5 lb');
    expect(screen.getByTestId('insights-summary-e1rm').props.children).toBe('257.2 lb');
    expect(screen.getByTestId('insights-record-value-0').props.children).toBe('176.4 lb × 8');
    expect(screen.getByTestId('insights-record-value-1').props.children).toBe('220.5 lb × 5');
  });

  it('hides Est. 1RM and shows — for null strength values on bodyweight exercises', async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ exerciseId: 'ex-pullup' });
    mockApi('metric', () => json(200, BODYWEIGHT_INSIGHTS));
    await render(
      <Providers>
        <ExerciseInsightsScreen />
      </Providers>,
    );

    await waitFor(() => expect(screen.getByTestId('insights-summary-card')).toBeTruthy());
    expect(screen.getByTestId('insights-summary-heaviest').props.children).toBe('—');
    expect(screen.getByTestId('insights-summary-most-reps').props.children).toBe('12');
    expect(screen.queryByTestId('insights-summary-e1rm')).toBeNull();
    expect(screen.queryByText(/Est\. 1RM/i)).toBeNull();
    expect(screen.getByTestId('insights-record-value-0').props.children).toBe('12 reps');
  });

  it('renders cardio summary and record values in metric', async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ exerciseId: 'ex-run' });
    mockApi('metric', () => json(200, CARDIO_INSIGHTS));
    await render(
      <Providers>
        <ExerciseInsightsScreen />
      </Providers>,
    );

    await waitFor(() => expect(screen.getByTestId('insights-summary-card')).toBeTruthy());
    expect(screen.getByTestId('insights-summary-longest-distance').props.children).toBe('5.00 km');
    expect(screen.getByTestId('insights-summary-longest-duration').props.children).toBe('25:00');
    expect(screen.getByTestId('insights-summary-best-pace').props.children).toBe('5:00 /km');
    expect(screen.getByTestId('insights-record-value-0').props.children).toBe('5.00 km · 25:00');
    expect(screen.getByTestId('insights-record-value-1').props.children).toBe('25:00');
  });

  it('renders cardio summary and record values in imperial', async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ exerciseId: 'ex-run' });
    mockApi('imperial', () => json(200, CARDIO_INSIGHTS));
    await render(
      <Providers>
        <ExerciseInsightsScreen />
      </Providers>,
    );

    await waitFor(() => expect(screen.getByTestId('insights-summary-card')).toBeTruthy());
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

    resolveFirst(json(503, { error: { code: 'unavailable', message: 'Offline.', details: null } }));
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
      return json(404, {});
    });

    await render(
      <Providers>
        <ExerciseInsightsScreen />
      </Providers>,
    );

    await waitFor(() =>
      expect(screen.getByTestId('insights-summary-sessions').props.children).toBe('3'),
    );
    expect(screen.getByTestId('insights-summary-heaviest').props.children).toBe('100 kg');
    expect(calls).toBe(1);

    const focusCallback = (useFocusEffect as jest.Mock).mock.calls.at(-1)?.[0] as
      | (() => void)
      | undefined;
    expect(focusCallback).toBeDefined();

    await act(async () => {
      focusCallback?.();
    });

    await waitFor(() =>
      expect(screen.getByTestId('insights-summary-sessions').props.children).toBe('4'),
    );
    expect(screen.getByTestId('insights-summary-heaviest').props.children).toBe('105 kg');
    expect(calls).toBe(2);
  });
});
