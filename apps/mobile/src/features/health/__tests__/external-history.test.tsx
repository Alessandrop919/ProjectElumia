import type {
  ExternalActivityResponse,
  MeResponse,
  WorkoutSessionSummaryResponse,
} from '@elumia/api-client';
import type { Session } from '@supabase/supabase-js';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { type ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import WorkoutHistoryScreen from '@/app/(app)/workouts/index';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { ExternalActivityDetail } from '@/features/health/ExternalActivityDetail';
import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { supabase } from '@/lib/supabase';

const METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

function makeMe(unit: 'metric' | 'imperial'): MeResponse {
  return {
    user_id: '11111111-1111-1111-1111-111111111111',
    onboarding_state: 'completed',
    profile: {
      display_name: 'Ada Lovelace',
      locale: 'en-US',
      timezone: 'UTC',
      unit_system: unit,
      avatar_url: '',
      theme_mode: 'system',
      dark_theme: 'umbra',
      light_theme: 'aphelion',
      created_at: '2026-12-12T00:00:00Z',
      updated_at: '2026-12-12T00:00:00Z',
    },
  };
}

function makeActivity(overrides: Partial<ExternalActivityResponse>): ExternalActivityResponse {
  return {
    record_id: 'e1',
    source: 'samsung_health',
    channel: 'export',
    activity_type: 'running',
    source_type_code: 1002,
    start_at: '2026-12-15T23:30:00Z',
    end_at: '2026-12-16T00:00:00Z',
    utc_offset_minutes: 120,
    duration_seconds: 1800,
    distance_km: 5.2,
    calories_kcal: 310.5,
    heart_rate_avg: 150,
    heart_rate_min: 90,
    heart_rate_max: 175,
    ...overrides,
  } as ExternalActivityResponse;
}

function makeWorkout(id: string): WorkoutSessionSummaryResponse {
  return {
    id,
    title: 'Push Day',
    performed_at: '2026-12-15T14:30:00Z',
    duration_seconds: 2700,
    set_count: 0,
    exercise_count: 0,
    modalities: [],
    total_volume_kg: 0,
    total_distance_km: 0,
    pr_count: 0,
    created_at: '2026-12-15T14:30:00Z',
    updated_at: '2026-12-15T14:30:00Z',
    exercises: [],
  };
}

function json(status: number, body?: unknown): Response {
  const payload = body === undefined ? '' : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name: string) => (name.toLowerCase() === 'content-type' ? 'application/json' : null) },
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

describe('External Activities in History and detail', () => {
  const originalFetch = globalThis.fetch;
  let me: MeResponse;
  let push: jest.Mock;
  let queries: URLSearchParams[];
  let handler: (url: URL) => Response;

  beforeEach(() => {
    jest.clearAllMocks();
    me = makeMe('metric');
    push = jest.fn();
    queries = [];
    (useLocalSearchParams as jest.Mock).mockReturnValue({});
    (useRouter as jest.Mock).mockReturnValue({ push, replace: jest.fn(), back: jest.fn() });
    (supabase.auth.getSession as jest.Mock).mockResolvedValue({
      data: {
        session: { access_token: 'token', user: { id: me.user_id } } as unknown as Session,
      },
      error: null,
    });
    globalThis.fetch = jest.fn(async (input: string | Request) => {
      const url = new URL((input as Request).url);
      if (url.pathname === '/v1/me') {
        return json(200, me);
      }
      queries.push(url.searchParams);
      return handler(url);
    }) as unknown as typeof fetch;
  });

  afterAll(() => {
    globalThis.fetch = originalFetch;
  });

  const renderScreen = async (element: ReactNode) => {
    await render(<Providers>{element}</Providers>);
  };

  const page = (items: unknown[], hasMore = false, offset = 0) =>
    json(200, { items, total: 3, limit: 20, offset, has_more: hasMore });

  it('renders mixed items, the label, the badge, and pages through listActivityHistory', async () => {
    handler = (url) =>
      url.searchParams.get('offset') === '0'
        ? page(
            [
              { kind: 'external_activity', external_activity: makeActivity({}) },
              { kind: 'workout', workout: makeWorkout('w1') },
            ],
            true,
          )
        : page(
            [
              {
                kind: 'external_activity',
                external_activity: makeActivity({
                  record_id: 'e2',
                  activity_type: 'other',
                  source_type_code: 0,
                  distance_km: null,
                  duration_seconds: null,
                }),
              },
            ],
            false,
            2,
          );
    await renderScreen(<WorkoutHistoryScreen />);

    await waitFor(() => expect(screen.getByTestId('history-external-e1')).toBeTruthy());
    expect(queries[0].get('session_type')).toBe('all');
    expect(queries[0].get('limit')).toBe('20');
    expect(screen.getByText('Running')).toBeTruthy();
    expect(screen.getByTestId('history-external-badge-e1-text').props.children).toBe(
      '[Samsung Health]',
    );
    expect(screen.getByTestId('history-session-w1')).toBeTruthy();
    // 23:30 UTC at +02:00 is 01:30 the next day; 1800 s; 5.2 km.
    expect(screen.getByText('2026-12-16 · 01:30 · 30:00 · 5.20 km')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('history-load-more'));
    await waitFor(() => expect(screen.getByTestId('history-external-e2')).toBeTruthy());
    expect(screen.getByText('Other activity')).toBeTruthy();
    expect(screen.getByTestId('history-external-e1')).toBeTruthy();
    expect(queries[queries.length - 1].get('offset')).toBe('2');

    await fireEvent.press(screen.getByTestId('history-external-open-e1'));
    expect(push).toHaveBeenCalledWith('/(app)/workouts/external/e1');
  });

  it('converts the distance for imperial profiles and keeps a negative offset', async () => {
    me = makeMe('imperial');
    handler = () =>
      page([
        {
          kind: 'external_activity',
          external_activity: makeActivity({
            start_at: '2026-12-15T02:30:00Z',
            utc_offset_minutes: -300,
          }),
        },
      ]);
    await renderScreen(<WorkoutHistoryScreen />);

    await waitFor(() => expect(screen.getByTestId('history-external-e1')).toBeTruthy());
    expect(screen.getByText('2026-12-14 · 21:30 · 30:00 · 3.23 mi')).toBeTruthy();
  });

  it('shows the detail with every value, a dash for null, and no actions', async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ id: 'e1' });
    handler = () =>
      json(
        200,
        makeActivity({ distance_km: null, calories_kcal: null, heart_rate_min: null }),
      );
    await renderScreen(<ExternalActivityDetail />);

    await waitFor(() => expect(screen.getByTestId('external-activity-card')).toBeTruthy());
    expect(queries[0]).toBeDefined();
    const value = (id: string) => screen.getByTestId(`external-activity-${id}`).props.children;
    expect(value('type')).toBe('Running');
    expect(value('type-code')).toBe('1002');
    expect(value('start')).toBe('2026-12-16 · 01:30');
    expect(value('end')).toBe('2026-12-16 · 02:00');
    expect(value('offset')).toBe('UTC+02:00');
    expect(value('duration')).toBe('30:00');
    expect(value('distance')).toBe('—');
    expect(value('calories')).toBe('—');
    expect(value('hr-avg')).toBe('150 bpm');
    expect(value('hr-min')).toBe('—');
    expect(value('hr-max')).toBe('175 bpm');
    expect(screen.getByTestId('external-activity-source-text').props.children).toBe(
      'Samsung Health',
    );
    expect(screen.getByRole('header', { name: 'Running' })).toBeTruthy();
    expect(screen.getByLabelText('Back to workouts')).toBeTruthy();

    for (const label of ['Edit', 'Duplicate', 'Save as template', 'Delete']) {
      expect(screen.queryByText(new RegExp(label, 'i'))).toBeNull();
    }
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });

  it('shows a retryable error when the detail cannot load', async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ id: 'e1' });
    let attempts = 0;
    handler = () => {
      attempts += 1;
      return attempts === 1
        ? json(404, { error: { code: 'not_found', message: 'Not found.', details: null } })
        : json(200, makeActivity({}));
    };
    await renderScreen(<ExternalActivityDetail />);

    await waitFor(() => expect(screen.getByTestId('external-activity-error')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('external-activity-error-retry'));
    await waitFor(() => expect(screen.getByTestId('external-activity-card')).toBeTruthy());
  });

  it('shows a skeleton on first load and no error on 401', async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ id: 'e1' });
    handler = () => json(401, { error: { code: 'unauthorized', message: 'No.', details: null } });
    await renderScreen(<ExternalActivityDetail />);

    await waitFor(() => expect(queries).toHaveLength(1));
    expect(screen.getByTestId('external-activity-loading')).toBeTruthy();
    expect(screen.queryByTestId('external-activity-error')).toBeNull();
  });
});
