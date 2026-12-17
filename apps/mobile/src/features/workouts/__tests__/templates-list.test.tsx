import type {
  MeResponse,
  WorkoutSessionSummaryResponse,
  WorkoutTemplateSummaryResponse,
} from '@elumia/api-client';
import type { Session } from '@supabase/supabase-js';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';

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
    theme_mode: 'system',
    dark_theme: 'umbra',
    light_theme: 'aphelion',
    created_at: '2026-12-12T00:00:00Z',
    updated_at: '2026-12-12T00:00:00Z',
  },
};

function makeTemplate(
  id: string,
  name: string,
  lastUsedAt: string | null,
): WorkoutTemplateSummaryResponse {
  return {
    id,
    name,
    created_at: '2026-12-10T00:00:00Z',
    updated_at: '2026-12-10T00:00:00Z',
    last_used_at: lastUsedAt,
    set_count: 4,
    exercises: [
      {
        exercise_id: 'ex-bench',
        exercise_slug: 'barbell-bench-press',
        exercise_name: 'Barbell Bench Press',
        modality: 'strength',
        muscle_group: 'chest',
        equipment: 'barbell',
        set_count: 3,
      },
      {
        exercise_id: 'ex-run',
        exercise_slug: null,
        exercise_name: 'Hill Run',
        modality: 'cardio',
        muscle_group: 'cardio',
        equipment: 'none',
        set_count: 1,
      },
    ],
  };
}

function makeSession(id: string): WorkoutSessionSummaryResponse {
  return {
    id,
    title: 'Push Day',
    performed_at: '2026-12-15T14:30:00Z',
    duration_seconds: null,
    set_count: 0,
    exercise_count: 0,
    modalities: ['strength'],
    total_volume_kg: 0,
    total_distance_km: 0,
    pr_count: 0,
    created_at: '2026-12-15T14:30:00Z',
    updated_at: '2026-12-15T14:30:00Z',
    exercises: [],
  };
}

function json(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: (name: string) => (name.toLowerCase() === 'content-type' ? 'application/json' : null),
    },
    text: async () => JSON.stringify(body),
    json: async () => body,
  } as unknown as Response;
}

describe('Templates list', () => {
  const originalFetch = globalThis.fetch;
  let paths: string[];
  let push: jest.Mock;
  let setParams: jest.Mock;

  function mockApi(handler: (path: string) => Response | Promise<Response>) {
    globalThis.fetch = jest.fn(async (input: string | Request) => {
      const { pathname } = new URL(typeof input === 'string' ? input : input.url);
      if (pathname === '/v1/me') {
        return json(200, ME);
      }
      paths.push(pathname);
      return handler(pathname);
    }) as unknown as typeof fetch;
  }

  beforeEach(() => {
    jest.clearAllMocks();
    paths = [];
    push = jest.fn();
    setParams = jest.fn();
    (useRouter as jest.Mock).mockReturnValue({ push, setParams });
    (useLocalSearchParams as jest.Mock).mockReturnValue({ view: 'templates' });
    (supabase.auth.getSession as jest.Mock).mockResolvedValue({
      data: {
        session: { access_token: 'token', user: { id: ME.user_id } } as unknown as Session,
      },
      error: null,
    });
  });

  afterAll(() => {
    globalThis.fetch = originalFetch;
  });

  const indexTree = () => (
    <SafeAreaProvider initialMetrics={METRICS}>
      <ThemeProvider>
        <AuthProvider>
          <WorkoutHistoryScreen />
        </AuthProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );

  async function renderIndex() {
    return render(indexTree());
  }

  it('lists templates in server order with exercises, set count, and last use', async () => {
    mockApi(() =>
      json(200, [
        makeTemplate('tpl-z', 'Zulu Push', '2026-12-15T12:00:00Z'),
        makeTemplate('tpl-a', 'Alpha Pull', null),
      ]),
    );
    await renderIndex();

    await waitFor(() => expect(screen.getByTestId('template-card-tpl-z')).toBeTruthy());
    expect(paths).toEqual(['/v1/workout-templates']);
    expect(
      screen.getAllByTestId(/^template-open-/).map((node) => node.props.testID),
    ).toEqual(['template-open-tpl-z', 'template-open-tpl-a']);
    expect(screen.getByText('Zulu Push')).toBeTruthy();
    expect(screen.getByText('4 sets · Last used 2026-12-15')).toBeTruthy();
    expect(screen.getByText('4 sets · Never used')).toBeTruthy();
    expect(screen.getAllByText('Barbell Bench Press')).toHaveLength(2);
    expect(screen.getAllByText('3 sets')).toHaveLength(2);
    expect(screen.getAllByText('1 set')).toHaveLength(2);
    expect(screen.queryByTestId('history-filter')).toBeNull();

    await fireEvent.press(screen.getByTestId('template-open-tpl-z'));
    expect(push).toHaveBeenLastCalledWith('/(app)/workouts/templates/tpl-z');
    await fireEvent.press(screen.getByTestId('templates-new-button'));
    expect(push).toHaveBeenLastCalledWith('/(app)/workouts/templates/new');
    await fireEvent.press(screen.getByTestId('workouts-view-history'));
    expect(setParams).toHaveBeenCalledWith({ view: 'history' });
  });

  it('shows loading, then a retryable error, then the empty state', async () => {
    let fail!: (response: Response) => void;
    let attempts = 0;
    mockApi(() => {
      attempts += 1;
      return attempts === 1
        ? new Promise<Response>((resolve) => {
            fail = resolve;
          })
        : json(200, []);
    });
    await renderIndex();

    await waitFor(() => expect(attempts).toBe(1));
    expect(screen.getByTestId('templates-loading')).toBeTruthy();

    fail(json(503, { error: { code: 'unavailable', message: 'Offline.', details: null } }));
    await waitFor(() => expect(screen.getByTestId('templates-load-error')).toBeTruthy());
    expect(screen.queryByTestId('templates-loading')).toBeNull();
    expect(screen.queryByTestId('templates-empty')).toBeNull();

    await fireEvent.press(screen.getByTestId('templates-load-error-retry'));
    await waitFor(() => expect(screen.getByTestId('templates-empty')).toBeTruthy());
    expect(screen.queryByTestId('templates-load-error')).toBeNull();
    await fireEvent.press(screen.getByTestId('templates-empty-new-button'));
    expect(push).toHaveBeenLastCalledWith('/(app)/workouts/templates/new');
  });

  it('defaults to History without a view parameter', async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({});
    mockApi(() => json(200, { items: [], total: 0, limit: 20, offset: 0, has_more: false }));
    await renderIndex();

    await waitFor(() => expect(screen.getByTestId('history-empty')).toBeTruthy());
    expect(paths).toEqual(['/v1/activity-history']);
    expect(screen.queryByTestId('templates-new-button')).toBeNull();
  });

  it('keeps a pending duplicate locked across a view switch', async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({});
    mockApi((path) =>
      path.endsWith('/duplicate')
        ? new Promise<Response>(() => {})
        : path === '/v1/workout-templates'
          ? json(200, [])
          : json(200, {
              items: [{ kind: 'workout', workout: makeSession('s1') }],
              total: 1,
              limit: 20,
              offset: 0,
              has_more: false,
            }),
    );
    const view = await renderIndex();
    await waitFor(() => expect(screen.getByTestId('history-duplicate-s1')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('history-duplicate-s1'));

    (useLocalSearchParams as jest.Mock).mockReturnValue({ view: 'templates' });
    await view.rerender(indexTree());
    await waitFor(() => expect(screen.getByTestId('templates-empty')).toBeTruthy());
    (useLocalSearchParams as jest.Mock).mockReturnValue({ view: 'history' });
    await view.rerender(indexTree());
    await waitFor(() => expect(screen.getByTestId('history-duplicate-s1')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('history-duplicate-s1'));

    expect(paths.filter((path) => path.endsWith('/duplicate'))).toHaveLength(1);
  });
});
