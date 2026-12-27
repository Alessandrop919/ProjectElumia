import { router, Stack } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { Text } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import AppGroupLayout from '@/app/(app)/_layout';
import * as homeLayout from '@/app/(app)/home/_layout';
import HomeScreen from '@/app/(app)/home/index';
import WeeklyBriefingScreen from '@/app/(app)/home/weekly-briefing';
import * as workoutsLayout from '@/app/(app)/workouts/_layout';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { ThemeProvider } from '@/features/theme/ThemeProvider';

// Real Expo Router: the History shortcut depends on how actions cross the tab and stack navigators.
jest.unmock('expo-router');
jest.unmock('expo-router/js-tabs');
jest.unmock('expo-status-bar');

const METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const Stub = () => <Text>stub</Text>;

const ROUTES = {
  _layout: () => (
    <SafeAreaProvider initialMetrics={METRICS}>
      <GestureHandlerRootView>
        <ThemeProvider>
          <AuthProvider>
            <Stack />
          </AuthProvider>
        </ThemeProvider>
      </GestureHandlerRootView>
    </SafeAreaProvider>
  ),
  '(app)/_layout': () => (
    <Tabs>
      <Tabs.Screen name="home" />
      <Tabs.Screen name="workouts" />
    </Tabs>
  ),
  '(app)/home/_layout': homeLayout,
  '(app)/home/index': HomeScreen,
  '(app)/home/weekly-briefing': WeeklyBriefingScreen,
  '(app)/workouts/_layout': workoutsLayout,
  '(app)/workouts/index': Stub,
  '(app)/workouts/exercises': Stub,
  '(app)/workouts/insights/[exerciseId]': Stub,
  '(app)/workouts/new': Stub,
  '(app)/workouts/live': Stub,
  '(app)/workouts/[id]': Stub,
  '(app)/workouts/templates/new': Stub,
  '(app)/workouts/templates/[id]/index': Stub,
  '(app)/workouts/templates/[id]/edit': Stub,
};

const part = { score: null, effective_weight_pct: 0 };

/** A past day without workouts: its card holds the other entry into History. */
const BRIEFING = {
  timezone: 'UTC',
  week_start_date: '2026-12-14',
  week_end_date: '2026-12-20',
  is_current_week: false,
  alignment_score: 70,
  previous_week_alignment_score: null,
  delta_vs_previous_week: null,
  training: {
    ...part,
    sessions_count: 0,
    weekly_workout_target: 4,
    total_volume_kg: 0,
    total_distance_km: 0,
    pr_count: 0,
  },
  nutrition: {
    ...part,
    targets_configured: false,
    logged_days: 0,
    elapsed_days: 7,
    avg_calories_kcal: null,
    target_calories_kcal: null,
    avg_protein_g: null,
    target_protein_g: null,
  },
  recovery: {
    ...part,
    sleep: { ...part, days_count: 0, avg_minutes: null },
    hrv: { ...part, days_count: 0, avg_ms: null, baseline_ms: null },
    steps: { ...part, days_count: 0, avg_steps: null, daily_step_target: 8000 },
  },
  days: [
    {
      date: '2026-12-14',
      status: 'completed',
      alignment_score: 70,
      training_score: null,
      nutrition_score: null,
      recovery_score: null,
      workouts: [],
      external_activities: [],
      nutrition: {
        entry_count: 0,
        consumed: { calories_kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 },
      },
      recovery: { hrv_ms: null, sleep_minutes: null, steps: null, steps_counted: true },
    },
  ],
};

/** What the Home trend section asks for: one session and its history. */
const SESSIONS = {
  items: [
    {
      id: 'sess-1',
      exercises: [
        { exercise_id: 'ex-1', exercise_name: 'Bench press', modality: 'strength', entry_order: 0 },
      ],
    },
  ],
  total: 1,
  limit: 20,
  offset: 0,
  has_more: false,
};

const HISTORY = {
  items: [
    {
      session_id: 'sess-1',
      session_title: 'Push Day',
      performed_at: '2026-12-15T10:00:00Z',
      is_record_event: false,
      sets: [{ set_id: 'set-1', reps: 6, weight_kg: 80, is_best: true }],
    },
  ],
  total: 1,
  limit: 8,
  offset: 0,
  has_more: false,
};

interface State {
  index?: number;
  routes: { name: string; params?: { view?: string }; state?: State }[];
}

describe('History shortcut from the Home tab', () => {
  const originalFetch = globalThis.fetch;

  beforeAll(() => {
    globalThis.fetch = jest.fn(async (input: string | Request) => {
      const url = typeof input === 'string' ? input : input.url;
      const body = url.endsWith('/v1/observatory/weekly-briefing')
        ? BRIEFING
        : url.endsWith('/v1/workouts?limit=20')
          ? SESSIONS
          : url.endsWith('/v1/exercises/ex-1/history?limit=8&offset=0')
            ? HISTORY
            : null;
      if (!body) {
        throw new Error('offline');
      }
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }) as unknown as typeof fetch;
  });

  afterAll(() => {
    globalThis.fetch = originalFetch;
  });

  async function step(action: () => void) {
    await act(async () => action());
    await act(async () => {
      jest.runOnlyPendingTimers();
    });
  }

  /** Route names of the Workouts stack, the focused one, and the view it shows. */
  function workoutsStack(state: State | undefined) {
    let node = state;
    while (node) {
      const workouts = node.routes.find((route) => route.name === 'workouts');
      if (workouts?.state) {
        const { routes, index = 0 } = workouts.state;
        const { name, params } = routes[index];
        return { names: routes.map((route) => route.name), focused: name, view: params?.view };
      }
      node = node.routes[node.index ?? 0]?.state;
    }
    return undefined;
  }

  async function pressHistory(app: Awaited<ReturnType<typeof renderRouter>>) {
    await fireEvent.press(screen.getByTestId('home-alignment-open-button'));
    await step(() => {});
    await fireEvent.press(await screen.findByTestId('weekly-briefing-day-2026-12-14-history'));
    await step(() => {});
    return workoutsStack(app.getRouterState() as State);
  }

  /** Leaves the Workouts tab on `view` with `hrefs` stacked over the index, then returns Home. */
  async function openWorkouts(view: 'history' | 'templates', hrefs: string[]) {
    const app = await renderRouter(ROUTES, { initialUrl: '/home' });
    await step(() => router.navigate('/(app)/workouts'));
    // What the selector does.
    await step(() => router.setParams({ view }));
    for (const href of hrefs) {
      await step(() => router.push(href as never));
    }
    await step(() => router.navigate('/(app)/home'));
    return app;
  }

  const HISTORY_ONLY = { names: ['index'], focused: 'index', view: 'history' };

  it('opens History when the Workouts tab was never visited', async () => {
    const app = await renderRouter(ROUTES, { initialUrl: '/home' });
    expect(await pressHistory(app)).toEqual(HISTORY_ONLY);
  });

  it('opens the insights of the Home trend above the Workouts index', async () => {
    const app = await renderRouter(ROUTES, { initialUrl: '/home' });
    await step(() => {});
    expect(screen.getByTestId('home-trend-chart')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('home-trend-open-button'));
    await step(() => {});

    expect(workoutsStack(app.getRouterState() as State)).toMatchObject({
      names: ['index', 'insights/[exerciseId]'],
      focused: 'insights/[exerciseId]',
    });
  });

  describe.each(['history', 'templates'] as const)('with %s selected', (view) => {
    it.each([
      ['nothing', []],
      ['the catalog', ['/(app)/workouts/exercises']],
      ['exercise insights', ['/(app)/workouts/insights/ex-1']],
      ['insights above a session', ['/(app)/workouts/insights/ex-1', '/(app)/workouts/sess-1']],
      ['a saved session', ['/(app)/workouts/sess-1']],
      ['the live workout', ['/(app)/workouts/live']],
      ['a template detail', ['/(app)/workouts/templates/tpl-1']],
    ])('returns to the existing History with %s open', async (_label, hrefs) => {
      const app = await openWorkouts(view, hrefs);
      expect(await pressHistory(app)).toEqual(HISTORY_ONLY);
    });
  });

  it.each([
    ['the logger', ['/(app)/workouts/new'], ['new']],
    ['a fresh clone', ['/(app)/workouts/sess-1?mode=edit'], ['[id]']],
    ['a session being edited', ['/(app)/workouts/sess-1?editing=1'], ['[id]']],
    ['a new template', ['/(app)/workouts/templates/new'], ['templates/new']],
    [
      'a template editor',
      ['/(app)/workouts/templates/tpl-1', '/(app)/workouts/templates/tpl-1/edit'],
      ['templates/[id]/index', 'templates/[id]/edit'],
    ],
  ])('keeps the draft under History with %s open', async (_label, hrefs, names) => {
    const app = await openWorkouts('templates', hrefs);
    expect(await pressHistory(app)).toEqual({
      names: ['index', ...names, 'index'],
      focused: 'index',
      view: 'history',
    });
  });

  it('switches the index to History on the session detail back action', async () => {
    const app = await openWorkouts('templates', ['/(app)/workouts/sess-1']);
    await step(() => router.navigate('/(app)/workouts/sess-1'));
    await step(() => router.dismissTo('/(app)/workouts?view=history' as never));
    expect(workoutsStack(app.getRouterState() as State)).toEqual(HISTORY_ONLY);
  });

  it('keeps the Precision Dock visible on exercise insights and hides it on session detail', async () => {
    await renderRouter(
      {
        _layout: ROUTES._layout,
        '(app)/_layout': AppGroupLayout,
        '(app)/home': Stub,
        '(app)/workouts/_layout': workoutsLayout,
        '(app)/workouts/index': Stub,
        '(app)/workouts/insights/[exerciseId]': Stub,
        '(app)/workouts/[id]': Stub,
        '(app)/nutrition': Stub,
        '(app)/profile': Stub,
      },
      { initialUrl: '/(app)/workouts/insights/ex-1' },
    );

    expect(screen.getByTestId('precision-dock')).toBeTruthy();

    await step(() => router.push('/(app)/workouts/sess-1' as never));
    expect(screen.queryByTestId('precision-dock')).toBeNull();

    await step(() => router.back());
    expect(screen.getByTestId('precision-dock')).toBeTruthy();
  });
});
