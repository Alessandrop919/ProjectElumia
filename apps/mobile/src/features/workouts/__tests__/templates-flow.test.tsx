import type {
  ExerciseResponse,
  MeResponse,
  WorkoutTemplateDetailResponse,
  WorkoutTemplateWriteRequest,
} from '@elumia/api-client';
import type { Session } from '@supabase/supabase-js';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useLocalSearchParams, useRouter, useSegments } from 'expo-router';
import type { ReactElement } from 'react';
import { BackHandler } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { PrecisionDock } from '@/app/(app)/_layout';
import EditTemplateScreen from '@/app/(app)/workouts/templates/[id]/edit';
import TemplateDetailScreen from '@/app/(app)/workouts/templates/[id]/index';
import NewTemplateScreen from '@/app/(app)/workouts/templates/new';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { findFreeCopyName } from '@/features/workouts/TemplateEditor';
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

function makeExercise(
  id: string,
  name: string,
  modality: 'strength' | 'cardio',
): ExerciseResponse {
  return {
    id,
    slug: id,
    name,
    modality,
    muscle_group: modality === 'cardio' ? 'cardio' : 'chest',
    equipment: modality === 'cardio' ? 'none' : 'barbell',
    is_custom: false,
    is_in_use: false,
    created_at: '2026-12-12T00:00:00Z',
    updated_at: '2026-12-12T00:00:00Z',
  };
}

const BENCH = makeExercise('ex-bench', 'Bench Press', 'strength');
const RUN = makeExercise('ex-run', 'Outdoor Run', 'cardio');

type TemplateSet = WorkoutTemplateDetailResponse['exercises'][number]['sets'][number];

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
  exercise: ExerciseResponse,
  sets: TemplateSet[],
): WorkoutTemplateDetailResponse['exercises'][number] {
  return {
    exercise_id: exercise.id,
    exercise_slug: exercise.slug,
    exercise_name: exercise.name,
    modality: exercise.modality,
    muscle_group: exercise.muscle_group,
    equipment: exercise.equipment,
    sets,
  };
}

function makeTemplate(
  overrides: Partial<WorkoutTemplateDetailResponse> = {},
): WorkoutTemplateDetailResponse {
  return {
    id: 'tpl-1',
    name: 'Push Day',
    created_at: '2026-12-15T00:00:00Z',
    updated_at: '2026-12-15T00:00:00Z',
    exercises: [
      makeBlock(BENCH, [makeSet({ target_reps_min: 8, target_reps_max: 12 })]),
      makeBlock(RUN, [makeSet({ target_duration_seconds: 1500, target_distance_km: 5.123 })]),
    ],
    ...overrides,
  };
}

function strengthSets(count: number): TemplateSet[] {
  return Array.from({ length: count }, () => makeSet({ target_reps_min: 5 }));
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

const conflict = makeJsonResponse(409, {
  error: { code: 'conflict', message: 'A template with this name already exists.' },
});

describe('Workout template editor and detail', () => {
  const originalFetch = globalThis.fetch;
  let unitSystem: 'metric' | 'imperial';
  let stored: WorkoutTemplateDetailResponse;
  let takenNames: string[];
  /** Answers for POST / PUT / DELETE, in order; a success once it runs out. */
  let writeResponses: (Response | Error | Promise<Response>)[];
  let writes: { method: string; path: string; body: WorkoutTemplateWriteRequest | undefined }[];
  let router: Record<'push' | 'replace' | 'back' | 'dismissTo' | 'canGoBack', jest.Mock>;
  let hardwareBack: (() => boolean) | null;

  beforeEach(() => {
    jest.clearAllMocks();
    unitSystem = 'metric';
    stored = makeTemplate();
    takenNames = ['Push Day'];
    writeResponses = [];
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
      if (path === '/v1/me') {
        return makeJsonResponse(200, makeMe(unitSystem));
      }
      if (path === '/v1/exercises') {
        return makeJsonResponse(200, [BENCH, RUN]);
      }
      if (request.method === 'GET') {
        return path === '/v1/workout-templates'
          ? makeJsonResponse(
              200,
              takenNames.map((name, index) => ({ id: `tpl-${index}`, name })),
            )
          : makeJsonResponse(200, stored);
      }
      const text = await request.clone().text();
      writes.push({
        method: request.method,
        path,
        body: text ? (JSON.parse(text) as WorkoutTemplateWriteRequest) : undefined,
      });
      const next = writeResponses.shift();
      if (next instanceof Error) {
        throw next;
      }
      if (next) {
        return next;
      }
      return request.method === 'DELETE'
        ? makeJsonResponse(204)
        : makeJsonResponse(request.method === 'POST' ? 201 : 200, {
            ...stored,
            id: 'tpl-saved',
          });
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

  async function addExercise(slug: string) {
    await press('template-add-exercise-button');
    await waitFor(() =>
      expect(screen.getByTestId(`exercise-picker-item-${slug}`)).toBeTruthy(),
    );
    await press(`exercise-picker-item-${slug}`);
  }

  async function renderEdit() {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ id: 'tpl-1' });
    await renderScreen(<EditTemplateScreen />, 'template-name-input');
  }

  it('creates a template: validation, copied targets, reorder, remove, then opens its detail', async () => {
    await renderScreen(<NewTemplateScreen />, 'template-name-input');

    await press('template-save-button');
    expect(screen.getByTestId('template-name-input-error')).toBeTruthy();
    expect(screen.getByTestId('template-blocks-error')).toBeTruthy();

    await addExercise('ex-bench');
    await addExercise('ex-run');
    await type('template-name-input', '  Leg Day  ');

    // A new set copies the target of the previous one.
    await type('block-0-set-0-reps', '8');
    await type('block-0-set-0-reps-max', '6');
    await press('block-0-add-set');
    expect(value('block-0-set-1-reps')).toBe('8');
    expect(value('block-0-set-1-reps-max')).toBe('6');

    // Maximum below minimum, and a cardio set without any target, are inline errors.
    await press('template-save-button');
    expect(screen.getByTestId('block-0-set-0-error')).toHaveTextContent(
      'Max reps cannot be lower than reps.',
    );
    expect(screen.getByTestId('block-1-set-0-error')).toHaveTextContent(
      'Enter a duration, a distance, or both.',
    );
    expect(writes).toHaveLength(0);

    // A fixed target is accepted with an empty MAX.
    await type('block-0-set-0-reps-max', '');
    await type('block-0-set-1-reps-max', '12');
    await type('block-1-set-0-distance', '5,25');

    await press('block-1-move-up');
    expect(screen.getByTestId('block-0-exercise-name')).toHaveTextContent('Outdoor Run');

    await press('block-1-set-0-remove');
    expect(value('block-1-set-0-reps-max')).toBe('12');
    expect(screen.queryByTestId('block-1-set-1-reps')).toBeNull();

    await press('template-save-button');
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith('/(app)/workouts/templates/tpl-saved'),
    );
    expect(writes).toEqual([
      {
        method: 'POST',
        path: '/v1/workout-templates',
        body: {
          name: 'Leg Day',
          exercises: [
            {
              exercise_id: 'ex-run',
              sets: [{ target_duration_seconds: null, target_distance_km: 5.25 }],
            },
            {
              exercise_id: 'ex-bench',
              sets: [{ target_reps_min: 8, target_reps_max: 12 }],
            },
          ],
        },
      },
    ]);
  });

  it('removes an exercise with targets only after confirmation', async () => {
    await renderEdit();

    await press('block-0-remove');
    await press('template-remove-exercise-cancel');
    expect(screen.getByTestId('block-0-exercise-name')).toHaveTextContent('Bench Press');

    await press('block-0-remove');
    await press('template-remove-exercise-confirm');
    expect(screen.getByTestId('block-0-exercise-name')).toHaveTextContent('Outdoor Run');
    expect(screen.queryByTestId('workout-block-1')).toBeNull();
  });

  it.each([
    ['409', conflict, 'A template with this name already exists.'],
    [
      '422',
      makeJsonResponse(422, {
        error: { code: 'validation_error', message: 'Request validation failed.' },
      }),
      'Request validation failed.',
    ],
    ['a network error', new TypeError('Network request failed'), 'Network request failed'],
  ])('preserves the form after %s', async (_label, response, message) => {
    writeResponses = [response];
    await renderEdit();
    await type('template-name-input', 'Renamed');
    await type('block-0-set-0-reps', '3');

    await press('template-save-button');

    await waitFor(() =>
      expect(screen.getByTestId('template-editor-error-banner-message')).toHaveTextContent(
        message,
      ),
    );
    expect(value('template-name-input')).toBe('Renamed');
    expect(value('block-0-set-0-reps')).toBe('3');
    expect(router.dismissTo).not.toHaveBeenCalled();
  });

  it('accepts 100 sets in an exercise and rejects 101', async () => {
    stored = makeTemplate({ exercises: [makeBlock(BENCH, strengthSets(100))] });
    writeResponses = [conflict];
    await renderEdit();

    await press('template-save-button');
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0].body?.exercises[0].sets).toHaveLength(100);

    await press('block-0-add-set');
    await press('template-save-button');
    expect(screen.getByTestId('block-0-error')).toHaveTextContent(
      'An exercise cannot exceed 100 sets.',
    );
    expect(writes).toHaveLength(1);
  });

  it('accepts 200 sets in total and rejects 201', async () => {
    stored = makeTemplate({
      exercises: [
        makeBlock(BENCH, strengthSets(100)),
        makeBlock(BENCH, strengthSets(99)),
        makeBlock(BENCH, strengthSets(1)),
      ],
    });
    writeResponses = [conflict];
    await renderEdit();

    await press('template-save-button');
    await waitFor(() => expect(writes).toHaveLength(1));

    await press('block-1-add-set');
    await press('template-save-button');
    expect(screen.getByTestId('template-blocks-error')).toHaveTextContent(
      'A template cannot exceed 200 total sets.',
    );
    expect(writes).toHaveLength(1);
  });

  it('sends the stored km of an untouched imperial distance and converts an edited one', async () => {
    unitSystem = 'imperial';
    writeResponses = [conflict];
    await renderEdit();
    expect(value('block-1-set-0-distance')).toBe('3.18');

    await press('template-save-button');
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]).toMatchObject({ method: 'PUT', path: '/v1/workout-templates/tpl-1' });
    expect(writes[0].body?.exercises[1].sets[0].target_distance_km).toBe(5.123);

    await type('block-1-set-0-distance', '2');
    await press('template-save-button');
    await waitFor(() =>
      expect(router.dismissTo).toHaveBeenCalledWith('/(app)/workouts/templates/tpl-1'),
    );
    expect(writes[1].body?.exercises[1].sets[0].target_distance_km).toBe(3.219);
  });

  it('duplicates under the first free name and sends nothing before Save', async () => {
    const longName = 'N'.repeat(80);
    stored = makeTemplate({ name: longName });
    takenNames = [longName, `${'n'.repeat(73)} (COPY)`];
    (useLocalSearchParams as jest.Mock).mockReturnValue({ from_template: 'tpl-1' });
    await renderScreen(<NewTemplateScreen />, 'template-name-input');

    const expected = `${'N'.repeat(71)} (copy 2)`;
    expect(value('template-name-input')).toBe(expected);
    expect(expected).toHaveLength(80);
    expect(value('block-0-set-0-reps-max')).toBe('12');
    expect(writes).toHaveLength(0);

    await press('template-save-button');
    await waitFor(() => expect(router.replace).toHaveBeenCalled());
    expect(writes[0]).toMatchObject({ method: 'POST', body: { name: expected } });
  });

  it('counts the copy name in code points and ignores case', () => {
    expect(findFreeCopyName('Legs', ['LEGS (Copy)'])).toBe('Legs (copy 2)');
    expect(findFreeCopyName('Legs', ['  Legs (copy) '])).toBe('Legs (copy 2)');
    expect(Array.from(findFreeCopyName('💪'.repeat(80), []))).toHaveLength(80);
  });

  it('guards unsaved changes on Back and Android hardware Back', async () => {
    await renderEdit();

    // Untouched: hardware Back is left to the navigator.
    expect(hardwareBack?.()).toBe(false);
    await press('template-editor-back-button');
    expect(router.back).toHaveBeenCalledTimes(1);

    await type('template-name-input', 'Changed');
    await act(async () => {
      expect(hardwareBack?.()).toBe(true);
    });
    await press('template-discard-changes-cancel');
    await press('template-editor-back-button');
    expect(router.back).toHaveBeenCalledTimes(1);
    await press('template-discard-changes-confirm');
    expect(router.back).toHaveBeenCalledTimes(2);
    expect(writes).toHaveLength(0);
  });

  it('shows the targets and offers Edit and Duplicate without writing', async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ id: 'tpl-1' });
    await renderScreen(<TemplateDetailScreen />, 'template-detail-name');

    expect(screen.getByTestId('template-detail-set-0-0')).toHaveTextContent(/8-12 reps/);
    expect(screen.getByTestId('template-detail-set-1-0')).toHaveTextContent(/25:00 · 5\.12 km/);

    await press('template-detail-edit-button');
    await press('template-detail-duplicate-button');
    expect(router.push.mock.calls).toEqual([
      ['/(app)/workouts/templates/tpl-1/edit'],
      ['/(app)/workouts/templates/new?from_template=tpl-1'],
    ]);
    expect(writes).toHaveLength(0);
  });

  it('deletes only after confirmation and returns to Templates', async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ id: 'tpl-1' });
    await renderScreen(<TemplateDetailScreen />, 'template-detail-name');

    await press('template-detail-delete-button');
    await press('template-delete-cancel');
    expect(writes).toHaveLength(0);

    await press('template-detail-delete-button');
    await press('template-delete-confirm');
    await waitFor(() =>
      expect(router.dismissTo).toHaveBeenCalledWith('/(app)/workouts?view=templates'),
    );
    expect(writes).toEqual([
      { method: 'DELETE', path: '/v1/workout-templates/tpl-1', body: undefined },
    ]);
  });

  it('reports a failed delete, stays on the detail, and deletes on a second try', async () => {
    writeResponses = [
      makeJsonResponse(500, {
        error: { code: 'internal_error', message: 'Something went wrong.' },
      }),
    ];
    (useLocalSearchParams as jest.Mock).mockReturnValue({ id: 'tpl-1' });
    await renderScreen(<TemplateDetailScreen />, 'template-detail-name');

    await press('template-detail-delete-button');
    await press('template-delete-confirm');
    await waitFor(() =>
      expect(screen.getByTestId('template-detail-delete-error-message')).toHaveTextContent(
        'Something went wrong.',
      ),
    );
    expect(router.dismissTo).not.toHaveBeenCalled();

    await press('template-detail-delete-button');
    await press('template-delete-confirm');
    await waitFor(() =>
      expect(router.dismissTo).toHaveBeenCalledWith('/(app)/workouts?view=templates'),
    );
    expect(writes.map((write) => write.method)).toEqual(['DELETE', 'DELETE']);
  });

  it('sends one write and swallows hardware Back while a save is in flight', async () => {
    let resolveWrite!: (response: Response) => void;
    // The fetch mock returns it from an async function, which waits for it.
    writeResponses = [
      new Promise<Response>((resolve) => {
        resolveWrite = resolve;
      }),
    ];
    (useLocalSearchParams as jest.Mock).mockReturnValue({ from_template: 'tpl-1' });
    await renderScreen(<NewTemplateScreen />, 'template-name-input');

    await press('template-save-button');
    await press('template-save-button');
    await waitFor(() => expect(writes).toHaveLength(1));
    // Untouched duplicate: only the pending save blocks Back.
    expect(hardwareBack?.()).toBe(true);

    await act(async () => {
      resolveWrite(makeJsonResponse(201, { ...stored, id: 'tpl-saved' }));
    });
    await waitFor(() => expect(router.replace).toHaveBeenCalledTimes(1));
    expect(writes).toHaveLength(1);
  });

  it('hides the dock on the template editor', async () => {
    (useSegments as jest.Mock).mockReturnValue(['(app)', 'workouts', 'templates', '[id]', 'edit']);
    const props = {
      state: { index: 0, routes: [{ key: 'home', name: 'home' }] },
      descriptors: {},
      insets: METRICS.insets,
    } as unknown as Parameters<typeof PrecisionDock>[0];

    await render(
      <ThemeProvider>
        <PrecisionDock {...props} />
      </ThemeProvider>,
    );

    expect(screen.queryByTestId('precision-dock')).toBeNull();
  });
});
