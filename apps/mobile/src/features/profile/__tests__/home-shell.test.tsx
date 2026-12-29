import type {
  ExerciseHistoryResponse,
  MeResponse,
  NutritionDiaryDayResponse,
  WeeklyObservatoryBriefingResponse,
  WorkoutSessionSummaryResponse,
  WorkoutSummaryResponse,
  WorkoutTemplateSummaryResponse,
} from '@elumia/api-client';
import type { Session } from '@supabase/supabase-js';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import {
  router,
  useFocusEffect,
  useLocalSearchParams,
  useNavigation,
  usePathname,
  useRouter,
  useSegments,
} from 'expo-router';
import { type BottomTabBarProps, Tabs } from 'expo-router/js-tabs';
import { type ReactNode, useEffect } from 'react';
import { Appearance, Dimensions, Platform, StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import RootLayout from '@/app/_layout';
import AppGroupLayout, { unstable_settings } from '@/app/(app)/_layout';
import HomeScreen from '@/app/(app)/home';
import { unstable_settings as nutritionUnstableSettings } from '@/app/(app)/nutrition/_layout';
import NutritionScreen from '@/app/(app)/nutrition/index';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { notifyDiaryChanged } from '@/features/nutrition/diary-changes';
import { clearCachedAppearance, writeCachedAppearance } from '@/features/theme/appearance-storage';
import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { startLiveWorkout } from '@/features/workouts/live-workout';
import { liveWorkoutStore } from '@/features/workouts/live-workout-store';
import { supabase } from '@/lib/supabase';
import { Dock } from '@/ui/shell/Dock';
import { PALETTES } from '@/ui/tokens';

jest.mock('expo-router/js-tabs', () => ({
  Tabs: Object.assign(
    jest.fn(({ children }: { children?: unknown }) => children ?? null),
    {
      Screen: jest.fn(() => null),
    },
  ),
}));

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

const NEEDS_PROFILE_ME: MeResponse = {
  user_id: '11111111-1111-1111-1111-111111111111',
  onboarding_state: 'needs_profile',
  profile: null,
};

const COMPLETED_ME: MeResponse = {
  user_id: '11111111-1111-1111-1111-111111111111',
  onboarding_state: 'completed',
  profile: {
    display_name: 'Ada Lovelace',
    locale: 'en-US',
    timezone: 'UTC',
    unit_system: 'metric',
    avatar_url: 'https://api.dicebear.com/9.x/bottts-neutral/png?seed=ada1234567890abc&size=128',
    theme_mode: 'system',
    dark_theme: 'umbra',
    light_theme: 'aphelion',
    created_at: '2026-12-12T00:00:00Z',
    updated_at: '2026-12-12T00:00:00Z',
  },
};

function makeJsonResponse(status: number, body: unknown): Response {
  const payload = JSON.stringify(body);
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

function makeSummary(
  overrides: Partial<WorkoutSummaryResponse> = {},
): WorkoutSummaryResponse {
  return {
    timezone: 'UTC',
    week_start_date: '2026-12-14',
    week_end_date: '2026-12-20',
    sessions_count: 0,
    total_volume_kg: 0,
    total_distance_km: 0,
    weekly_streak_weeks: 0,
    pr_count_this_week: 0,
    last_session: null,
    ...overrides,
  };
}

function makeDiary(
  overrides: Partial<NutritionDiaryDayResponse> = {},
): NutritionDiaryDayResponse {
  const zero = { calories_kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 };
  return {
    date: '2026-12-20',
    today_date: '2026-12-20',
    timezone: 'UTC',
    targets_configured: false,
    targets: null,
    consumed: zero,
    slots: [],
    ...overrides,
  };
}

const BRIEFING: WeeklyObservatoryBriefingResponse = {
  timezone: 'UTC',
  week_start_date: '2026-12-14',
  week_end_date: '2026-12-20',
  is_current_week: true,
  alignment_score: null,
  previous_week_alignment_score: null,
  delta_vs_previous_week: null,
  training: {
    score: null,
    effective_weight_pct: 0,
    sessions_count: 0,
    weekly_workout_target: 4,
    total_volume_kg: 0,
    total_distance_km: 0,
    pr_count: 0,
  },
  nutrition: {
    score: null,
    effective_weight_pct: 0,
    targets_configured: false,
    logged_days: 0,
    elapsed_days: 1,
    avg_calories_kcal: null,
    target_calories_kcal: null,
    avg_protein_g: null,
    target_protein_g: null,
  },
  recovery: {
    score: null,
    effective_weight_pct: 0,
    sleep: { score: null, effective_weight_pct: 0, days_count: 0, avg_minutes: null },
    hrv: { score: null, effective_weight_pct: 0, days_count: 0, avg_ms: null, baseline_ms: null },
    steps: {
      score: null,
      effective_weight_pct: 0,
      days_count: 0,
      avg_steps: null,
      daily_step_target: 8000,
    },
  },
  days: [],
};

const SESSION = {
  id: 'sess-9',
  exercises: [
    { exercise_id: 'ex-bench', exercise_name: 'Bench press', modality: 'strength', entry_order: 0 },
  ],
} as unknown as WorkoutSessionSummaryResponse;

const HISTORY: ExerciseHistoryResponse = {
  items: [
    {
      session_id: 'sess-9',
      session_title: 'Push Day',
      performed_at: '2026-12-15T10:00:00Z',
      is_record_event: false,
      sets: [
        {
          set_id: 'set-1',
          entry_order: 0,
          set_number: 1,
          reps: 6,
          weight_kg: 80,
          duration_seconds: null,
          distance_km: null,
          rpe: null,
          is_best: true,
        },
      ],
    },
  ],
  total: 1,
  limit: 8,
  offset: 0,
  has_more: false,
};

const sessionList = (items: WorkoutSessionSummaryResponse[]) =>
  makeJsonResponse(200, { items, total: items.length, limit: 20, offset: 0, has_more: false });

function HomeTestProviders({ children }: { children: ReactNode }) {
  return (
    <SafeAreaProvider initialMetrics={INITIAL_SAFE_AREA_METRICS}>
      <GestureHandlerRootView>
        <ThemeProvider>
          <AuthProvider>{children}</AuthProvider>
        </ThemeProvider>
      </GestureHandlerRootView>
    </SafeAreaProvider>
  );
}

function buildMockTabBarProps(
  homeProps: {
    options: {
      title: string;
      tabBarButtonTestID: string;
      tabBarIcon?: (args: { focused: boolean; color: string; size: number }) => ReactNode;
    };
  },
  profileProps: {
    options: {
      title: string;
      tabBarButtonTestID: string;
      tabBarIcon?: (args: { focused: boolean; color: string; size: number }) => ReactNode;
    };
  },
  activeIndex = 0,
  workoutsOptions: object = { title: 'Workouts', tabBarButtonTestID: 'tab-workouts' },
  nutritionOptions: object = { title: 'Nutrition', tabBarButtonTestID: 'tab-nutrition' },
): {
  props: BottomTabBarProps;
  emitMock: jest.Mock;
  navigateToTabMock: jest.Mock;
} {
  const emitMock = jest.fn(() => ({ defaultPrevented: false }));
  const navigateToTabMock = jest.fn();

  const props = {
    state: {
      index: activeIndex,
      routes: [
        { key: 'home-key', name: 'home' },
        { key: 'workouts-key', name: 'workouts' },
        { key: 'nutrition-key', name: 'nutrition' },
        { key: 'profile-key', name: 'profile' },
      ],
    },
    descriptors: {
      'home-key': { options: homeProps.options },
      'workouts-key': { options: workoutsOptions },
      'nutrition-key': { options: nutritionOptions },
      'profile-key': { options: profileProps.options },
    },
    emitter: { emit: emitMock },
    navigateToTab: navigateToTabMock,
    insets: { top: 0, left: 0, right: 0, bottom: 0 },
  } as unknown as BottomTabBarProps;

  return { props, emitMock, navigateToTabMock };
}

describe('Unified (app) dock, Root Guard, and HomeScreen', () => {
  const originalOS = Platform.OS;
  const originalWindow = Dimensions.get('window');
  const originalFetch = globalThis.fetch;
  let mockFetch: jest.Mock;
  let mockReplace: jest.Mock;
  let mockNavigate: jest.Mock;
  let mockSetParams: jest.Mock;

  beforeEach(async () => {
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    await clearCachedAppearance();
    jest.clearAllMocks();
    jest.spyOn(Appearance, 'getColorScheme').mockReturnValue('light');

    mockFetch = jest.fn();
    globalThis.fetch = mockFetch as unknown as typeof fetch;

    mockReplace = jest.fn();
    mockNavigate = jest.fn();
    mockSetParams = jest.fn();
    (useRouter as jest.Mock).mockReturnValue({
      push: jest.fn(),
      replace: mockReplace,
      navigate: mockNavigate,
      back: jest.fn(),
      dismissAll: jest.fn(),
      setParams: mockSetParams,
    });
    (useSegments as jest.Mock).mockReturnValue([]);
    (usePathname as jest.Mock).mockReturnValue('/');
    (useLocalSearchParams as jest.Mock).mockReturnValue({});

    (supabase.auth.onAuthStateChange as jest.Mock).mockImplementation(() => ({
      data: { subscription: { unsubscribe: jest.fn() } },
    }));
    (supabase.auth.signOut as jest.Mock).mockResolvedValue({ error: null });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
  });

  afterAll(() => {
    globalThis.fetch = originalFetch;
  });

  function mockHomeApi(
    me: MeResponse,
    summary: () => Response,
    diary: () => Response = () => makeJsonResponse(200, makeDiary()),
    templates: () => Response = () => makeJsonResponse(200, []),
    briefing: () => Response = () => makeJsonResponse(200, BRIEFING),
    sessions: () => Response = () => sessionList([]),
    history: () => Response = () => makeJsonResponse(200, HISTORY),
  ) {
    mockFetch.mockImplementation(async (input: string | Request) => {
      const url = typeof input === 'string' ? input : input.url;
      const { pathname } = new URL(url);
      if (pathname === '/v1/workouts/summary') {
        return summary();
      }
      if (pathname === '/v1/nutrition/diary') {
        return diary();
      }
      if (url.endsWith('/v1/workout-templates')) {
        return templates();
      }
      if (pathname === '/v1/observatory/weekly-briefing') {
        return briefing();
      }
      if (url.endsWith('/v1/workouts?limit=20')) {
        return sessions();
      }
      if (url.endsWith('/v1/exercises/ex-bench/history?limit=8&offset=0')) {
        return history();
      }
      return makeJsonResponse(200, me);
    });
  }

  describe('RootNavigationGuard routing', () => {
    it('routes Completed users to /(app)/home when outside (app)', async () => {
      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: MOCK_SESSION },
        error: null,
      });
      mockFetch.mockResolvedValueOnce(makeJsonResponse(200, COMPLETED_ME));
      (useSegments as jest.Mock).mockReturnValue(['(auth)', 'login']);

      await render(
        <SafeAreaProvider initialMetrics={INITIAL_SAFE_AREA_METRICS}>
          <RootLayout />
        </SafeAreaProvider>,
      );

      await waitFor(() => {
        expect(mockReplace).toHaveBeenCalledWith('/(app)/home');
      });
    });

    it('does not redirect Completed users already inside (app)', async () => {
      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: MOCK_SESSION },
        error: null,
      });
      mockFetch.mockResolvedValueOnce(makeJsonResponse(200, COMPLETED_ME));
      (useSegments as jest.Mock).mockReturnValue(['(app)', 'home']);

      await render(
        <SafeAreaProvider initialMetrics={INITIAL_SAFE_AREA_METRICS}>
          <RootLayout />
        </SafeAreaProvider>,
      );

      await waitFor(() => {
        expect(mockFetch).toHaveBeenCalledTimes(1);
      });
      expect(mockReplace).not.toHaveBeenCalled();
    });

    it('blocks Unauthenticated and NeedsProfile users from /(app)/*', async () => {
      (useSegments as jest.Mock).mockReturnValue(['(app)', 'home']);
      (supabase.auth.getSession as jest.Mock).mockResolvedValueOnce({
        data: { session: null },
        error: null,
      });

      const unauthRender = await render(
        <SafeAreaProvider initialMetrics={INITIAL_SAFE_AREA_METRICS}>
          <RootLayout />
        </SafeAreaProvider>,
      );

      await waitFor(() => {
        expect(mockReplace).toHaveBeenCalledWith('/(auth)/login');
      });
      await unauthRender.unmount();

      mockReplace.mockClear();
      (useSegments as jest.Mock).mockReturnValue(['(app)', 'home']);
      (supabase.auth.getSession as jest.Mock).mockResolvedValueOnce({
        data: { session: MOCK_SESSION },
        error: null,
      });
      mockFetch.mockResolvedValueOnce(makeJsonResponse(200, NEEDS_PROFILE_ME));

      await render(
        <SafeAreaProvider initialMetrics={INITIAL_SAFE_AREA_METRICS}>
          <RootLayout />
        </SafeAreaProvider>,
      );

      await waitFor(() => {
        expect(mockReplace).toHaveBeenCalledWith('/(onboarding)/profile-setup');
      });
    });
  });

  describe('(app)/_layout.tsx dock and quick log wiring', () => {
    function mockSignedIn() {
      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: MOCK_SESSION },
        error: null,
      });
    }

    function setWidth(width: number) {
      Dimensions.set({ window: { width, height: 844, scale: 1, fontScale: 1 } });
    }

    type ScreenOptions = { options: { title: string; tabBarButtonTestID: string } };
    type TabsMockProps = {
      initialRouteName?: unknown;
      tabBar: (props: BottomTabBarProps) => ReactNode;
      screenOptions: {
        headerShown: boolean;
        sceneStyle: { backgroundColor: string };
        tabBarPosition: string;
      };
      children?: ReactNode;
    };

    afterEach(async () => {
      await act(async () => Dimensions.set({ window: originalWindow }));
    });

    it('registers the 4 approved tabs and renders the dock over the screen background', async () => {
      expect(unstable_settings).toEqual({ initialRouteName: 'home' });
      writeCachedAppearance({ themeMode: 'dark', darkTheme: 'kepler', lightTheme: 'aurora' });
      const palette = PALETTES.kepler;
      mockHomeApi(COMPLETED_ME, () => makeJsonResponse(200, makeSummary()));
      mockSignedIn();
      setWidth(390);

      await render(
        <HomeTestProviders>
          <AppGroupLayout />
        </HomeTestProviders>,
      );

      expect(StyleSheet.flatten(screen.getByTestId('app-tabs-container').props.style)).toMatchObject(
        { backgroundColor: palette.sky },
      );

      const tabsProps = (Tabs as unknown as jest.Mock).mock.lastCall![0] as TabsMockProps;
      expect('initialRouteName' in tabsProps).toBe(false);
      expect(tabsProps.screenOptions.headerShown).toBe(false);
      expect(tabsProps.screenOptions.sceneStyle).toEqual({ backgroundColor: palette.sky });

      const screens = (Tabs.Screen as unknown as jest.Mock).mock.calls
        .slice(0, 4)
        .map(([props]) => props as ScreenOptions & { name: string });
      expect(screens.map((s) => [s.name, s.options.title, s.options.tabBarButtonTestID])).toEqual([
        ['home', 'Home', 'tab-home'],
        ['workouts', 'Workouts', 'tab-workouts'],
        ['nutrition', 'Nutrition', 'tab-nutrition'],
        ['profile', 'Profile', 'tab-profile'],
      ]);

      const [home, workouts, nutrition, profile] = screens;
      const { props, emitMock, navigateToTabMock } = buildMockTabBarProps(
        home,
        profile,
        0,
        workouts.options,
        nutrition.options,
      );
      await render(<ThemeProvider>{tabsProps.tabBar(props)}</ThemeProvider>);

      expect(screen.getByTestId('tab-home')).toBeSelected();
      expect(screen.getByTestId('tab-home-label')).toHaveTextContent('Today');
      expect(
        screen.getByTestId('tab-home-active-indicator', { includeHiddenElements: true }),
      ).toBeTruthy();
      expect(
        screen.queryByTestId('tab-profile-active-indicator', { includeHiddenElements: true }),
      ).toBeNull();
      expect(screen.getByTestId('precision-dock-action')).toBeTruthy();

      await fireEvent.press(screen.getByTestId('tab-profile'));
      expect(emitMock).toHaveBeenCalledWith({
        type: 'tabPress',
        target: 'profile-key',
        canPreventDefault: true,
      });
      expect(navigateToTabMock).toHaveBeenCalledWith('profile-key');
    });

    it.each([
      [959, 'bottom'],
      [960, 'left'],
      [961, 'left'],
    ])('at %ipx places the tab bar at the %s', async (width, position) => {
      mockHomeApi(COMPLETED_ME, () => makeJsonResponse(200, makeSummary()));
      mockSignedIn();
      setWidth(width);

      await render(
        <HomeTestProviders>
          <AppGroupLayout />
        </HomeTestProviders>,
      );

      const tabsProps = (Tabs as unknown as jest.Mock).mock.lastCall![0] as TabsMockProps;
      expect(tabsProps.screenOptions.tabBarPosition).toBe(position);
    });

    it.each([
      [['(app)', 'home'], true],
      [['(app)', 'home', 'weekly-briefing'], true],
      [['(app)', 'nutrition'], true],
      [['(app)', 'workouts'], true],
      [['(app)', 'profile'], true],
    ])('on %j sets the dock sky to %s', async (segments, sky) => {
      mockHomeApi(COMPLETED_ME, () => makeJsonResponse(200, makeSummary()));
      mockSignedIn();
      (useSegments as jest.Mock).mockReturnValue(segments);

      await render(
        <HomeTestProviders>
          <AppGroupLayout />
        </HomeTestProviders>,
      );

      const tabsProps = (Tabs as unknown as jest.Mock).mock.lastCall![0] as TabsMockProps;
      const bar = tabsProps.tabBar({} as BottomTabBarProps) as {
        props: { children: [unknown, { props: { sky: boolean } }] };
      };
      expect(bar.props.children[1].props.sky).toBe(sky);
    });

    it.each([
      [959, true],
      [960, false],
      [961, false],
    ])('at %ipx draws one workout pill, in the tab bar: %s', async (width, inTabBar) => {
      const tabsMock = Tabs as unknown as jest.Mock;
      const original = tabsMock.getMockImplementation()!;
      const options = { title: 'Home', tabBarButtonTestID: 'tab-home' };
      const { props } = buildMockTabBarProps({ options }, { options });
      tabsMock.mockImplementation((tabs: TabsMockProps) => tabs.tabBar(props));
      mockHomeApi(COMPLETED_ME, () => makeJsonResponse(200, makeSummary()));
      mockSignedIn();
      setWidth(width);
      (useSegments as jest.Mock).mockReturnValue(['(app)', 'home']);
      liveWorkoutStore.start(
        MOCK_SESSION.user.id,
        startLiveWorkout({ unitSystem: 'metric' }, Date.now()),
      );

      try {
        await render(
          <HomeTestProviders>
            <AppGroupLayout />
          </HomeTestProviders>,
        );

        await waitFor(() => expect(screen.getAllByTestId('active-workout-pill')).toHaveLength(1));
        const bar = (tabsMock.mock.lastCall![0] as TabsMockProps).tabBar(props) as {
          props: { children: [unknown, unknown] };
        };
        expect(bar.props.children[0] !== null).toBe(inTabBar);
      } finally {
        await act(async () => liveWorkoutStore.clear());
        tabsMock.mockImplementation(original);
      }
    });

    it('opens quick log from the dock and dates the food entry in the profile timezone', async () => {
      jest.useFakeTimers({ now: new Date('2026-12-20T20:00:00Z') });
      const tabsMock = Tabs as unknown as jest.Mock;
      const original = tabsMock.getMockImplementation()!;
      const options = { title: 'Home', tabBarButtonTestID: 'tab-home', tabBarIcon: () => null };
      const { props } = buildMockTabBarProps({ options }, { options });
      tabsMock.mockImplementation((tabs: TabsMockProps) => tabs.tabBar(props));
      // UTC+14: the next morning there.
      mockHomeApi(
        { ...COMPLETED_ME, profile: { ...COMPLETED_ME.profile!, timezone: 'Pacific/Kiritimati' } },
        () => makeJsonResponse(200, makeSummary()),
      );
      mockSignedIn();

      try {
        await render(
          <HomeTestProviders>
            <AppGroupLayout />
          </HomeTestProviders>,
        );
        await waitFor(() => expect(mockFetch).toHaveBeenCalled());
        await act(async () => {});
        expect(screen.queryByTestId('quick-log-food')).toBeNull();

        await fireEvent.press(screen.getByTestId('precision-dock-action'));
        await fireEvent.press(screen.getByTestId('quick-log-food'));

        expect(screen.queryByTestId('quick-log-food')).toBeNull();
        expect(router.navigate).toHaveBeenCalledWith(
          '/(app)/nutrition/lookup?date=2026-12-21&slot=breakfast',
          { withAnchor: true },
        );
      } finally {
        tabsMock.mockImplementation(original);
        jest.useRealTimers();
      }
    });

    it('hides the dock on workout detail/logger routes and nested nutrition routes only', async () => {
      const options = {
        title: 'Home',
        tabBarButtonTestID: 'tab-home',
        tabBarIcon: () => null,
      };
      const { props } = buildMockTabBarProps({ options }, { options }, 1);

      for (const [segments, visible] of [
        [['(app)', 'workouts'], true],
        [['(app)', 'workouts', 'exercises'], true],
        [['(app)', 'workouts', 'new'], false],
        [['(app)', 'workouts', '[id]'], false],
        [['(app)', 'nutrition'], true],
        [['(app)', 'nutrition', 'lookup'], false],
        [['(app)', 'nutrition', 'scanner'], false],
        [['(app)', 'nutrition', 'targets'], false],
        [['(app)', 'nutrition', 'custom-foods', 'new'], false],
        [['(app)', 'nutrition', 'saved-meals', '[id]'], false],
      ] as const) {
        (useSegments as jest.Mock).mockReturnValue(segments);
        const view = await render(
          <ThemeProvider>
            <Dock {...props} onQuickLog={() => {}} />
          </ThemeProvider>,
        );
        expect(Boolean(screen.queryByTestId('precision-dock'))).toBe(visible);
        // Hidden: nothing is left that would reserve space.
        expect(Boolean(screen.queryByTestId('precision-dock-wrapper'))).toBe(visible);
        await view.unmount();
      }
    });
  });

  describe('HomeScreen', () => {
    const TEMPLATE = {
      id: 'tpl-1',
      name: 'Push A',
      created_at: '2026-12-01T00:00:00Z',
      last_used_at: null,
      set_count: 3,
      exercises: [{ exercise_name: 'Bench press', set_count: 3 }],
    } as unknown as WorkoutTemplateSummaryResponse;

    const LAST_SESSION = {
      id: 'sess-9',
      title: 'Push Day',
      performed_at: '2026-12-15T10:00:00Z',
      duration_seconds: 3600,
      exercise_count: 2,
      set_count: 6,
      modalities: ['strength' as const],
      total_volume_kg: 3000,
      total_distance_km: 0,
      pr_count: 0,
    };

    const ANCHOR = { withAnchor: true };
    const summaryOk = (overrides: Partial<WorkoutSummaryResponse> = {}) => () =>
      makeJsonResponse(200, makeSummary(overrides));
    const failure = (message: string) => () =>
      makeJsonResponse(503, { error: { code: 'unavailable', message, details: null } });

    function signIn() {
      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: MOCK_SESSION },
        error: null,
      });
    }

    async function renderHome() {
      signIn();
      return render(
        <HomeTestProviders>
          <HomeScreen />
        </HomeTestProviders>,
      );
    }

    const activeFocusEffects = new Set<() => void | (() => void)>();

    beforeEach(() => {
      activeFocusEffects.clear();
      jest.mocked(useFocusEffect).mockImplementation((effect) => {
        useEffect(() => {
          activeFocusEffects.add(effect);
          const cleanup = effect();
          return () => {
            activeFocusEffects.delete(effect);
            if (typeof cleanup === 'function') {
              cleanup();
            }
          };
        }, [effect]);
      });
    });

    async function refocus() {
      const effects = [...activeFocusEffects];
      await act(async () => {
        effects.forEach((effect) => effect());
      });
    }

    it('shows the logo, the date in the profile timezone, and an avatar that opens Profile', async () => {
      jest.useFakeTimers({ now: new Date('2026-12-24T20:00:00Z') });
      try {
        // UTC+14: already the 25th there.
        mockHomeApi(
          {
            ...COMPLETED_ME,
            profile: { ...COMPLETED_ME.profile!, timezone: 'Pacific/Kiritimati' },
          },
          summaryOk(),
        );
        await renderHome();

        await waitFor(() => expect(screen.getByText('Friday, 25 December')).toBeTruthy());
        expect(screen.getByTestId('home-logo')).toBeTruthy();
        expect(screen.getByTestId('home-avatar-image').props.source).toEqual({
          uri: COMPLETED_ME.profile!.avatar_url,
        });
        for (const removed of ['home-greeting', 'home-email', 'home-preferences-line']) {
          expect(screen.queryByTestId(removed)).toBeNull();
        }

        await fireEvent.press(screen.getByTestId('home-open-profile-button'));
        expect(mockNavigate).toHaveBeenCalledWith('/(app)/profile');
      } finally {
        jest.useRealTimers();
      }
    });

    it('moves to the new day on focus when no day is chosen', async () => {
      jest.useFakeTimers({ now: new Date('2026-12-24T23:59:00Z') });
      try {
        mockHomeApi(COMPLETED_ME, summaryOk());
        await renderHome();
        await waitFor(() => expect(screen.getByText('Thursday, 24 December')).toBeTruthy());

        jest.setSystemTime(new Date('2026-12-25T00:01:00Z'));
        await refocus();

        expect(screen.getByText('Friday, 25 December')).toBeTruthy();
      } finally {
        jest.useRealTimers();
      }
    });

    it('changes days with arrows, calendar, and Back to today logo in the profile timezone', async () => {
      jest.useFakeTimers({ now: new Date('2026-12-24T20:00:00Z') });
      try {
        // UTC+14: already 2026-12-25 there, so 2026-12-26 is the first future day.
        mockHomeApi(
          {
            ...COMPLETED_ME,
            profile: { ...COMPLETED_ME.profile!, timezone: 'Pacific/Kiritimati' },
          },
          summaryOk(),
        );
        await renderHome();
        await waitFor(() => expect(screen.getByText('Friday, 25 December')).toBeTruthy());

        expect(screen.queryByRole('button', { name: 'Back to today' })).toBeNull();
        expect(screen.getByRole('button', { name: 'Next day' })).toBeDisabled();

        // Step back one day with Previous arrow -> logo becomes "Back to today" button.
        await fireEvent.press(screen.getByRole('button', { name: 'Previous day' }));
        expect(screen.getByText('Thursday, 24 December')).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Back to today' })).toBeOnTheScreen();
        expect(screen.getByRole('button', { name: 'Next day' })).toBeEnabled();

        // Step back to today with Next arrow -> logo is no longer a button and Next is disabled.
        await fireEvent.press(screen.getByRole('button', { name: 'Next day' }));
        expect(screen.getByText('Friday, 25 December')).toBeTruthy();
        expect(screen.queryByRole('button', { name: 'Back to today' })).toBeNull();
        expect(screen.getByRole('button', { name: 'Next day' })).toBeDisabled();

        // Open calendar from date button, block future day in profile timezone, pick a past day.
        await fireEvent.press(screen.getByTestId('home-date-button'));
        expect(screen.getByTestId('home-day-calendar-day-2026-12-26')).toBeDisabled();
        await fireEvent.press(screen.getByTestId('home-day-calendar-day-2026-12-20'));
        expect(screen.getByText('Sunday, 20 December')).toBeTruthy();

        // Tap logo ("Back to today") to return to today.
        await fireEvent.press(screen.getByRole('button', { name: 'Back to today' }));
        expect(screen.getByText('Friday, 25 December')).toBeTruthy();
        expect(screen.queryByRole('button', { name: 'Back to today' })).toBeNull();
      } finally {
        jest.useRealTimers();
      }
    });

    it('keeps a chosen past day across tab focus and midnight, and resets on restart', async () => {
      jest.useFakeTimers({ now: new Date('2026-12-24T23:59:00Z') });
      try {
        mockHomeApi(COMPLETED_ME, summaryOk());
        const view = await renderHome();
        await waitFor(() => expect(screen.getByText('Thursday, 24 December')).toBeTruthy());

        // Choose a past day and leave for another tab while midnight passes.
        await fireEvent.press(screen.getByRole('button', { name: 'Previous day' }));
        expect(screen.getByText('Wednesday, 23 December')).toBeTruthy();

        jest.setSystemTime(new Date('2026-12-25T00:01:00Z'));
        await refocus();
        expect(screen.getByText('Wednesday, 23 December')).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Back to today' })).toBeOnTheScreen();

        // Returning to today clears the choice so midnight rollover resumes.
        await fireEvent.press(screen.getByRole('button', { name: 'Back to today' }));
        expect(screen.getByText('Friday, 25 December')).toBeTruthy();

        jest.setSystemTime(new Date('2026-12-26T00:01:00Z'));
        await refocus();
        expect(screen.getByText('Saturday, 26 December')).toBeTruthy();

        // Choose a past day again, then simulate an app restart (unmount + remount).
        await fireEvent.press(screen.getByRole('button', { name: 'Previous day' }));
        expect(screen.getByText('Friday, 25 December')).toBeTruthy();

        await view.unmount();
        await renderHome();
        await waitFor(() => expect(screen.getByText('Saturday, 26 December')).toBeTruthy());
        expect(screen.queryByRole('button', { name: 'Back to today' })).toBeNull();
      } finally {
        jest.useRealTimers();
      }
    });

    it('shows initials without a picture', async () => {
      mockHomeApi(
        { ...COMPLETED_ME, profile: { ...COMPLETED_ME.profile!, avatar_url: '' } },
        summaryOk(),
      );
      await renderHome();

      await waitFor(() => {
        expect(screen.getByTestId('home-avatar-initials').props.children).toBe('AL');
      });
    });

    it('reloads the diary and the briefing when entries change outside the screen', async () => {
      mockHomeApi(COMPLETED_ME, summaryOk());
      await renderHome();
      await screen.findByTestId('home-screen');
      const reads = (path: string) =>
        mockFetch.mock.calls.filter(([input]) =>
          (typeof input === 'string' ? input : (input as Request).url).endsWith(path),
        ).length;
      await waitFor(() => {
        expect(reads('/v1/observatory/weekly-briefing')).toBeGreaterThan(0);
        expect(reads('/v1/nutrition/diary')).toBeGreaterThan(0);
      });
      const before = [reads('/v1/nutrition/diary'), reads('/v1/observatory/weekly-briefing')];

      await act(async () => {
        notifyDiaryChanged();
      });

      expect(reads('/v1/nutrition/diary')).toBe(before[0] + 1);
      expect(reads('/v1/observatory/weekly-briefing')).toBe(before[1] + 1);
    });

    it('orders the sections and opens every destination', async () => {
      mockHomeApi(
        COMPLETED_ME,
        summaryOk({ sessions_count: 3, last_session: LAST_SESSION }),
        () => makeJsonResponse(200, makeDiary({ today_date: '2026-12-20' })),
        () => makeJsonResponse(200, [TEMPLATE]),
        undefined,
        () => sessionList([SESSION]),
      );
      // A leftover lookup screen is only visible in the parent tabs state.
      const dismissAll = jest.fn();
      (useRouter as jest.Mock).mockReturnValue({ navigate: mockNavigate, dismissAll });
      (useNavigation as jest.Mock).mockReturnValue({
        getParent: () => ({
          getState: () => ({
            routes: [
              { name: 'nutrition', state: { routes: [{ name: 'index' }, { name: 'lookup' }] } },
            ],
          }),
        }),
      });
      await renderHome();
      await screen.findByTestId('home-workout-start-button');
      await screen.findByTestId('home-weekly-last-button');
      await screen.findByTestId('home-trend-chart');

      const tree = JSON.stringify(screen.toJSON());
      const order = [
        'home-daily-nutrition-card',
        'home-workout-section',
        'home-week-section',
        'home-meals-section',
        'home-trend-section',
      ].map((testID) => tree.indexOf(`"${testID}"`));
      expect(order[0]).toBeGreaterThan(-1);
      expect(order).toEqual([...order].sort((a, b) => a - b));

      const cases = [
        ['home-workout-start-button', '/(app)/workouts/templates/tpl-1/start'],
        ['home-weekly-last-button', '/(app)/workouts/sess-9'],
        ['home-meals-add-lunch', '/(app)/nutrition/lookup?date=2026-12-20&slot=lunch'],
        ['home-set-targets-button', '/(app)/nutrition/targets'],
        ['home-trend-open-button', '/(app)/workouts/insights/ex-bench'],
      ];
      for (const [testID, href] of cases) {
        await fireEvent.press(screen.getByTestId(testID));
        expect(mockNavigate).toHaveBeenLastCalledWith(href, ANCHOR);
      }

      await fireEvent.press(screen.getByTestId('home-alignment-open-button'));
      expect(mockNavigate).toHaveBeenLastCalledWith('/(app)/home/weekly-briefing');

      await fireEvent.press(screen.getByTestId('home-nutrition-diary-button'));
      expect(mockNavigate).toHaveBeenLastCalledWith('/(app)/nutrition?view=diary&date=2026-12-20');
      expect(dismissAll).toHaveBeenCalledTimes(1);
    });

    it('loads the chosen day diary, resets to loading on day change, and uses the loaded date for meals and diary', async () => {
      jest.useFakeTimers({ now: new Date('2026-12-24T12:00:00Z') });
      try {
        let resolvePast: ((res: Response) => void) | null = null;
        mockFetch.mockImplementation(async (input: string | Request) => {
          const url = typeof input === 'string' ? input : input.url;
          if (url.endsWith('/v1/nutrition/diary')) {
            return makeJsonResponse(
              200,
              makeDiary({
                date: '2026-12-24',
                today_date: '2026-12-24',
                consumed: { calories_kcal: 800, protein_g: 50, carbs_g: 80, fat_g: 25 },
                slots: [
                  {
                    meal_slot: 'breakfast',
                    entries: [{ food_name: 'Today oats' }] as NutritionDiaryDayResponse['slots'][number]['entries'],
                    subtotal: { calories_kcal: 800, protein_g: 50, carbs_g: 80, fat_g: 25 },
                  },
                ],
              }),
            );
          }
          if (url.endsWith('/v1/nutrition/diary?date=2026-12-23')) {
            return new Promise<Response>((resolve) => {
              resolvePast = resolve;
            });
          }
          if (new URL(url).pathname === '/v1/workouts/summary') {
            return makeJsonResponse(200, makeSummary());
          }
          if (url.endsWith('/v1/workout-templates')) {
            return makeJsonResponse(200, []);
          }
          if (new URL(url).pathname === '/v1/observatory/weekly-briefing') {
            return makeJsonResponse(200, BRIEFING);
          }
          if (url.endsWith('/v1/workouts?limit=20')) {
            return sessionList([]);
          }
          return makeJsonResponse(200, COMPLETED_ME);
        });

        await renderHome();
        await waitFor(() => expect(screen.getByText('Today oats')).toBeOnTheScreen());
        expect(screen.getByTestId('home-day-number')).toHaveTextContent('800');

        await fireEvent.press(screen.getByTestId('home-meal-breakfast-open'));
        expect(mockNavigate).toHaveBeenLastCalledWith(
          '/(app)/nutrition/meal?date=2026-12-24&slot=breakfast&from=home',
          ANCHOR,
        );
        await fireEvent.press(screen.getByTestId('home-meals-add-lunch'));
        expect(mockNavigate).toHaveBeenLastCalledWith(
          '/(app)/nutrition/lookup?date=2026-12-24&slot=lunch',
          ANCHOR,
        );
        await fireEvent.press(screen.getByTestId('home-nutrition-diary-button'));
        expect(mockNavigate).toHaveBeenLastCalledWith('/(app)/nutrition?view=diary&date=2026-12-24');

        // Switching to a past day immediately replaces old day data with past-day loading skeletons.
        await fireEvent.press(screen.getByRole('button', { name: 'Previous day' }));
        expect(screen.queryByText('Today oats')).toBeNull();
        expect(screen.queryByTestId('home-day-number')).toBeNull();
        expect(screen.getByTestId('home-nutrition-loading')).toHaveProp(
          'aria-label',
          'Loading nutrition',
        );
        expect(screen.getByTestId('home-meals-loading')).toHaveProp(
          'aria-label',
          'Loading meals',
        );
        expect(screen.getByTestId('home-daily-nutrition-card')).toHaveTextContent(
          'Calories and macros',
        );
        expect(screen.queryByText('Calories and macros today')).toBeNull();

        // Even while loading, Open diary targets the chosen past day.
        await fireEvent.press(screen.getByTestId('home-nutrition-diary-button'));
        expect(mockNavigate).toHaveBeenLastCalledWith('/(app)/nutrition?view=diary&date=2026-12-23');

        await waitFor(() => expect(resolvePast).not.toBeNull());
        await act(async () => {
          resolvePast!(
            makeJsonResponse(
              200,
              makeDiary({
                date: '2026-12-23',
                today_date: '2026-12-24',
                consumed: { calories_kcal: 1450, protein_g: 90, carbs_g: 150, fat_g: 45 },
                slots: [
                  {
                    meal_slot: 'dinner',
                    entries: [{ food_name: 'Past salmon' }] as NutritionDiaryDayResponse['slots'][number]['entries'],
                    subtotal: { calories_kcal: 1450, protein_g: 90, carbs_g: 150, fat_g: 45 },
                  },
                ],
              }),
            ),
          );
        });

        await waitFor(() => expect(screen.getByText('Past salmon')).toBeOnTheScreen());
        expect(screen.getByTestId('home-day-number')).toHaveTextContent('1,450');

        await fireEvent.press(screen.getByTestId('home-meal-dinner-open'));
        expect(mockNavigate).toHaveBeenLastCalledWith(
          '/(app)/nutrition/meal?date=2026-12-23&slot=dinner&from=home',
          ANCHOR,
        );
        await fireEvent.press(screen.getByTestId('home-meals-add-snacks'));
        expect(mockNavigate).toHaveBeenLastCalledWith(
          '/(app)/nutrition/lookup?date=2026-12-23&slot=snacks',
          ANCHOR,
        );
        await fireEvent.press(screen.getByTestId('home-nutrition-diary-button'));
        expect(mockNavigate).toHaveBeenLastCalledWith('/(app)/nutrition?view=diary&date=2026-12-23');

        // Returning to today omits ?date= from the diary request again.
        await fireEvent.press(screen.getByRole('button', { name: 'Back to today' }));
        await waitFor(() => expect(screen.getByText('Today oats')).toBeOnTheScreen());
        const diaryUrls = mockFetch.mock.calls
          .map(([input]) => (typeof input === 'string' ? input : (input as Request).url))
          .filter((url) => url.includes('/v1/nutrition/diary'));
        expect(diaryUrls).toEqual([
          expect.stringMatching(/\/v1\/nutrition\/diary$/),
          expect.stringMatching(/\/v1\/nutrition\/diary\?date=2026-12-23$/),
          expect.stringMatching(/\/v1\/nutrition\/diary$/),
        ]);
      } finally {
        jest.useRealTimers();
      }
    });

    it('ignores slow out-of-order diary responses when switching days quickly (AC-9)', async () => {
      jest.useFakeTimers({ now: new Date('2026-12-24T12:00:00Z') });
      try {
        const pendingByDate: Record<string, ((res: Response) => void)[]> = {};
        mockFetch.mockImplementation(async (input: string | Request) => {
          const url = typeof input === 'string' ? input : input.url;
          if (url.endsWith('/v1/nutrition/diary')) {
            return makeJsonResponse(
              200,
              makeDiary({
                date: '2026-12-24',
                today_date: '2026-12-24',
                consumed: { calories_kcal: 500, protein_g: 30, carbs_g: 50, fat_g: 15 },
              }),
            );
          }
          const match = url.match(/\/v1\/nutrition\/diary\?date=(\d{4}-\d{2}-\d{2})$/);
          if (match) {
            const d = match[1];
            return new Promise<Response>((resolve) => {
              pendingByDate[d] ??= [];
              pendingByDate[d].push(resolve);
            });
          }
          if (new URL(url).pathname === '/v1/workouts/summary') {
            return makeJsonResponse(200, makeSummary());
          }
          if (url.endsWith('/v1/workout-templates')) {
            return makeJsonResponse(200, []);
          }
          if (new URL(url).pathname === '/v1/observatory/weekly-briefing') {
            return makeJsonResponse(200, BRIEFING);
          }
          if (url.endsWith('/v1/workouts?limit=20')) {
            return sessionList([]);
          }
          return makeJsonResponse(200, COMPLETED_ME);
        });

        await renderHome();
        await waitFor(() => expect(screen.getByTestId('home-day-number')).toHaveTextContent('500'));

        // Step 23 -> 22 -> 23 rapidly.
        await fireEvent.press(screen.getByRole('button', { name: 'Previous day' }));
        await waitFor(() => expect(pendingByDate['2026-12-23']?.length).toBe(1));

        await fireEvent.press(screen.getByRole('button', { name: 'Previous day' }));
        await waitFor(() => expect(pendingByDate['2026-12-22']?.length).toBe(1));

        // Day 22 resolves first; slow Day 23 arrives after and must be ignored.
        await act(async () => {
          pendingByDate['2026-12-22'][0](
            makeJsonResponse(
              200,
              makeDiary({
                date: '2026-12-22',
                today_date: '2026-12-24',
                consumed: { calories_kcal: 1220, protein_g: 80, carbs_g: 120, fat_g: 40 },
                slots: [
                  {
                    meal_slot: 'lunch',
                    entries: [{ food_name: 'Day 22 bowl' }] as NutritionDiaryDayResponse['slots'][number]['entries'],
                    subtotal: { calories_kcal: 1220, protein_g: 80, carbs_g: 120, fat_g: 40 },
                  },
                ],
              }),
            ),
          );
        });
        await waitFor(() => expect(screen.getByText('Day 22 bowl')).toBeOnTheScreen());

        await act(async () => {
          pendingByDate['2026-12-23'][0](
            makeJsonResponse(
              200,
              makeDiary({
                date: '2026-12-23',
                today_date: '2026-12-24',
                consumed: { calories_kcal: 1999, protein_g: 100, carbs_g: 200, fat_g: 60 },
                slots: [
                  {
                    meal_slot: 'lunch',
                    entries: [{ food_name: 'Stale day 23' }] as NutritionDiaryDayResponse['slots'][number]['entries'],
                    subtotal: { calories_kcal: 1999, protein_g: 100, carbs_g: 200, fat_g: 60 },
                  },
                ],
              }),
            ),
          );
        });

        expect(screen.getByText('Day 22 bowl')).toBeOnTheScreen();
        expect(screen.queryByText('Stale day 23')).toBeNull();
        expect(screen.getByTestId('home-day-number')).toHaveTextContent('1,220');

        // Switching back to Day 23 mounts a fresh loader whose response wins cleanly.
        await fireEvent.press(screen.getByRole('button', { name: 'Next day' }));
        await waitFor(() => expect(pendingByDate['2026-12-23']?.length).toBe(2));
        await act(async () => {
          pendingByDate['2026-12-23'][1](
            makeJsonResponse(
              200,
              makeDiary({
                date: '2026-12-23',
                today_date: '2026-12-24',
                consumed: { calories_kcal: 1600, protein_g: 95, carbs_g: 160, fat_g: 50 },
                slots: [
                  {
                    meal_slot: 'lunch',
                    entries: [{ food_name: 'Fresh day 23' }] as NutritionDiaryDayResponse['slots'][number]['entries'],
                    subtotal: { calories_kcal: 1600, protein_g: 95, carbs_g: 160, fat_g: 50 },
                  },
                ],
              }),
            ),
          );
        });
        await waitFor(() => expect(screen.getByText('Fresh day 23')).toBeOnTheScreen());
        expect(screen.getByTestId('home-day-number')).toHaveTextContent('1,600');
      } finally {
        jest.useRealTimers();
      }
    });

    it('shows past-day workouts and week in current week, hides trend/templates, and restores on today', async () => {
      jest.useFakeTimers({ now: new Date('2026-12-24T12:00:00Z') });
      try {
        const makeBriefingDay = (
          date: string,
          status: 'completed' | 'in_progress' | 'future',
          workouts: WeeklyObservatoryBriefingResponse['days'][number]['workouts'],
        ): WeeklyObservatoryBriefingResponse['days'][number] => ({
          date,
          status,
          alignment_score: status === 'future' ? null : 75,
          training_score: null,
          nutrition_score: null,
          recovery_score: null,
          workouts,
          external_activities: [],
          nutrition: {
            entry_count: 0,
            consumed: { calories_kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 },
          },
          recovery: { hrv_ms: null, sleep_minutes: null, steps: null, steps_counted: true },
        });
        const currentWeekDays = [
          makeBriefingDay('2026-12-21', 'completed', []),
          makeBriefingDay('2026-12-22', 'completed', [
            { id: 'w-tue-1', title: 'Leg day', duration_seconds: 3000, modalities: ['strength'], pr_count: 1 },
          ]),
          makeBriefingDay('2026-12-23', 'completed', [
            { id: 'w-wed-1', title: 'Push day', duration_seconds: 3600, modalities: ['strength'], pr_count: 0 },
            { id: 'w-wed-2', title: 'Evening run', duration_seconds: null, modalities: ['cardio'], pr_count: 0 },
          ]),
          makeBriefingDay('2026-12-24', 'in_progress', []),
          makeBriefingDay('2026-12-25', 'future', []),
          makeBriefingDay('2026-12-26', 'future', []),
          makeBriefingDay('2026-12-27', 'future', []),
        ];

        mockFetch.mockImplementation(async (input: string | Request) => {
          const url = typeof input === 'string' ? input : input.url;
          if (new URL(url).pathname === '/v1/nutrition/diary') {
            return makeJsonResponse(200, makeDiary({ today_date: '2026-12-24' }));
          }
          if (url.endsWith('/v1/workout-templates')) {
            return makeJsonResponse(200, [TEMPLATE]);
          }
          if (url.endsWith('/v1/workouts?limit=20')) {
            return sessionList([SESSION]);
          }
          if (url.endsWith('/v1/exercises/ex-bench/history?limit=8&offset=0')) {
            return makeJsonResponse(200, HISTORY);
          }
          if (url.endsWith('/v1/observatory/weekly-briefing')) {
            return makeJsonResponse(200, {
              ...BRIEFING,
              week_start_date: '2026-12-21',
              week_end_date: '2026-12-27',
              is_current_week: true,
              alignment_score: 79,
              days: currentWeekDays,
            });
          }
          if (url.endsWith('/v1/observatory/weekly-briefing?week_start=2026-12-21')) {
            return makeJsonResponse(200, {
              ...BRIEFING,
              week_start_date: '2026-12-21',
              week_end_date: '2026-12-27',
              is_current_week: true,
              alignment_score: 79,
              days: currentWeekDays,
            });
          }
          if (url.endsWith('/v1/workouts/summary')) {
            return makeJsonResponse(
              200,
              makeSummary({ week_start_date: '2026-12-21', week_end_date: '2026-12-27', sessions_count: 3 }),
            );
          }
          if (url.endsWith('/v1/workouts/summary?week_start=2026-12-21')) {
            return makeJsonResponse(
              200,
              makeSummary({ week_start_date: '2026-12-21', week_end_date: '2026-12-27', sessions_count: 3 }),
            );
          }
          return makeJsonResponse(200, COMPLETED_ME);
        });

        await renderHome();
        await screen.findByTestId('home-workout-start-button');
        await screen.findByTestId('home-trend-chart');

        const countUrls = (pattern: RegExp) =>
          mockFetch.mock.calls
            .map(([input]) => (typeof input === 'string' ? input : (input as Request).url))
            .filter((url) => pattern.test(url)).length;

        const templatesBefore = countUrls(/\/v1\/workout-templates$/);
        const sessionsBefore = countUrls(/\/v1\/workouts\?limit=20$/);

        // Step to 2026-12-23 (past day in current week): two workouts, trend hidden.
        await fireEvent.press(screen.getByRole('button', { name: 'Previous day' }));
        await waitFor(() => expect(screen.getByTestId('home-workout-session-w-wed-1')).toBeOnTheScreen());
        expect(screen.getByTestId('home-workout-session-w-wed-2')).toBeOnTheScreen();
        expect(screen.queryByTestId('home-workout-start-button')).toBeNull();
        expect(screen.queryByTestId('home-trend-section')).toBeNull();
        expect(screen.getByTestId('home-week-day-2026-12-23')).toBeSelected();

        await fireEvent.press(screen.getByTestId('home-workout-session-w-wed-2'));
        expect(mockNavigate).toHaveBeenLastCalledWith('/(app)/workouts/w-wed-2', ANCHOR);

        // Weekly briefing route includes week_start for the shown week.
        await fireEvent.press(screen.getByTestId('home-alignment-open-button'));
        expect(mockNavigate).toHaveBeenLastCalledWith(
          '/(app)/home/weekly-briefing?week_start=2026-12-21',
        );

        // Refocusing while on a past day does not load templates or sessions.
        await refocus();
        expect(countUrls(/\/v1\/workout-templates$/)).toBe(templatesBefore);
        expect(countUrls(/\/v1\/workouts\?limit=20$/)).toBe(sessionsBefore);

        // Step to 2026-12-22 (1 workout) and 2026-12-21 (0 workouts) within same week.
        await fireEvent.press(screen.getByRole('button', { name: 'Previous day' }));
        expect(screen.getByTestId('home-workout-session-w-tue-1')).toBeOnTheScreen();
        await fireEvent.press(screen.getByRole('button', { name: 'Previous day' }));
        expect(screen.getByTestId('home-workout-empty')).toHaveTextContent('No workouts on this day');

        // Returning to today reloads templates and restores TrendSection.
        await fireEvent.press(screen.getByRole('button', { name: 'Back to today' }));
        await waitFor(() => expect(screen.getByTestId('home-trend-chart')).toBeOnTheScreen());
        expect(screen.getByTestId('home-workout-start-button')).toBeOnTheScreen();
        expect(countUrls(/\/v1\/workout-templates$/)).toBeGreaterThan(templatesBefore);
        expect(countUrls(/\/v1\/workouts\?limit=20$/)).toBeGreaterThan(sessionsBefore);

        await fireEvent.press(screen.getByTestId('home-alignment-open-button'));
        expect(mockNavigate).toHaveBeenLastCalledWith('/(app)/home/weekly-briefing');
      } finally {
        jest.useRealTimers();
      }
    });

    it('requests the cross-year week and ignores stale week responses on rapid changes (AC-5, AC-9)', async () => {
      jest.useFakeTimers({ now: new Date('2026-01-05T12:00:00Z') });
      try {
        const pendingByWeek: Record<
          string,
          { briefing: ((res: Response) => void)[]; summary: ((res: Response) => void)[] }
        > = {};

        mockFetch.mockImplementation(async (input: string | Request) => {
          const url = typeof input === 'string' ? input : input.url;
          const parsed = new URL(url);
          if (parsed.pathname === '/v1/nutrition/diary') {
            return makeJsonResponse(200, makeDiary({ date: '2026-01-05', today_date: '2026-01-05' }));
          }
          if (parsed.pathname === '/v1/workout-templates') {
            return makeJsonResponse(200, [TEMPLATE]);
          }
          if (parsed.pathname === '/v1/workouts' && parsed.searchParams.get('limit') === '20') {
            return sessionList([]);
          }
          if (parsed.pathname === '/v1/observatory/weekly-briefing') {
            const ws = parsed.searchParams.get('week_start');
            if (!ws) {
              return makeJsonResponse(200, {
                ...BRIEFING,
                week_start_date: '2026-01-05',
                week_end_date: '2026-01-11',
                is_current_week: true,
                alignment_score: 90,
                days: [],
              });
            }
            return new Promise<Response>((resolve) => {
              pendingByWeek[ws] ??= { briefing: [], summary: [] };
              pendingByWeek[ws].briefing.push(resolve);
            });
          }
          if (parsed.pathname === '/v1/workouts/summary') {
            const ws = parsed.searchParams.get('week_start');
            if (!ws) {
              return makeJsonResponse(
                200,
                makeSummary({ week_start_date: '2026-01-05', week_end_date: '2026-01-11', sessions_count: 1 }),
              );
            }
            return new Promise<Response>((resolve) => {
              pendingByWeek[ws] ??= { briefing: [], summary: [] };
              pendingByWeek[ws].summary.push(resolve);
            });
          }
          return makeJsonResponse(200, COMPLETED_ME);
        });

        await renderHome();
        await waitFor(() => expect(screen.getByTestId('home-week-score')).toHaveTextContent('90 alignment'));

        // Step back from Monday 2026-01-05 into Sunday 2026-01-04 (week_start=2025-12-29 across years).
        await fireEvent.press(screen.getByRole('button', { name: 'Previous day' }));
        await waitFor(() => expect(pendingByWeek['2025-12-29']?.briefing.length).toBe(1));

        // Immediately old week data is cleared and loading skeletons show.
        expect(screen.queryByTestId('home-week-score')).toBeNull();
        expect(screen.getByTestId('home-workout-loading')).toBeOnTheScreen();
        expect(screen.getByTestId('home-alignment-loading')).toBeOnTheScreen();
        expect(screen.getByTestId('home-weekly-loading')).toBeOnTheScreen();

        // Rapidly open calendar and jump into an even earlier week (2025-12-24 -> week_start=2025-12-22).
        await fireEvent.press(screen.getByTestId('home-date-button'));
        await fireEvent.press(screen.getByTestId('home-day-calendar-prev-month'));
        await fireEvent.press(screen.getByTestId('home-day-calendar-day-2025-12-24'));
        await waitFor(() => expect(pendingByWeek['2025-12-22']?.briefing.length).toBe(1));

        // Resolve the final week (2025-12-22) first, then let stale 2025-12-29 resolve afterwards.
        await act(async () => {
          pendingByWeek['2025-12-22'].briefing[0](
            makeJsonResponse(200, {
              ...BRIEFING,
              week_start_date: '2025-12-22',
              week_end_date: '2025-12-28',
              is_current_week: false,
              alignment_score: 62,
              days: [
                {
                  date: '2025-12-24',
                  status: 'completed',
                  alignment_score: 62,
                  training_score: null,
                  nutrition_score: null,
                  recovery_score: null,
                  workouts: [
                    { id: 'w-dec24', title: 'Holiday lift', duration_seconds: 1800, modalities: ['strength'], pr_count: 0 },
                  ],
                  external_activities: [],
                  nutrition: { entry_count: 0, consumed: { calories_kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 } },
                  recovery: { hrv_ms: null, sleep_minutes: null, steps: null, steps_counted: true },
                },
              ],
            }),
          );
          pendingByWeek['2025-12-22'].summary[0](
            makeJsonResponse(
              200,
              makeSummary({ week_start_date: '2025-12-22', week_end_date: '2025-12-28', sessions_count: 4 }),
            ),
          );
        });
        await waitFor(() => expect(screen.getByTestId('home-workout-session-w-dec24')).toBeOnTheScreen());

        await act(async () => {
          pendingByWeek['2025-12-29'].briefing[0](
            makeJsonResponse(200, {
              ...BRIEFING,
              week_start_date: '2025-12-29',
              week_end_date: '2026-01-04',
              is_current_week: false,
              alignment_score: 11,
              days: [
                {
                  date: '2026-01-04',
                  status: 'completed',
                  alignment_score: 11,
                  training_score: null,
                  nutrition_score: null,
                  recovery_score: null,
                  workouts: [
                    { id: 'w-stale', title: 'Stale workout', duration_seconds: null, modalities: ['strength'], pr_count: 0 },
                  ],
                  external_activities: [],
                  nutrition: { entry_count: 0, consumed: { calories_kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 } },
                  recovery: { hrv_ms: null, sleep_minutes: null, steps: null, steps_counted: true },
                },
              ],
            }),
          );
          pendingByWeek['2025-12-29'].summary[0](
            makeJsonResponse(
              200,
              makeSummary({ week_start_date: '2025-12-29', week_end_date: '2026-01-04', sessions_count: 9 }),
            ),
          );
        });

        expect(screen.getByTestId('home-workout-session-w-dec24')).toBeOnTheScreen();
        expect(screen.queryByTestId('home-workout-session-w-stale')).toBeNull();
        expect(screen.getByTestId('home-week-score')).toHaveTextContent('62 alignment');
        expect(screen.getByTestId('home-weekly-sessions')).toHaveTextContent('4');

        await fireEvent.press(screen.getByTestId('home-alignment-open-button'));
        expect(mockNavigate).toHaveBeenLastCalledWith(
          '/(app)/home/weekly-briefing?week_start=2025-12-22',
        );
      } finally {
        jest.useRealTimers();
      }
    });

    it('keeps the central dock quick-log action logging on today while Home views a past day (AC-7)', async () => {
      jest.useFakeTimers({ now: new Date('2026-12-20T20:00:00Z') });
      const tabsMock = Tabs as unknown as jest.Mock;
      const original = tabsMock.getMockImplementation()!;
      const options = { title: 'Home', tabBarButtonTestID: 'tab-home', tabBarIcon: () => null };
      const { props } = buildMockTabBarProps({ options }, { options });
      tabsMock.mockImplementation((tabs: { tabBar: (p: BottomTabBarProps) => ReactNode }) => (
        <>
          <HomeScreen />
          {tabs.tabBar(props)}
        </>
      ));
      // UTC+14: today is 2026-12-21 there.
      const kiritimatiMe = {
        ...COMPLETED_ME,
        profile: { ...COMPLETED_ME.profile!, timezone: 'Pacific/Kiritimati' },
      };
      mockFetch.mockImplementation(async (input: string | Request) => {
        const url = typeof input === 'string' ? input : input.url;
        if (url.endsWith('/v1/nutrition/diary')) {
          return makeJsonResponse(
            200,
            makeDiary({ date: '2026-12-21', today_date: '2026-12-21' }),
          );
        }
        if (url.endsWith('/v1/nutrition/diary?date=2026-12-20')) {
          return makeJsonResponse(
            200,
            makeDiary({ date: '2026-12-20', today_date: '2026-12-21' }),
          );
        }
        if (new URL(url).pathname === '/v1/workouts/summary') {
          return makeJsonResponse(200, makeSummary());
        }
        if (url.endsWith('/v1/workout-templates')) {
          return makeJsonResponse(200, []);
        }
        if (new URL(url).pathname === '/v1/observatory/weekly-briefing') {
          return makeJsonResponse(200, BRIEFING);
        }
        if (url.endsWith('/v1/workouts?limit=20')) {
          return sessionList([]);
        }
        return makeJsonResponse(200, kiritimatiMe);
      });
      signIn();

      try {
        await render(
          <HomeTestProviders>
            <AppGroupLayout />
          </HomeTestProviders>,
        );

        await waitFor(() => expect(screen.getByText('Monday, 21 December')).toBeTruthy());
        await fireEvent.press(screen.getByRole('button', { name: 'Previous day' }));
        await waitFor(() => expect(screen.getByText('Sunday, 20 December')).toBeTruthy());
        await screen.findByTestId('home-meals-add-breakfast');

        // Meal + on Home logs on the chosen past day (2026-12-20).
        await fireEvent.press(screen.getByTestId('home-meals-add-breakfast'));
        expect(mockNavigate).toHaveBeenLastCalledWith(
          '/(app)/nutrition/lookup?date=2026-12-20&slot=breakfast',
          ANCHOR,
        );

        // Central dock quick log still logs on today (2026-12-21).
        await fireEvent.press(screen.getByTestId('precision-dock-action'));
        await fireEvent.press(screen.getByTestId('quick-log-food'));
        expect(router.navigate).toHaveBeenLastCalledWith(
          '/(app)/nutrition/lookup?date=2026-12-21&slot=breakfast',
          ANCHOR,
        );
      } finally {
        tabsMock.mockImplementation(original);
        jest.useRealTimers();
      }
    });

    it('offers the logger without templates and shows an empty week in imperial units', async () => {
      mockHomeApi(
        { ...COMPLETED_ME, profile: { ...COMPLETED_ME.profile!, unit_system: 'imperial' } },
        summaryOk(),
      );
      await renderHome();

      await fireEvent.press(await screen.findByTestId('home-log-workout-button'));
      expect(mockNavigate).toHaveBeenLastCalledWith('/(app)/workouts/new', ANCHOR);
      await waitFor(() => {
        expect(screen.getByTestId('home-weekly-volume').props.children).toBe('0 lb');
      });
      expect(screen.getByTestId('home-weekly-distance').props.children).toBe('0.00 mi');
      expect(screen.queryByTestId('home-weekly-pr-tag')).toBeNull();
      expect(screen.queryByTestId('home-weekly-last-button')).toBeNull();
    });

    it('opens the session done today', async () => {
      mockHomeApi(
        COMPLETED_ME,
        summaryOk({
          last_session: { ...LAST_SESSION, performed_at: new Date().toISOString() },
        }),
      );
      await renderHome();

      await fireEvent.press(await screen.findByTestId('home-workout-open-button'));
      expect(mockNavigate).toHaveBeenLastCalledWith('/(app)/workouts/sess-9', ANCHOR);
    });

    const REQUESTS = [
      ['diary', ['home-nutrition-error', 'home-meals-error']],
      ['templates', ['home-workout-error']],
      ['briefing', ['home-alignment-error']],
      ['summary', ['home-weekly-error']],
      ['sessions', ['home-trend-list-error']],
      ['history', ['home-trend-error']],
    ] as const;
    const SKELETONS = {
      diary: 'home-nutrition-loading',
      templates: 'home-workout-loading',
      briefing: 'home-alignment-loading',
      summary: 'home-weekly-loading',
      sessions: 'home-trend-loading',
      history: 'home-trend-loading',
    };
    const ALL_ERRORS = REQUESTS.flatMap(([, ids]) => [...ids]);

    function mockOne(broken: (typeof REQUESTS)[number][0], answer: () => Response) {
      mockHomeApi(
        COMPLETED_ME,
        broken === 'summary' ? answer : summaryOk(),
        broken === 'diary' ? answer : undefined,
        broken === 'templates' ? answer : undefined,
        broken === 'briefing' ? answer : undefined,
        broken === 'sessions' ? answer : () => sessionList([SESSION]),
        broken === 'history' ? answer : undefined,
      );
    }

    it.each(REQUESTS)('shows and retries a failed %s request on its own', async (name, errors) => {
      mockOne(name, failure(`${name} offline.`));
      await renderHome();

      await screen.findByTestId(errors[0]);
      for (const testID of ALL_ERRORS) {
        expect(Boolean(screen.queryByTestId(testID))).toBe(
          (errors as readonly string[]).includes(testID),
        );
      }

      // Only the failed request answers differently now.
      mockHomeApi(
        COMPLETED_ME,
        summaryOk(),
        undefined,
        undefined,
        undefined,
        () => sessionList([SESSION]),
      );
      await fireEvent.press(screen.getByTestId(`${errors[0]}-retry`));
      await waitFor(() => expect(screen.queryByTestId(errors[0])).toBeNull());
    });

    it.each(REQUESTS)('shows no error for a 401 from the %s request', async (name) => {
      mockOne(name, () =>
        makeJsonResponse(401, {
          error: { code: 'unauthorized', message: 'Session expired.', details: null },
        }),
      );
      await renderHome();
      // The skeleton goes once the response is handled, so "no error" is not just "not yet".
      await waitFor(() => expect(screen.queryByTestId(SKELETONS[name])).toBeNull());

      for (const testID of ALL_ERRORS) {
        expect(screen.queryByTestId(testID)).toBeNull();
      }
      expect(screen.queryByTestId('home-trend-empty')).toBeNull();
    });

    it('asks for the latest 20 sessions and shows the empty trend without any', async () => {
      mockHomeApi(COMPLETED_ME, summaryOk());
      await renderHome();

      expect(await screen.findByTestId('home-trend-empty')).toHaveTextContent(
        'Log a workout to see your trend here',
      );
      const urls = mockFetch.mock.calls.map(([input]) =>
        typeof input === 'string' ? input : (input as Request).url,
      );
      expect(urls.filter((url) => /\/v1\/workouts\?/.test(url))).toEqual([
        expect.stringMatching(/\/v1\/workouts\?limit=20$/),
      ]);
    });

    it('reloads on focus and keeps the data when the reload fails', async () => {
      let sessions = 1;
      mockHomeApi(COMPLETED_ME, () => makeJsonResponse(200, makeSummary({ sessions_count: sessions })));
      await renderHome();
      await waitFor(() => {
        expect(screen.getByTestId('home-weekly-sessions').props.children).toBe('1');
      });

      sessions = 2;
      await refocus();
      await waitFor(() => {
        expect(screen.getByTestId('home-weekly-sessions').props.children).toBe('2');
      });

      mockHomeApi(COMPLETED_ME, failure('Telemetry offline.'));
      await refocus();
      await screen.findByTestId('home-weekly-error');
      expect(screen.getByTestId('home-weekly-sessions').props.children).toBe('2');
    });
  });

  describe('(app)/nutrition stack & Diary | Meals | Foods shell', () => {
    it('exports unstable_settings with initialRouteName index and syncs SegmentedControl with ?view=', async () => {
      expect(nutritionUnstableSettings).toEqual({ initialRouteName: 'index' });

      (useLocalSearchParams as jest.Mock).mockReturnValue({});
      const defaultView = await render(
        <SafeAreaProvider initialMetrics={INITIAL_SAFE_AREA_METRICS}>
          <ThemeProvider>
            <NutritionScreen />
          </ThemeProvider>
        </SafeAreaProvider>,
      );

      expect(screen.getByTestId('nutrition-view-diary').props.accessibilityState).toMatchObject({
        checked: true,
      });
      expect(screen.getByTestId('nutrition-panel-diary')).toBeTruthy();

      await fireEvent.press(screen.getByTestId('nutrition-view-meals'));
      expect(mockSetParams).toHaveBeenCalledWith({ view: 'meals' });

      await fireEvent.press(screen.getByTestId('nutrition-view-foods'));
      expect(mockSetParams).toHaveBeenCalledWith({ view: 'foods' });
      await defaultView.unmount();

      (useLocalSearchParams as jest.Mock).mockReturnValue({ view: 'foods' });
      await render(
        <SafeAreaProvider initialMetrics={INITIAL_SAFE_AREA_METRICS}>
          <ThemeProvider>
            <NutritionScreen />
          </ThemeProvider>
        </SafeAreaProvider>,
      );

      expect(screen.getByTestId('nutrition-view-foods').props.accessibilityState).toMatchObject({
        checked: true,
      });
      expect(screen.getByTestId('nutrition-panel-foods')).toBeTruthy();
    });
  });
});
