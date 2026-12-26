import type {
  ExerciseResponse,
  MeResponse,
  ActivityHistoryListResponse,
  WorkoutSessionSummaryResponse,
} from '@elumia/api-client';
import type { Session } from '@supabase/supabase-js';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { type ReactNode, useEffect } from 'react';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import ExerciseCatalogScreen from '@/app/(app)/workouts/exercises';
import WorkoutHistoryScreen from '@/app/(app)/workouts/index';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { ThemeProvider } from '@/features/theme/ThemeProvider';
import {
  ExercisePickerModal,
  getMuscleGroupColor,
  MUSCLE_GROUP_SECTIONS,
} from '@/features/workouts/ExercisePickerModal';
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

function makeSession(id: string, title: string): WorkoutSessionSummaryResponse {
  return {
    id,
    title,
    performed_at: '2026-12-15T14:30:00Z',
    duration_seconds: 2700,
    set_count: 2,
    exercise_count: 1,
    modalities: ['strength'],
    total_volume_kg: 1280,
    total_distance_km: 0,
    pr_count: 1,
    created_at: '2026-12-15T14:30:00Z',
    updated_at: '2026-12-15T14:30:00Z',
    exercises: [
      {
        exercise_id: 'ex-bench',
        exercise_slug: 'barbell-bench-press',
        exercise_name: 'Barbell Bench Press',
        modality: 'strength',
        muscle_group: 'chest',
        equipment: 'barbell',
        entry_order: 0,
        set_count: 2,
        min_reps: 8,
        max_reps: 10,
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
          {
            set_number: 2,
            reps: 10,
            weight_kg: 64,
            duration_seconds: null,
            distance_km: null,
            is_pr: false,
          },
        ],
      },
    ],
  };
}

function makeList(
  items: WorkoutSessionSummaryResponse[],
  hasMore = false,
): ActivityHistoryListResponse {
  return {
    items: items.map((workout) => ({ kind: 'workout' as const, workout })),
    total: items.length,
    limit: 20,
    offset: 0,
    has_more: hasMore,
  };
}

function makeExercise(overrides: Partial<ExerciseResponse>): ExerciseResponse {
  return {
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
    ...overrides,
  };
}

function muscleGroupCatalog(): ExerciseResponse[] {
  const standard = (id: string, name: string, muscle_group: ExerciseResponse['muscle_group']) =>
    makeExercise({ id, name, muscle_group, is_custom: false });
  return [
    standard('bench', 'Bench Press', 'chest'),
    standard('fly', 'Cable Fly', 'chest'),
    standard('row', 'Barbell Row', 'back'),
    makeExercise({ id: 'mine', name: 'My Press', muscle_group: 'chest' }),
  ];
}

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

function apiError(status: number, message: string): Response {
  return json(status, { error: { code: 'conflict', message, details: null } });
}

interface ApiCall {
  method: string;
  path: string;
  query: URLSearchParams;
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

describe('Workout history and exercise catalog', () => {
  const originalFetch = globalThis.fetch;
  let calls: ApiCall[];
  let push: jest.Mock;

  function mockApi(handler: (call: ApiCall) => Response | Promise<Response>) {
    globalThis.fetch = jest.fn(async (input: string | Request, init?: RequestInit) => {
      const request = typeof input === 'string' ? null : input;
      const url = new URL(request ? request.url : (input as string));
      const call = {
        method: (request?.method ?? init?.method ?? 'GET').toUpperCase(),
        path: url.pathname,
        query: url.searchParams,
      };
      if (call.path === '/v1/me') {
        return json(200, ME);
      }
      calls.push(call);
      return handler(call);
    }) as unknown as typeof fetch;
  }

  beforeEach(() => {
    jest.clearAllMocks();
    calls = [];
    push = jest.fn();
    (useRouter as jest.Mock).mockReturnValue({
      push,
      replace: jest.fn(),
      back: jest.fn(),
      canGoBack: () => true,
    });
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

  async function renderScreen(element: ReactNode) {
    await render(<Providers>{element}</Providers>);
  }

  it('filters server-side, paginates with Load more, and separates empty history from empty filter', async () => {
    mockApi(({ query }) => {
      if (query.get('session_type') === 'cardio') {
        return json(200, makeList([]));
      }
      return query.get('offset') === '0'
        ? json(200, makeList([makeSession('s1', 'Push Day')], true))
        : json(200, makeList([makeSession('s2', 'Pull Day')]));
    });
    await renderScreen(<WorkoutHistoryScreen />);

    await waitFor(() => expect(screen.getByTestId('history-session-s1')).toBeTruthy());
    expect(calls[0].query.get('session_type')).toBe('all');
    expect(calls[0].query.get('limit')).toBe('20');
    expect(screen.getByTestId('history-pr-s1-text').props.children).toBe('[pr: ★ 1]');
    expect(screen.getByText('2 sets · 8–10 reps')).toBeTruthy();
    expect(screen.getByTestId('history-chart-s1')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('history-load-more'));
    await waitFor(() => expect(screen.getByTestId('history-session-s2')).toBeTruthy());
    expect(screen.getByTestId('history-session-s1')).toBeTruthy();
    expect(calls[calls.length - 1].query.get('offset')).toBe('1');
    expect(screen.queryByTestId('history-load-more')).toBeNull();

    await fireEvent.press(screen.getByTestId('history-filter-cardio'));
    await waitFor(() => expect(screen.getByTestId('history-empty-filter')).toBeTruthy());
    expect(screen.queryByTestId('history-empty')).toBeNull();

    await fireEvent.press(screen.getByTestId('history-reset-filter'));
    await waitFor(() => expect(screen.getByTestId('history-session-s1')).toBeTruthy());
  });

  it('shows the no-workouts state and a retryable error', async () => {
    let attempts = 0;
    mockApi(() => {
      attempts += 1;
      return attempts === 1 ? apiError(503, 'Log offline.') : json(200, makeList([]));
    });
    await renderScreen(<WorkoutHistoryScreen />);

    await waitFor(() => expect(screen.getByTestId('history-load-error')).toBeTruthy());
    expect(screen.queryByTestId('history-empty')).toBeNull();

    await fireEvent.press(screen.getByTestId('history-load-error-retry'));
    await waitFor(() => expect(screen.getByTestId('history-empty')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('history-empty-log-button'));
    expect(push).toHaveBeenCalledWith('/(app)/workouts/new');
  });

  it('duplicates once while in flight and opens the clone in edit mode', async () => {
    let resolveClone!: (response: Response) => void;
    mockApi(({ method }) =>
      method === 'POST'
        ? new Promise<Response>((resolve) => {
            resolveClone = resolve;
          })
        : json(200, makeList([makeSession('s1', 'Push Day'), makeSession('s2', 'Pull Day')])),
    );
    await renderScreen(<WorkoutHistoryScreen />);
    await waitFor(() => expect(screen.getByTestId('history-duplicate-s1')).toBeTruthy());

    await fireEvent.press(screen.getByTestId('history-duplicate-s1'));
    await fireEvent.press(screen.getByTestId('history-duplicate-s1'));
    await fireEvent.press(screen.getByTestId('history-duplicate-s2'));
    // A filter change while the request is pending must not free the lock.
    await fireEvent.press(screen.getByTestId('history-filter-strength'));
    await waitFor(() => expect(screen.getByTestId('history-duplicate-s2')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('history-duplicate-s2'));
    await waitFor(() => expect(calls.filter((c) => c.method === 'POST')).toHaveLength(1));
    expect(calls.find((c) => c.method === 'POST')?.path).toBe('/v1/workouts/s1/duplicate');

    resolveClone(json(201, { id: 'clone-1' }));
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith('/(app)/workouts/clone-1?mode=edit'),
    );
  });

  it('pins custom exercises, locks in-use ones, and creates, edits, and deletes', async () => {
    const free = makeExercise({});
    const used = makeExercise({ id: 'ex-used', name: 'Used Press', is_in_use: true });
    const standard = makeExercise({
      id: 'ex-bench',
      slug: 'barbell-bench-press',
      name: 'Barbell Bench Press',
      muscle_group: 'chest',
      is_custom: false,
    });
    mockApi(({ method }) => {
      if (method === 'POST') return json(201, free);
      if (method === 'PUT') return json(200, used);
      if (method === 'DELETE') return json(204);
      return json(200, [standard, free, used]);
    });
    await renderScreen(<ExerciseCatalogScreen />);

    await waitFor(() => expect(screen.getByTestId('catalog-section-custom')).toBeTruthy());
    const sections = screen.getAllByTestId(/^catalog-section-/);
    expect(sections.map((node) => node.props.testID)).toEqual([
      'catalog-section-custom',
      'catalog-section-chest',
    ]);
    expect(screen.queryByTestId('catalog-edit-ex-bench')).toBeNull();
    expect(screen.getByTestId('catalog-in-use-ex-used')).toBeTruthy();
    expect(screen.getByTestId('catalog-delete-ex-used')).toBeDisabled();

    await fireEvent.press(screen.getByTestId('catalog-edit-ex-used'));
    expect(screen.getByTestId('exercise-form-modality-cardio')).toBeDisabled();
    await fireEvent.press(screen.getByTestId('exercise-form-submit'));
    await waitFor(() => expect(screen.queryByTestId('exercise-form')).toBeNull());
    expect(calls.some((c) => c.method === 'PUT' && c.path === '/v1/exercises/ex-used')).toBe(true);

    await fireEvent.press(screen.getByTestId('catalog-add-button'));
    await fireEvent.press(screen.getByTestId('exercise-form-submit'));
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
    await fireEvent.changeText(screen.getByTestId('exercise-form-name'), 'Sled Push');
    await fireEvent.press(screen.getByTestId('exercise-form-submit'));
    await waitFor(() => expect(screen.queryByTestId('exercise-form')).toBeNull());
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(1);

    await fireEvent.press(screen.getByTestId('catalog-delete-ex-custom'));
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
    await fireEvent.press(screen.getByTestId('exercise-delete-confirm'));
    await waitFor(() =>
      expect(
        calls.some((c) => c.method === 'DELETE' && c.path === '/v1/exercises/ex-custom'),
      ).toBe(true),
    );
  });

  it('keeps the saved group and equipment when modality is toggled back', async () => {
    let body: unknown;
    mockApi(({ method }) => json(200, method === 'PUT' ? makeExercise({}) : [makeExercise({})]));
    const respond = globalThis.fetch;
    globalThis.fetch = jest.fn(async (input: string | Request, init?: RequestInit) => {
      if (typeof input !== 'string' && input.method === 'PUT') {
        body = JSON.parse(await input.clone().text());
      }
      return respond(input, init);
    }) as unknown as typeof fetch;
    await renderScreen(<ExerciseCatalogScreen />);
    await waitFor(() => expect(screen.getByTestId('catalog-edit-ex-custom')).toBeTruthy());

    await fireEvent.press(screen.getByTestId('catalog-edit-ex-custom'));
    await fireEvent.press(screen.getByTestId('exercise-form-modality-cardio'));
    await fireEvent.press(screen.getByTestId('exercise-form-modality-strength'));
    await fireEvent.press(screen.getByTestId('exercise-form-submit'));

    await waitFor(() =>
      expect(body).toMatchObject({ muscle_group: 'legs', equipment: 'barbell' }),
    );
  });

  describe('returning to History', () => {
    let focus: { run: () => void; blur: () => void };
    let mountOnlyFocus: ((effect: () => void) => void) | undefined;

    afterEach(() => {
      (useFocusEffect as jest.Mock).mockImplementation(mountOnlyFocus!);
    });

    beforeEach(() => {
      mountOnlyFocus = (useFocusEffect as jest.Mock).getMockImplementation();
      (useFocusEffect as jest.Mock).mockImplementation(
        (effect: () => void | (() => void)) =>
          useEffect(() => {
            let cleanup = effect();
            focus = {
              run: () => {
                cleanup = effect();
              },
              blur: () => cleanup?.(),
            };
            return () => cleanup?.();
          }, [effect]),
      );
    });

    async function refocus() {
      await act(async () => {
        focus.blur();
        focus.run();
      });
    }

    const listCalls = () => calls.filter((call) => call.method === 'GET');
    const sessionsFrom = (offset: number, count: number) =>
      Array.from({ length: count }, (_, i) => makeSession(`s${offset + i}`, `Day ${offset + i}`));

    /** Serves `total` sessions; `gate` holds back or fails chosen requests. */
    function serve(total: number, gate?: (call: ApiCall) => Promise<Response> | undefined) {
      mockApi((call) => {
        const held = gate?.(call);
        if (held) return held;
        const offset = Number(call.query.get('offset'));
        const limit = Number(call.query.get('limit'));
        const count = Math.max(0, Math.min(limit, total - offset));
        return json(200, makeList(sessionsFrom(offset, count), offset + count < total));
      });
    }

    async function renderHistory() {
      await renderScreen(<WorkoutHistoryScreen />);
      await waitFor(() => expect(screen.getByTestId('history-session-s0')).toBeTruthy());
    }

    async function loadMore() {
      const before = screen.queryAllByTestId(/^history-open-/).length;
      await fireEvent.press(screen.getByTestId('history-load-more'));
      await waitFor(() =>
        expect(screen.queryAllByTestId(/^history-open-/).length).toBeGreaterThan(before),
      );
    }

    it('blocks Load more while the refresh is pending', async () => {
      let hold = false;
      let release!: () => void;
      serve(30, () => {
        if (!hold) return undefined;
        hold = false;
        return new Promise<Response>((resolve) => {
          release = () => resolve(json(200, makeList(sessionsFrom(100, 20), true)));
        });
      });
      await renderHistory();

      hold = true;
      await refocus();
      await fireEvent.press(screen.getByTestId('history-load-more'));
      expect(listCalls()).toHaveLength(2);

      await act(async () => release());
      await waitFor(() => expect(screen.getByTestId('history-session-s100')).toBeTruthy());
      expect(screen.queryByTestId('history-session-s0')).toBeNull();
    });

    it('retries a failed Load more at its offset, but not while a refresh is pending', async () => {
      let failMore = true;
      let hold = false;
      serve(30, ({ query }) => {
        if (query.get('offset') !== '0' && failMore) {
          failMore = false;
          return Promise.resolve(apiError(503, 'Log offline.'));
        }
        return hold ? new Promise<Response>(() => {}) : undefined;
      });
      await renderHistory();

      await fireEvent.press(screen.getByTestId('history-load-more'));
      await waitFor(() => expect(screen.getByTestId('history-more-error')).toBeTruthy());

      hold = true;
      await refocus();
      const pending = listCalls().length;
      await fireEvent.press(screen.getByTestId('history-more-error-retry'));
      expect(listCalls()).toHaveLength(pending);
      expect(screen.getByTestId('history-more-error')).toBeTruthy();

      hold = false;
      await refocus();
      await waitFor(() => expect(screen.queryByTestId('history-more-error')).toBeNull());
      await loadMore();
      expect(listCalls().at(-1)?.query.get('offset')).toBe('20');
    });

    it('keeps the loaded pages on refocus', async () => {
      serve(30);
      await renderHistory();
      await loadMore();

      await refocus();
      await waitFor(() => expect(listCalls().at(-1)?.query.get('limit')).toBe('30'));
      expect(screen.getByTestId('history-session-s29')).toBeTruthy();
    });

    it('keeps more than one server page of loaded sessions on refocus', async () => {
      serve(130);
      await renderHistory();
      for (let page = 0; page < 5; page += 1) {
        await loadMore();
      }

      const before = listCalls().length;
      await refocus();
      await waitFor(() => expect(listCalls()).toHaveLength(before + 2));
      expect(
        listCalls()
          .slice(before)
          .map((call) => [call.query.get('offset'), call.query.get('limit')]),
      ).toEqual([
        ['0', '100'],
        ['100', '20'],
      ]);
      await waitFor(() => expect(screen.getByTestId('history-session-s119')).toBeTruthy());
    });

    it('keeps the loaded pages when a failed refresh is retried', async () => {
      let fail = false;
      serve(30, () => {
        if (!fail) return undefined;
        fail = false;
        return Promise.resolve(apiError(503, 'Log offline.'));
      });
      await renderHistory();
      await loadMore();

      fail = true;
      await refocus();
      await waitFor(() => expect(screen.getByTestId('history-load-error')).toBeTruthy());
      await fireEvent.press(screen.getByTestId('history-load-error-retry'));
      await waitFor(() => expect(screen.queryByTestId('history-load-error')).toBeNull());
      expect(listCalls().at(-1)?.query.get('limit')).toBe('30');
      expect(screen.getByTestId('history-session-s29')).toBeTruthy();
    });

    it('releases the duplicate lock on refocus and after a failure', async () => {
      let posts = 0;
      mockApi(({ method }) => {
        if (method !== 'POST') return json(200, makeList([makeSession('s0', 'Day 0')]));
        posts += 1;
        return posts === 1 ? apiError(503, 'Log offline.') : json(201, { id: `clone-${posts}` });
      });
      await renderHistory();

      await fireEvent.press(screen.getByTestId('history-duplicate-s0'));
      await waitFor(() => expect(screen.getByTestId('history-duplicate-error-s0')).toBeTruthy());
      await fireEvent.press(screen.getByTestId('history-duplicate-s0'));
      await waitFor(() => expect(push).toHaveBeenCalledTimes(1));
      await fireEvent.press(screen.getByTestId('history-duplicate-s0'));
      expect(posts).toBe(2);

      await refocus();
      await fireEvent.press(screen.getByTestId('history-duplicate-s0'));
      await waitFor(() => expect(push).toHaveBeenCalledTimes(2));
    });

    it('does not open a late duplicate over another screen', async () => {
      let resolveClone!: (response: Response) => void;
      mockApi(({ method }) =>
        method === 'POST'
          ? new Promise<Response>((resolve) => {
              resolveClone = resolve;
            })
          : json(200, makeList([makeSession('s0', 'Day 0')])),
      );
      await renderHistory();

      await fireEvent.press(screen.getByTestId('history-duplicate-s0'));
      await act(async () => focus.blur());
      await act(async () => resolveClone(json(201, { id: 'clone-1' })));
      expect(push).not.toHaveBeenCalled();
      await waitFor(() => expect(screen.getByTestId('history-duplicate-s0')).toBeEnabled());
    });
  });

  describe('muscle group rows on the exercise picker', () => {
    const barColor = (id: string) =>
      StyleSheet.flatten(screen.getByTestId(`exercise-picker-thumb-${id}-bar`).props.style)
        .backgroundColor;

    beforeEach(async () => {
      mockApi(() => json(200, muscleGroupCatalog()));
      await renderScreen(
        <ExercisePickerModal visible onClose={jest.fn()} onSelectExercise={jest.fn()} />,
      );
      await waitFor(() => expect(screen.getByText('Bench Press')).toBeTruthy());
    });

    it('names the muscle group instead of the modality', () => {
      expect(screen.getAllByText('CHEST · Barbell')).toHaveLength(3);
      expect(screen.getByText('BACK · Barbell')).toBeTruthy();
      expect(screen.queryByText(/STRENGTH ·/)).toBeNull();
    });

    it('colors the left bar by muscle group, also while searching', async () => {
      const chest = barColor('bench');
      const back = barColor('row');
      expect(barColor('fly')).toBe(chest);
      expect(barColor('mine')).toBe(chest);
      expect(back).not.toBe(chest);

      await fireEvent.changeText(screen.getByTestId('exercise-picker-search'), 'row');
      expect(screen.queryByText('Bench Press')).toBeNull();
      expect(barColor('row')).toBe(back);
    });
  });

  it('names the muscle group on catalog rows, and shows the empty state for no match', async () => {
    mockApi(() => json(200, muscleGroupCatalog()));
    await renderScreen(<ExerciseCatalogScreen />);
    await waitFor(() => expect(screen.getByText('Bench Press')).toBeTruthy());

    expect(screen.getAllByText('Chest · Barbell')).toHaveLength(3);
    expect(screen.getByText('Back · Barbell')).toBeTruthy();

    await fireEvent.changeText(screen.getByTestId('catalog-search'), 'row');
    expect(screen.queryByText('Bench Press')).toBeNull();
    expect(screen.getByText('Barbell Row')).toBeTruthy();

    await fireEvent.changeText(screen.getByTestId('catalog-search'), 'nothing');
    expect(screen.getByTestId('catalog-empty')).toBeTruthy();
    expect(screen.getByTestId('catalog-empty-figure', { includeHiddenElements: true })).toBeTruthy();
  });

  it('shows a skeleton, then a retryable load error, and no error on 401', async () => {
    let status = 503;
    mockApi(() => (status === 200 ? json(200, [makeExercise({})]) : apiError(status, 'Offline.')));
    await renderScreen(<ExerciseCatalogScreen />);
    await waitFor(() => expect(screen.getByTestId('catalog-load-error')).toBeTruthy());
    expect(screen.queryByTestId('catalog-loading')).toBeNull();
    expect(screen.queryByTestId('catalog-empty')).toBeNull();

    status = 401;
    await fireEvent.press(screen.getByTestId('catalog-load-error-retry'));
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(screen.queryByTestId('catalog-load-error')).toBeNull();
    expect(screen.getByTestId('catalog-loading')).toBeTruthy();
  });

  it('keeps the loaded list when the reload after a delete fails', async () => {
    let deleted = false;
    mockApi(({ method }) => {
      if (method === 'DELETE') {
        deleted = true;
        return json(204);
      }
      return deleted ? apiError(503, 'Offline.') : json(200, [makeExercise({})]);
    });
    await renderScreen(<ExerciseCatalogScreen />);
    await waitFor(() => expect(screen.getByTestId('catalog-delete-ex-custom')).toBeTruthy());

    await fireEvent.press(screen.getByTestId('catalog-delete-ex-custom'));
    await fireEvent.press(screen.getByTestId('exercise-delete-confirm'));
    await waitFor(() => expect(screen.getByTestId('catalog-load-error')).toBeTruthy());
    expect(screen.getByTestId('catalog-item-ex-custom')).toBeTruthy();
  });

  it('asks again when a failed delete is retried, unless the exercise is now in use', async () => {
    let inUse = false;
    mockApi(({ method }) => {
      if (method === 'DELETE') return apiError(inUse ? 409 : 503, 'Not deleted.');
      return json(200, [makeExercise({ is_in_use: inUse })]);
    });
    await renderScreen(<ExerciseCatalogScreen />);
    await waitFor(() => expect(screen.getByTestId('catalog-delete-ex-custom')).toBeTruthy());
    const deletes = () => calls.filter((call) => call.method === 'DELETE');

    await fireEvent.press(screen.getByTestId('catalog-delete-ex-custom'));
    await fireEvent.press(screen.getByTestId('exercise-delete-confirm'));
    await waitFor(() => expect(screen.getByTestId('catalog-delete-error')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('catalog-delete-error-retry'));
    expect(deletes()).toHaveLength(1);

    inUse = true;
    await fireEvent.press(screen.getByTestId('exercise-delete-confirm'));
    await waitFor(() => expect(screen.getByTestId('catalog-in-use-ex-custom')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('catalog-delete-error-retry'));
    expect(screen.queryByTestId('exercise-delete-confirm')).toBeNull();
    expect(screen.queryByTestId('catalog-delete-error')).toBeNull();
    expect(deletes()).toHaveLength(2);
  });

  it('shows a failed delete only after the list has reloaded', async () => {
    let release: (value: Response) => void = () => {};
    let reload: Promise<Response> | null = null;
    mockApi(({ method }) => {
      if (method === 'DELETE') {
        reload = new Promise<Response>((resolve) => {
          release = resolve;
        });
        return apiError(409, 'Not deleted.');
      }
      return reload ?? json(200, [makeExercise({})]);
    });
    await renderScreen(<ExerciseCatalogScreen />);
    await waitFor(() => expect(screen.getByTestId('catalog-delete-ex-custom')).toBeTruthy());

    await fireEvent.press(screen.getByTestId('catalog-delete-ex-custom'));
    await fireEvent.press(screen.getByTestId('exercise-delete-confirm'));
    await waitFor(() => expect(calls.filter((call) => call.method === 'GET')).toHaveLength(2));
    expect(screen.queryByTestId('catalog-delete-error')).toBeNull();

    release(json(200, [makeExercise({ is_in_use: true })]));
    await waitFor(() => expect(screen.getByTestId('catalog-delete-error')).toBeTruthy());
  });

  it('gives every muscle group a different bar color', () => {
    const bars = MUSCLE_GROUP_SECTIONS.map(({ key }) => getMuscleGroupColor(key));

    expect(new Set(bars).size).toBe(MUSCLE_GROUP_SECTIONS.length);
  });

  it('keeps edits when the selected modality is tapped again', async () => {
    mockApi(() => json(200, [makeExercise({})]));
    await renderScreen(<ExerciseCatalogScreen />);
    await waitFor(() => expect(screen.getByTestId('catalog-edit-ex-custom')).toBeTruthy());

    await fireEvent.press(screen.getByTestId('catalog-edit-ex-custom'));
    await fireEvent.press(screen.getByTestId('exercise-form-muscle-group-back'));
    await fireEvent.press(screen.getByTestId('exercise-form-modality-strength'));

    expect(screen.getByTestId('exercise-form-muscle-group-back')).toBeChecked();
  });

  it('reloads the catalog on a save conflict and picks up a new modality lock', async () => {
    let conflicted = false;
    mockApi(({ method }) => {
      if (method === 'PUT') {
        conflicted = true;
        return apiError(409, 'Modality is locked.');
      }
      return json(200, [makeExercise({ is_in_use: conflicted })]);
    });
    await renderScreen(<ExerciseCatalogScreen />);
    await waitFor(() => expect(screen.getByTestId('catalog-edit-ex-custom')).toBeTruthy());

    await fireEvent.press(screen.getByTestId('catalog-edit-ex-custom'));
    await fireEvent.press(screen.getByTestId('exercise-form-modality-cardio'));
    await fireEvent.press(screen.getByTestId('exercise-form-submit'));

    await waitFor(() =>
      expect(screen.getByTestId('exercise-form-modality-cardio')).toBeDisabled(),
    );
    expect(screen.getByTestId('exercise-form-muscle-group-legs')).toBeChecked();
    expect(
      within(screen.getByTestId('exercise-form-error')).getByText('Modality is locked.'),
    ).toBeTruthy();
  });

  it('surfaces backend 409 conflicts for delete and save', async () => {
    mockApi(({ method }) => {
      if (method === 'DELETE') return apiError(409, 'Exercise is used in existing sessions.');
      if (method === 'POST') return apiError(409, 'You already have an exercise with this name.');
      return json(200, [makeExercise({})]);
    });
    await renderScreen(<ExerciseCatalogScreen />);
    await waitFor(() => expect(screen.getByTestId('catalog-delete-ex-custom')).toBeTruthy());

    await fireEvent.press(screen.getByTestId('catalog-delete-ex-custom'));
    await fireEvent.press(screen.getByTestId('exercise-delete-confirm'));
    await waitFor(() =>
      expect(
        within(screen.getByTestId('catalog-delete-error')).getByText(
          '"Zercher Squat": Exercise is used in existing sessions.',
        ),
      ).toBeTruthy(),
    );

    await fireEvent.press(screen.getByTestId('catalog-add-button'));
    await fireEvent.changeText(screen.getByTestId('exercise-form-name'), 'Zercher Squat');
    await fireEvent.press(screen.getByTestId('exercise-form-submit'));
    await waitFor(() =>
      expect(
        within(screen.getByTestId('exercise-form-error')).getByText(
          'You already have an exercise with this name.',
        ),
      ).toBeTruthy(),
    );
    expect(screen.getByTestId('exercise-form')).toBeTruthy();
  });
});
