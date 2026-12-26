import type {
  MeResponse,
  WorkoutSessionDetailResponse,
  WorkoutSetResponse,
  WorkoutTemplateWriteRequest,
} from '@elumia/api-client';
import type { Session } from '@supabase/supabase-js';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import type { ReactElement } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import WorkoutDetailScreen from '@/app/(app)/workouts/[id]';
import NewTemplateScreen from '@/app/(app)/workouts/templates/new';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { draftFromSession } from '@/features/workouts/template-form';
import { supabase } from '@/lib/supabase';

const METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const MOCK_SESSION = {
  access_token: 'mock-access-token',
  refresh_token: 'mock-refresh-token',
  expires_in: 3600,
  token_type: 'bearer',
  user: { id: '11111111-1111-1111-1111-111111111111', email: 'ada@example.com' },
} as unknown as Session;

const ME: MeResponse = {
  user_id: MOCK_SESSION.user.id,
  onboarding_state: 'completed',
  profile: {
    display_name: 'Ada Lovelace',
    locale: 'en-US',
    timezone: 'UTC',
    unit_system: 'metric',
    avatar_url: 'https://api.dicebear.com/9.x/bottts-neutral/png?seed=ada&size=128',
    theme_mode: 'dark',
    dark_theme: 'umbra',
    light_theme: 'aphelion',
    created_at: '2026-12-12T00:00:00Z',
    updated_at: '2026-12-12T00:00:00Z',
  },
};

const LONG_TITLE = `  ${'A'.repeat(79)} B tail  `;

function makeSet(overrides: Partial<WorkoutSetResponse>): WorkoutSetResponse {
  return {
    id: 'set',
    entry_order: 0,
    set_number: 1,
    exercise_id: 'ex-bench',
    exercise_slug: 'ex-bench',
    exercise_name: 'Bench Press',
    modality: 'strength',
    muscle_group: 'chest',
    equipment: 'barbell',
    reps: 5,
    weight_kg: 100,
    rpe: 8,
    duration_seconds: null,
    distance_km: null,
    is_pr: false,
    ...overrides,
  };
}

function makeSession(): WorkoutSessionDetailResponse {
  const run = {
    exercise_id: 'ex-run',
    exercise_slug: 'ex-run',
    exercise_name: 'Outdoor Run',
    modality: 'cardio' as const,
    muscle_group: 'cardio' as const,
    equipment: 'none' as const,
    reps: null,
    weight_kg: null,
    rpe: null,
  };
  return {
    id: 'sess-1',
    title: LONG_TITLE,
    notes: 'Felt strong',
    performed_at: '2026-12-10T10:00:00Z',
    duration_seconds: 3600,
    total_volume_kg: 1500,
    total_distance_km: 5,
    pr_count: 0,
    created_at: '2026-12-10T11:00:00Z',
    updated_at: '2026-12-10T11:00:00Z',
    // Out of order on purpose; the same exercise appears in two separate blocks.
    sets: [
      makeSet({ id: 'c1', entry_order: 2, set_number: 1, reps: 10, weight_kg: 60 }),
      makeSet({ id: 'a2', entry_order: 0, set_number: 2, reps: 4, weight_kg: 105 }),
      makeSet({ id: 'a1', entry_order: 0, set_number: 1, reps: 5 }),
      makeSet({
        id: 'b1',
        entry_order: 1,
        set_number: 1,
        ...run,
        duration_seconds: 1500,
        distance_km: 5,
      }),
    ],
  } as unknown as WorkoutSessionDetailResponse;
}

function makeJsonResponse(status: number, body?: unknown): Response {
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

describe('Save a session as a template', () => {
  const originalFetch = globalThis.fetch;
  let sessionResponses: Response[];
  let requests: { method: string; path: string; body: string }[];
  let router: Record<'push' | 'replace' | 'back' | 'dismissTo' | 'canGoBack' | 'setParams', jest.Mock>;

  beforeEach(() => {
    jest.clearAllMocks();
    requests = [];
    sessionResponses = [];
    router = {
      push: jest.fn(),
      replace: jest.fn(),
      back: jest.fn(),
      dismissTo: jest.fn(),
      canGoBack: jest.fn(() => true),
      setParams: jest.fn(),
    };
    (useRouter as jest.Mock).mockReturnValue(router);
    (useLocalSearchParams as jest.Mock).mockReturnValue({});
    (supabase.auth.getSession as jest.Mock).mockResolvedValue({
      data: { session: MOCK_SESSION },
      error: null,
    });
    (supabase.auth.onAuthStateChange as jest.Mock).mockImplementation(() => ({
      data: { subscription: { unsubscribe: jest.fn() } },
    }));

    globalThis.fetch = jest.fn(async (request: Request) => {
      const path = new URL(request.url).pathname;
      const body = request.method === 'GET' ? '' : await request.clone().text();
      requests.push({ method: request.method, path, body });
      if (path === '/v1/me') {
        return makeJsonResponse(200, ME);
      }
      if (path === '/v1/workouts/sess-1' && request.method === 'GET') {
        return sessionResponses.shift() ?? makeJsonResponse(200, makeSession());
      }
      if (path === '/v1/exercises') {
        return makeJsonResponse(200, []);
      }
      if (path === '/v1/workout-templates' && request.method === 'POST') {
        return makeJsonResponse(201, { id: 'tpl-new', name: 'x', exercises: [] });
      }
      return makeJsonResponse(404, { error: { code: 'not_found', message: 'Not found.' } });
    }) as unknown as typeof fetch;
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(() => {
    globalThis.fetch = originalFetch;
  });

  async function renderScreen(element: ReactElement, readyTestID: string) {
    await render(
      <SafeAreaProvider initialMetrics={METRICS}>
        <ThemeProvider>
          <AuthProvider>{element}</AuthProvider>
        </ThemeProvider>
      </SafeAreaProvider>,
    );
    await waitFor(() => expect(screen.getByTestId(readyTestID)).toBeTruthy());
  }

  const writes = () => requests.filter((request) => request.method !== 'GET');

  it('maps performed values to fixed targets and keeps repeated blocks separate', () => {
    const draft = draftFromSession(makeSession());

    expect(draft.name).toBe('A'.repeat(79)); // cut at 80, then trimmed
    expect(draft.name.endsWith(' ')).toBe(false);
    expect(draft.exercises.map((block) => block.exercise_id)).toEqual([
      'ex-bench',
      'ex-run',
      'ex-bench',
    ]);
    expect(draft.exercises[0].sets).toEqual([
      expect.objectContaining({ target_reps_min: 5, target_reps_max: null }),
      expect.objectContaining({ target_reps_min: 4, target_reps_max: null }),
    ]);
    expect(draft.exercises[1].sets).toEqual([
      expect.objectContaining({
        target_reps_min: null,
        target_duration_seconds: 1500,
        target_distance_km: 5,
      }),
    ]);
    expect(JSON.stringify(draft)).not.toMatch(/weight_kg":(?!null)|rpe|notes|performed_at/);
  });

  it('opens the template editor from the session detail, in read mode only', async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ id: 'sess-1' });
    await renderScreen(<WorkoutDetailScreen />, 'workout-detail-save-as-template-button');

    fireEvent.press(screen.getByTestId('workout-detail-save-as-template-button'));
    expect(router.push).toHaveBeenCalledWith(
      '/(app)/workouts/templates/new?from_session=sess-1',
    );
    expect(writes()).toHaveLength(0);
  });

  it('hides the button in edit mode', async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ id: 'sess-1', mode: 'edit' });
    await renderScreen(<WorkoutDetailScreen />, 'workout-detail-screen');
    await waitFor(() => expect(screen.getByTestId('workout-detail-back-button')).toBeTruthy());
    await waitFor(() =>
      expect(screen.queryByTestId('workout-detail-loading')).toBeNull(),
    );
    expect(screen.queryByTestId('workout-detail-save-as-template-button')).toBeNull();
  });

  it('prefills the editor from the session and sends only targets on Save', async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ from_session: 'sess-1' });
    await renderScreen(<NewTemplateScreen />, 'template-name-input');

    expect(screen.getByTestId('template-name-input').props.value).toHaveLength(79);
    expect(screen.getByTestId('block-0-exercise-name')).toHaveTextContent('Bench Press');
    expect(screen.getByTestId('block-1-exercise-name')).toHaveTextContent('Outdoor Run');
    expect(screen.getByTestId('block-2-exercise-name')).toHaveTextContent('Bench Press');
    expect(screen.getByTestId('block-0-set-1-reps').props.value).toBe('4');
    expect(writes()).toHaveLength(0);

    fireEvent.press(screen.getByTestId('template-save-button'));
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith('/(app)/workouts/templates/tpl-new'),
    );

    const posts = writes();
    expect(posts).toHaveLength(1);
    expect(posts[0].path).toBe('/v1/workout-templates');
    const body = JSON.parse(posts[0].body) as WorkoutTemplateWriteRequest;
    expect(Array.from(body.name)).toHaveLength(79);
    expect(body.exercises).toEqual([
      {
        exercise_id: 'ex-bench',
        sets: [
          { target_reps_min: 5, target_reps_max: null },
          { target_reps_min: 4, target_reps_max: null },
        ],
      },
      {
        exercise_id: 'ex-run',
        sets: [{ target_duration_seconds: 1500, target_distance_km: 5 }],
      },
      { exercise_id: 'ex-bench', sets: [{ target_reps_min: 10, target_reps_max: null }] },
    ]);
    expect(posts[0].body).not.toMatch(/weight|rpe|notes|performed_at/);
  });

  it('shows a not-found state without Retry when the session is gone', async () => {
    sessionResponses = [
      makeJsonResponse(404, { error: { code: 'not_found', message: 'Session not found.' } }),
    ];
    (useLocalSearchParams as jest.Mock).mockReturnValue({ from_session: 'sess-1' });
    await renderScreen(<NewTemplateScreen />, 'template-editor-not-found');
    expect(screen.getByTestId('template-editor-not-found')).toHaveTextContent(/Session not found/);
    expect(screen.queryByTestId('template-editor-load-error-retry')).toBeNull();
    expect(screen.queryByTestId('template-name-input')).toBeNull();
    expect(writes()).toHaveLength(0);
  });

  it('shows a retryable error when the session cannot be loaded', async () => {
    sessionResponses = [makeJsonResponse(500, { error: { code: 'internal', message: 'Boom.' } })];
    (useLocalSearchParams as jest.Mock).mockReturnValue({ from_session: 'sess-1' });
    await renderScreen(<NewTemplateScreen />, 'template-editor-load-error');
    expect(screen.queryByTestId('template-name-input')).toBeNull();

    fireEvent.press(screen.getByTestId('template-editor-load-error-retry'));
    await waitFor(() => expect(screen.getByTestId('template-name-input')).toBeTruthy());
    expect(writes()).toHaveLength(0);
  });
});
