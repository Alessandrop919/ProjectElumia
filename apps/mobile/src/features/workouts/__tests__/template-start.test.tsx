import type {
  MeResponse,
  WorkoutSessionCreateRequest,
  WorkoutTemplateDetailResponse,
} from '@elumia/api-client';
import type { Session } from '@supabase/supabase-js';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useFocusEffect, useLocalSearchParams, useRouter, useSegments } from 'expo-router';
import { type ReactElement, useEffect } from 'react';
import { BackHandler } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import LiveWorkoutScreen from '@/app/(app)/workouts/live';
import NewWorkoutScreen from '@/app/(app)/workouts/new';
import StartTemplateScreen from '@/app/(app)/workouts/templates/[id]/start';
import TemplateDetailScreen from '@/app/(app)/workouts/templates/[id]/index';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { startLiveWorkout } from '@/features/workouts/live-workout';
import { liveWorkoutStore } from '@/features/workouts/live-workout-store';
import { TemplatesSection } from '@/features/workouts/TemplatesSection';
import { supabase } from '@/lib/supabase';
import { Dock } from '@/ui/shell/Dock';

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

function makeMe(unitSystem: 'metric' | 'imperial'): MeResponse {
  return {
    user_id: MOCK_SESSION.user.id,
    onboarding_state: 'completed',
    profile: {
      display_name: 'Ada Lovelace',
      locale: 'en-US',
      timezone: 'UTC',
      unit_system: unitSystem,
      avatar_url: 'https://api.dicebear.com/9.x/bottts-neutral/png?seed=ada&size=128',
      theme_mode: 'dark',
      dark_theme: 'umbra',
      light_theme: 'aphelion',
      created_at: '2026-12-12T00:00:00Z',
      updated_at: '2026-12-12T00:00:00Z',
    },
  };
}

type TemplateBlock = WorkoutTemplateDetailResponse['exercises'][number];
type TemplateSet = TemplateBlock['sets'][number];

function makeSet(target: Partial<TemplateSet>): TemplateSet {
  return {
    target_reps_min: null,
    target_reps_max: null,
    target_duration_seconds: null,
    target_distance_km: null,
    suggested_weight_kg: null,
    ...target,
  };
}

function makeBlock(
  id: string,
  name: string,
  modality: 'strength' | 'cardio',
  equipment: TemplateBlock['equipment'],
  sets: TemplateSet[],
): TemplateBlock {
  return {
    exercise_id: id,
    exercise_slug: id,
    exercise_name: name,
    modality,
    muscle_group: modality === 'cardio' ? 'cardio' : 'chest',
    equipment,
    sets,
  };
}

function makeTemplate(): WorkoutTemplateDetailResponse {
  return {
    id: 'tpl-1',
    name: 'Push Day',
    created_at: '2026-12-15T00:00:00Z',
    updated_at: '2026-12-15T00:00:00Z',
    exercises: [
      makeBlock('ex-bench', 'Bench Press', 'strength', 'barbell', [
        makeSet({ target_reps_min: 8, target_reps_max: 12, suggested_weight_kg: 100 }),
        makeSet({ target_reps_min: 5 }),
        makeSet({ target_reps_min: 5, suggested_weight_kg: 0 }),
      ]),
      makeBlock('ex-pushup', 'Push-up', 'strength', 'bodyweight', [
        makeSet({ target_reps_min: 10 }),
      ]),
      makeBlock('ex-run', 'Outdoor Run', 'cardio', 'none', [
        makeSet({ target_duration_seconds: 1500, target_distance_km: 5.123 }),
      ]),
    ],
  };
}

function makeJsonResponse(status: number, body?: unknown): Response {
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

describe('Start a template as a live workout', () => {
  const originalFetch = globalThis.fetch;
  let unitSystem: 'metric' | 'imperial';
  let templateResponses: Response[];
  let writes: { method: string; path: string; body: WorkoutSessionCreateRequest }[];
  let router: Record<'push' | 'replace' | 'back' | 'dismissTo' | 'canGoBack', jest.Mock>;
  let hardwareBack: (() => boolean) | null;

  beforeEach(() => {
    jest.clearAllMocks();
    liveWorkoutStore.clear();
    (useFocusEffect as jest.Mock).mockImplementation((effect: () => void) =>
      useEffect(effect, [effect]),
    );
    unitSystem = 'metric';
    templateResponses = [];
    writes = [];
    hardwareBack = null;

    jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, listener) => {
      hardwareBack = listener as () => boolean;
      return { remove: jest.fn() };
    });

    router = {
      push: jest.fn(),
      replace: jest.fn(),
      back: jest.fn(),
      dismissTo: jest.fn(),
      canGoBack: jest.fn(() => true),
    };
    (useRouter as jest.Mock).mockReturnValue(router);
    (useLocalSearchParams as jest.Mock).mockReturnValue({ id: 'tpl-1' });
    (useSegments as jest.Mock).mockReturnValue(['(app)', 'workouts']);
    (supabase.auth.getSession as jest.Mock).mockResolvedValue({
      data: { session: MOCK_SESSION },
      error: null,
    });
    (supabase.auth.onAuthStateChange as jest.Mock).mockImplementation(() => ({
      data: { subscription: { unsubscribe: jest.fn() } },
    }));

    globalThis.fetch = jest.fn(async (request: Request) => {
      const path = new URL(request.url).pathname;
      if (path === '/v1/me') {
        return makeJsonResponse(200, makeMe(unitSystem));
      }
      if (path === '/v1/workout-templates') {
        return makeJsonResponse(200, [
          {
            id: 'tpl-1',
            name: 'Push Day',
            set_count: 1,
            last_used_at: null,
            exercises: [],
          },
        ]);
      }
      if (path.startsWith('/v1/workout-templates/') && request.method === 'GET') {
        return templateResponses.shift() ?? makeJsonResponse(200, makeTemplate());
      }
      if (path === '/v1/exercises') {
        return makeJsonResponse(200, [
          {
            id: 'ex-curl',
            slug: 'ex-curl',
            name: 'Cable Curl',
            modality: 'strength',
            muscle_group: 'arms',
            equipment: 'cable',
            is_custom: false,
            is_in_use: false,
            created_at: '2026-12-12T00:00:00Z',
            updated_at: '2026-12-12T00:00:00Z',
          },
        ]);
      }
      const text = await request.clone().text();
      writes.push({
        method: request.method,
        path,
        body: JSON.parse(text) as WorkoutSessionCreateRequest,
      });
      return makeJsonResponse(201, { id: 'sess-new' });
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

  const press = (testID: string) => fireEvent.press(screen.getByTestId(testID));
  const type = (testID: string, text: string) =>
    fireEvent.changeText(screen.getByTestId(testID), text);
  const value = (testID: string) => screen.getByTestId(testID).props.value;
  const nonGetCalls = () =>
    (globalThis.fetch as jest.Mock).mock.calls.filter(
      ([request]) => (request as Request).method !== 'GET',
    );

  const LIVE = '/(app)/workouts/live';
  const USER = MOCK_SESSION.user.id;
  const stored = () => liveWorkoutStore.load(USER);
  const templateReads = () =>
    (globalThis.fetch as jest.Mock).mock.calls.filter(
      ([request]) => new URL((request as Request).url).pathname === '/v1/workout-templates/tpl-1',
    );
  const otherWorkout = () => startLiveWorkout({ unitSystem: 'metric' }, 1000);

  const tree = (element: ReactElement) => (
    <SafeAreaProvider initialMetrics={METRICS}>
      <ThemeProvider>
        <AuthProvider>{element}</AuthProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );

  /** Starts from the route, then shows the live workout it moved to. */
  async function startTemplate() {
    const start = await render(tree(<StartTemplateScreen />));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith(LIVE));
    await start.unmount();
    await renderScreen(<LiveWorkoutScreen />, 'workout-title-input');
  }

  /** Completes every set of the five-set template, filling the repetitions it leaves open. */
  async function completeAll() {
    await press('block-1-toggle');
    await type('block-0-set-0-reps', '8');
    await type('block-0-set-1-reps', '5');
    await type('block-0-set-2-reps', '5');
    await type('block-1-set-0-reps', '10');
    for (const id of ['0-set-0', '0-set-1', '0-set-2', '1-set-0', '2-set-0']) {
      await press(`block-${id}-check`);
    }
  }

  it('starts when the template has loaded, at that time, and writes nothing', async () => {
    jest.spyOn(Date, 'now').mockReturnValue(Date.UTC(2026, 11, 27, 10, 0));
    await startTemplate();

    expect(router.replace).toHaveBeenCalledTimes(1);
    expect(stored()).toMatchObject({
      templateId: 'tpl-1',
      startedAt: Date.UTC(2026, 11, 27, 10, 0),
      unitSystem: 'metric',
    });
    expect(screen.getByTestId('live-workout-elapsed')).toHaveTextContent('00:00');
    expect(value('workout-title-input')).toBe('Push Day');
    expect(nonGetCalls()).toHaveLength(0);

    const reps = screen.getByTestId('block-0-set-0-reps');
    expect(reps.props.value).toBe('');
    expect(reps.props.placeholder).toBe('8-12');
    expect(reps.props.accessibilityLabel).toBe('Bench Press set 1 reps, target 8-12');
    expect(screen.getByTestId('block-0-set-1-reps').props.placeholder).toBe('5');
    expect(value('block-0-set-0-weight')).toBe('100');
    await press('block-2-toggle');
    expect(value('block-2-set-0-duration')).toBe('25:00');

    // Nothing is lost by leaving, so there is nothing to confirm.
    await press('live-workout-back-button');
    expect(router.back).toHaveBeenCalled();
    expect(screen.queryByTestId('live-workout-discard-confirm')).toBeNull();
  });

  it('returns to the workout in progress without loading the template', async () => {
    liveWorkoutStore.start(USER, otherWorkout());

    await render(tree(<StartTemplateScreen />));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith(LIVE));
    await act(async () => {});

    expect(templateReads()).toHaveLength(0);
    expect(stored()).toMatchObject({ templateId: null, startedAt: 1000 });
  });

  it('keeps a workout that was started while the template was loading', async () => {
    let finish: (response: Response) => void = () => {};
    templateResponses = [new Promise<Response>((resolve) => (finish = resolve)) as never];
    await render(tree(<StartTemplateScreen />));
    await waitFor(() => expect(templateReads()).toHaveLength(1));

    await act(async () => {
      liveWorkoutStore.start(USER, otherWorkout());
      finish(makeJsonResponse(200, makeTemplate()));
    });

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith(LIVE));
    expect(stored()).toMatchObject({ templateId: null, startedAt: 1000 });
  });

  it('replaces nothing when the template loads after the screen lost focus', async () => {
    let focused = true;
    let effect: () => void = () => {};
    (useFocusEffect as jest.Mock).mockImplementation((next: () => void) => {
      effect = () => void next();
      useEffect(() => {
        if (focused) next();
      }, [next]);
    });
    let finish: (response: Response) => void = () => {};
    templateResponses = [new Promise<Response>((resolve) => (finish = resolve)) as never];
    await render(tree(<StartTemplateScreen />));
    await waitFor(() => expect(templateReads()).toHaveLength(1));

    focused = false;
    await act(async () => finish(makeJsonResponse(200, makeTemplate())));
    expect(router.replace).not.toHaveBeenCalled();
    expect(stored()).toBeNull();

    await act(async () => effect());
    expect(router.replace).toHaveBeenCalledWith(LIVE);
    expect(stored()).toMatchObject({ templateId: 'tpl-1' });
  });

  it('still asks before + Log Workout discards an edited form', async () => {
    await renderScreen(<NewWorkoutScreen />, 'workout-title-input');
    expect(hardwareBack?.()).toBe(false);
    await type('workout-title-input', 'Legs');

    let handled: boolean | undefined;
    await act(async () => {
      handled = hardwareBack?.();
    });
    expect(handled).toBe(true);
    expect(router.back).not.toHaveBeenCalled();
  });

  it('keeps a set open while its repetitions or duration are empty', async () => {
    await startTemplate();
    await press('block-2-toggle');
    await type('block-2-set-0-duration', '');

    await press('block-0-set-0-check');
    await press('block-2-set-0-check');

    expect(screen.getByTestId('block-0-set-0-error')).toBeTruthy();
    expect(screen.getByTestId('block-2-set-0-error')).toBeTruthy();
    expect(stored()?.completedSetIds).toEqual([]);
    expect(screen.getByTestId('live-workout-finish-button')).toBeDisabled();
    expect(writes).toHaveLength(0);
  });

  it('sends the original kg and km for untouched fields and the origin template', async () => {
    unitSystem = 'imperial';
    await startTemplate();
    // 100 kg is shown as 220.5 lb, which would convert back to 100.02 kg.
    expect(value('block-0-set-0-weight')).toBe('220.5');
    await press('block-2-toggle');
    expect(value('block-2-set-0-distance')).toBe('3.18');

    await completeAll();
    await press('live-workout-finish-button');

    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith('/(app)/workouts/sess-new?saved=1'),
    );
    expect(writes).toHaveLength(1);
    expect(writes[0].method).toBe('POST');
    expect(writes[0].body.template_id).toBe('tpl-1');
    expect(writes[0].body.title).toBe('Push Day');
    expect(writes[0].body.sets).toEqual([
      expect.objectContaining({ exercise_id: 'ex-bench', reps: 8, weight_kg: 100 }),
      expect.objectContaining({ exercise_id: 'ex-bench', reps: 5, weight_kg: null }),
      expect.objectContaining({ exercise_id: 'ex-bench', reps: 5, weight_kg: 0 }),
      expect.objectContaining({ exercise_id: 'ex-pushup', reps: 10, weight_kg: null }),
      expect.objectContaining({
        exercise_id: 'ex-run',
        duration_seconds: 1500,
        distance_km: 5.123,
      }),
    ]);
  });

  it('keeps the original kg and the hint on a set cloned from an untouched suggestion', async () => {
    unitSystem = 'imperial';
    await startTemplate();
    expect(value('block-0-set-0-weight')).toBe('220.5');

    // Leave the 100 kg row as the last one, so that + Add Set clones it.
    await press('block-0-set-2-remove');
    await press('block-0-set-1-remove');
    await press('block-0-add-set');
    expect(value('block-0-set-1-weight')).toBe('220.5');
    expect(screen.getByTestId('block-0-set-1-reps').props.placeholder).toBe('8-12');

    await type('block-0-set-0-reps', '8');
    await type('block-0-set-1-reps', '8');
    await press('block-0-set-0-check');
    await press('block-0-set-1-check');
    await press('live-workout-finish-button');

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0].body.sets).toEqual([
      expect.objectContaining({ set_number: 1, weight_kg: 100 }),
      expect.objectContaining({ set_number: 2, weight_kg: 100 }),
    ]);
  });

  it('warns about a missing weight without blocking the save', async () => {
    await startTemplate();

    expect(screen.queryByTestId('block-0-set-0-weight-warning')).toBeNull();
    expect(screen.getByTestId('block-0-set-1-weight-warning')).toHaveTextContent(
      'Weight not entered',
    );
    // A zero suggestion counts as missing; bodyweight and cardio never warn.
    expect(screen.getByTestId('block-0-set-2-weight-warning')).toBeTruthy();
    await press('block-1-toggle');
    await press('block-2-toggle');
    expect(screen.queryByTestId('block-1-set-0-weight-warning')).toBeNull();
    expect(screen.queryByTestId('block-2-set-0-weight-warning')).toBeNull();

    await type('block-0-set-1-weight', '60');
    expect(screen.queryByTestId('block-0-set-1-weight-warning')).toBeNull();
    await type('block-0-set-1-weight', '0');
    expect(screen.getByTestId('block-0-set-1-weight-warning')).toBeTruthy();

    // Exercises added after starting are covered too.
    await press('workout-add-exercise-button');
    await waitFor(() => expect(screen.getByTestId('exercise-picker-item-ex-curl')).toBeTruthy());
    await press('exercise-picker-item-ex-curl');
    expect(screen.getByTestId('block-3-set-0-weight-warning')).toBeTruthy();

    await type('block-0-set-1-reps', '5');
    await press('block-0-set-1-check');
    await press('live-workout-finish-button');
    await waitFor(() => expect(writes).toHaveLength(1));
  });

  it('shows retry and not-found states, then starts the workout', async () => {
    templateResponses = [
      makeJsonResponse(500, { error: { code: 'internal', message: 'Boom.' } }),
    ];
    await renderScreen(<StartTemplateScreen />, 'template-start-load-error');

    await act(async () => {
      fireEvent.press(screen.getByTestId('template-start-load-error-retry'));
    });
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith(LIVE));
    expect(stored()).toMatchObject({ templateId: 'tpl-1' });
  });

  it('shows not-found for a missing template', async () => {
    templateResponses = [
      makeJsonResponse(404, { error: { code: 'not_found', message: 'Not found.' } }),
    ];
    await renderScreen(<StartTemplateScreen />, 'template-start-not-found');
    expect(router.replace).not.toHaveBeenCalled();
    expect(stored()).toBeNull();
  });

  it('keeps + Log Workout empty', async () => {
    await renderScreen(<NewWorkoutScreen />, 'workout-title-input');

    expect(value('workout-title-input')).toBe('');
    expect(screen.getByTestId('workout-empty-blocks-card')).toBeTruthy();
    expect(screen.queryByTestId('block-0-set-0-weight-warning')).toBeNull();
  });

  it('starts from the detail and from the list', async () => {
    await renderScreen(<TemplateDetailScreen />, 'template-detail-name');
    await press('template-detail-start-button');
    expect(router.push).toHaveBeenCalledWith('/(app)/workouts/templates/tpl-1/start');
  });

  it('starts from a template card', async () => {
    await renderScreen(<TemplatesSection />, 'template-start-tpl-1');
    await press('template-start-tpl-1');
    expect(router.push).toHaveBeenCalledWith('/(app)/workouts/templates/tpl-1/start');
  });

  it('hides the dock on the start leaf', async () => {
    (useSegments as jest.Mock).mockReturnValue(['(app)', 'workouts', 'templates', '[id]', 'start']);
    const props = {
      state: { index: 0, routes: [{ key: 'home', name: 'home' }] },
      descriptors: {},
      insets: METRICS.insets,
    } as unknown as Parameters<typeof Dock>[0];

    await render(
      <ThemeProvider>
        <Dock {...props} onQuickLog={() => {}} />
      </ThemeProvider>,
    );

    expect(screen.queryByTestId('precision-dock')).toBeNull();
  });
});
