import type {
  MeResponse,
  NutritionDailySummaryResponse,
  WeeklyObservatoryBriefingResponse,
  WorkoutSummaryResponse,
} from '@elumia/api-client';
import type { Session } from '@supabase/supabase-js';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import {
  useFocusEffect,
  useLocalSearchParams,
  usePathname,
  useRouter,
  useSegments,
} from 'expo-router';
import { type BottomTabBarProps, Tabs } from 'expo-router/js-tabs';
import type { ReactNode } from 'react';
import { Appearance, Dimensions, Platform, Pressable, StyleSheet, Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import RootLayout from '@/app/_layout';
import AppGroupLayout, { PrecisionDock, unstable_settings } from '@/app/(app)/_layout';
import HomeScreen from '@/app/(app)/home';
import { unstable_settings as nutritionUnstableSettings } from '@/app/(app)/nutrition/_layout';
import NutritionScreen from '@/app/(app)/nutrition/index';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { clearCachedAppearance, writeCachedAppearance } from '@/features/theme/appearance-storage';
import { ThemeProvider, useTheme } from '@/features/theme/ThemeProvider';
import { DARK_THEME_PALETTES, LIGHT_THEME_PALETTES } from '@/features/theme/tokens';
import { supabase } from '@/lib/supabase';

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

function makeNutritionSummary(
  overrides: Partial<NutritionDailySummaryResponse> = {},
): NutritionDailySummaryResponse {
  return {
    date: '2026-12-20',
    timezone: 'UTC',
    targets_configured: false,
    targets: null,
    consumed: {
      calories_kcal: 0,
      protein_g: 0,
      carbs_g: 0,
      fat_g: 0,
    },
    entry_count: 0,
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

function ThemePreviewControls() {
  const { previewAppearance } = useTheme();
  return (
    <Pressable
      testID="trigger-preview-dark-cassiopeia"
      onPress={() =>
        previewAppearance({
          themeMode: 'dark',
          darkTheme: 'cassiopeia',
          lightTheme: 'lyra',
        })
      }
    >
      <Text>Preview Dark Cassiopeia</Text>
    </Pressable>
  );
}

function HomeTestProviders({ children }: { children: ReactNode }) {
  return (
    <SafeAreaProvider initialMetrics={INITIAL_SAFE_AREA_METRICS}>
      <ThemeProvider>
        <AuthProvider>{children}</AuthProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

function buildMockTabBarProps(
  homeProps: {
    options: {
      title: string;
      tabBarButtonTestID: string;
      tabBarIcon: (args: { focused: boolean; color: string; size: number }) => ReactNode;
    };
  },
  profileProps: {
    options: {
      title: string;
      tabBarButtonTestID: string;
      tabBarIcon: (args: { focused: boolean; color: string; size: number }) => ReactNode;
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

describe('Unified (app) Precision Dock, Root Guard, and HomeScreen', () => {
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
    nutritionSummary: () => Response = () => makeJsonResponse(200, makeNutritionSummary()),
  ) {
    mockFetch.mockImplementation(async (input: string | Request) => {
      const url = typeof input === 'string' ? input : input.url;
      if (url.endsWith('/v1/workouts/summary')) {
        return summary();
      }
      if (url.endsWith('/v1/nutrition/summary')) {
        return nutritionSummary();
      }
      if (url.endsWith('/v1/observatory/weekly-briefing')) {
        return makeJsonResponse(200, BRIEFING);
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

  describe('(app)/_layout.tsx Style A Precision Dock configuration', () => {
    it('exports unstable_settings with initialRouteName home, registers 4 approved tabs, and renders Precision Dock tokens', async () => {
      expect(unstable_settings).toEqual({ initialRouteName: 'home' });
      writeCachedAppearance({
        themeMode: 'dark',
        darkTheme: 'kepler',
        lightTheme: 'aurora',
      });
      const palette = DARK_THEME_PALETTES.kepler;

      await render(
        <ThemeProvider>
          <AppGroupLayout />
        </ThemeProvider>,
      );

      const container = screen.getByTestId('app-tabs-container');
      expect(StyleSheet.flatten(container.props.style)).toMatchObject({
        backgroundColor: palette.void,
      });

      const tabsMock = Tabs as unknown as jest.Mock;
      const screenMock = Tabs.Screen as unknown as jest.Mock;
      expect(tabsMock).toHaveBeenCalledTimes(1);
      const tabsProps = tabsMock.mock.calls[0][0] as {
        initialRouteName?: unknown;
        tabBar: (props: BottomTabBarProps) => ReactNode;
        screenOptions: {
          headerShown: boolean;
          sceneStyle: { backgroundColor: string };
          tabBarActiveTintColor: string;
          tabBarInactiveTintColor: string;
        };
      };

      expect('initialRouteName' in tabsProps).toBe(false);
      expect(tabsProps.screenOptions.headerShown).toBe(false);
      expect(tabsProps.screenOptions.sceneStyle).toEqual({ backgroundColor: palette.void });
      expect(tabsProps.screenOptions.tabBarActiveTintColor).toBe(palette.brandAmber);
      expect(tabsProps.screenOptions.tabBarInactiveTintColor).toBe(palette.inkSecondary);
      expect(typeof tabsProps.tabBar).toBe('function');

      expect(screenMock).toHaveBeenCalledTimes(4);
      const homeProps = screenMock.mock.calls[0][0] as {
        name: string;
        options: {
          title: string;
          tabBarButtonTestID: string;
          tabBarIcon: (args: { focused: boolean; color: string; size: number }) => ReactNode;
        };
      };
      const workoutsProps = screenMock.mock.calls[1][0] as {
        name: string;
        options: {
          title: string;
          tabBarButtonTestID: string;
          tabBarIcon: (args: { focused: boolean; color: string; size: number }) => ReactNode;
        };
      };
      const nutritionProps = screenMock.mock.calls[2][0] as {
        name: string;
        options: {
          title: string;
          tabBarButtonTestID: string;
          tabBarIcon: (args: { focused: boolean; color: string; size: number }) => ReactNode;
        };
      };
      const profileProps = screenMock.mock.calls[3][0] as {
        name: string;
        options: {
          title: string;
          tabBarButtonTestID: string;
          tabBarIcon: (args: { focused: boolean; color: string; size: number }) => ReactNode;
        };
      };

      expect(homeProps.name).toBe('home');
      expect(homeProps.options.title).toBe('Home');
      expect(homeProps.options.tabBarButtonTestID).toBe('tab-home');

      expect(workoutsProps.name).toBe('workouts');
      expect(workoutsProps.options.title).toBe('Workouts');
      expect(workoutsProps.options.tabBarButtonTestID).toBe('tab-workouts');

      expect(nutritionProps.name).toBe('nutrition');
      expect(nutritionProps.options.title).toBe('Nutrition');
      expect(nutritionProps.options.tabBarButtonTestID).toBe('tab-nutrition');
      expect(typeof nutritionProps.options.tabBarIcon).toBe('function');

      expect(profileProps.name).toBe('profile');
      expect(profileProps.options.title).toBe('Profile');
      expect(profileProps.options.tabBarButtonTestID).toBe('tab-profile');

      const { props: tabBarProps, emitMock, navigateToTabMock } = buildMockTabBarProps(
        homeProps,
        profileProps,
        0,
        workoutsProps.options,
        nutritionProps.options,
      );

      await render(
        <ThemeProvider>
          <PrecisionDock {...tabBarProps} />
        </ThemeProvider>,
      );

      const dock = screen.getByTestId('precision-dock');
      expect(StyleSheet.flatten(dock.props.style)).toMatchObject({
        height: 56,
        backgroundColor: palette.surface,
      });

      const homeTab = screen.getByTestId('tab-home');
      expect(homeTab.props.accessibilityState).toMatchObject({ selected: true });
      expect(StyleSheet.flatten(homeTab.props.style)).toMatchObject({
        backgroundColor: palette.brandAmberTint,
        paddingHorizontal: 4,
      });
      const activeIndicator = screen.getByTestId('tab-home-active-indicator');
      expect(StyleSheet.flatten(activeIndicator.props.style)).toMatchObject({
        height: 2,
        backgroundColor: palette.brandAmber,
      });

      const nutritionTab = screen.getByTestId('tab-nutrition');
      expect(nutritionTab.props.accessibilityState).toMatchObject({ selected: false });
      expect(screen.getByTestId('tab-nutrition-label').props.children).toBe('Nutrition');
      expect(StyleSheet.flatten(nutritionTab.props.style)).toMatchObject({
        paddingHorizontal: 4,
        borderLeftWidth: 1,
        borderLeftColor: palette.hairline,
      });

      const profileTab = screen.getByTestId('tab-profile');
      expect(profileTab.props.accessibilityState).toMatchObject({ selected: false });
      expect(StyleSheet.flatten(profileTab.props.style)).toMatchObject({
        borderLeftWidth: 1,
        borderLeftColor: palette.hairline,
      });
      expect(screen.queryByTestId('tab-profile-active-indicator')).toBeNull();

      await fireEvent.press(profileTab);
      expect(emitMock).toHaveBeenCalledWith({
        type: 'tabPress',
        target: 'profile-key',
        canPreventDefault: true,
      });
      expect(navigateToTabMock).toHaveBeenCalledWith('profile-key');
    });

    it('centers Precision Dock cleanly on wide Web viewports only', async () => {
      Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
      try {
        Dimensions.set({
          window: {
            width: 1024,
            height: 768,
            scale: 1,
            fontScale: 1,
          },
        });

        await render(
          <ThemeProvider>
            <AppGroupLayout />
          </ThemeProvider>,
        );

        const screenMock = Tabs.Screen as unknown as jest.Mock;
        const homeProps = screenMock.mock.calls[0][0];
        const profileProps = screenMock.mock.calls[3][0];
        const { props: tabBarProps } = buildMockTabBarProps(homeProps, profileProps, 3);

        const wideDockRender = await render(
          <ThemeProvider>
            <PrecisionDock {...tabBarProps} />
          </ThemeProvider>,
        );

        expect(StyleSheet.flatten(screen.getByTestId('precision-dock').props.style)).toMatchObject({
          maxWidth: 600,
          alignSelf: 'center',
          borderWidth: 1,
          borderRadius: 2,
          height: 56,
        });
        await wideDockRender.unmount();

        Dimensions.set({
          window: {
            width: 390,
            height: 844,
            scale: 1,
            fontScale: 1,
          },
        });

        const narrowDockRender = await render(
          <ThemeProvider>
            <PrecisionDock {...tabBarProps} />
          </ThemeProvider>,
        );

        const narrowStyle = StyleSheet.flatten(screen.getByTestId('precision-dock').props.style);
        expect(narrowStyle).toMatchObject({
          borderTopWidth: 1,
          height: 56,
        });
        expect(narrowStyle.maxWidth).toBeUndefined();
        await narrowDockRender.unmount();
      } finally {
        Dimensions.set({ window: originalWindow });
      }
    });

    it('hides the Precision Dock on workout detail/logger routes and nested nutrition routes only', async () => {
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
            <PrecisionDock {...props} />
          </ThemeProvider>,
        );
        expect(Boolean(screen.queryByTestId('precision-dock'))).toBe(visible);
        await view.unmount();
      }
    });
  });

  describe('HomeScreen', () => {
    it('renders ElumiaLogo, greeting, avatar, ObservatoryCard telemetry, live space theme updates, preferences card, and Profile CTA', async () => {
      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: MOCK_SESSION },
        error: null,
      });
      mockHomeApi(COMPLETED_ME, () => makeJsonResponse(200, makeSummary()));

      await render(
        <HomeTestProviders>
          <ThemePreviewControls />
          <HomeScreen />
        </HomeTestProviders>,
      );

      await waitFor(() => {
        expect(screen.getByTestId('home-greeting').props.children).toEqual([
          'Welcome back, ',
          'Ada Lovelace',
        ]);
      });

      expect(screen.getByTestId('home-logo')).toBeTruthy();
      expect(screen.getByTestId('home-email').props.children).toBe('ada@example.com');
      expect(screen.getByTestId('home-avatar-image').props.source).toEqual({
        uri: 'https://api.dicebear.com/9.x/bottts-neutral/png?seed=ada1234567890abc&size=128',
      });

      expect(screen.getByTestId('home-alignment-card-code').props.children).toBe(
        'OBS.00 // WEEKLY ALIGNMENT',
      );
      expect(screen.getByTestId('home-daily-nutrition-card-code').props.children).toBe(
        'SEC.01 // DAILY NUTRITION',
      );
      expect(screen.getByTestId('home-weekly-summary-card-code').props.children).toBe(
        'SEC.02 // WEEKLY TELEMETRY',
      );
      expect(screen.getByTestId('home-preferences-card-code').props.children).toBe(
        'SEC.03 // ACCOUNT & THEME',
      );
      expect(screen.getByTestId('home-pref-locale').props.children).toBe('en-US');
      expect(screen.getByTestId('home-pref-timezone').props.children).toBe('UTC');
      expect(screen.getByTestId('home-pref-units').props.children).toBe('Metric');
      expect(screen.getByTestId('home-pref-theme').props.children).toBe('System');
      expect(screen.getByTestId('home-pref-dark-theme').props.children).toBe('Umbra');
      expect(screen.getByTestId('home-pref-light-theme').props.children).toBe('Aphelion');
      expect(
        StyleSheet.flatten(screen.getByTestId('home-pref-light-theme-dot').props.style),
      ).toMatchObject({
        backgroundColor: LIGHT_THEME_PALETTES.aphelion.accentPrimary,
      });

      expect(screen.queryByTestId('home-workspace-ready-card')).toBeNull();
      expect(screen.queryByTestId('home-specimen-controls-card')).toBeNull();

      // Live ThemeProvider preview immediately updates HomeScreen theme summary and swatch dots.
      await fireEvent.press(screen.getByTestId('trigger-preview-dark-cassiopeia'));
      expect(screen.getByTestId('home-pref-theme').props.children).toBe('Dark');
      expect(screen.getByTestId('home-pref-dark-theme').props.children).toBe('Cassiopeia');
      expect(screen.getByTestId('home-pref-light-theme').props.children).toBe('Lyra');
      expect(
        StyleSheet.flatten(screen.getByTestId('home-pref-dark-theme-dot').props.style),
      ).toMatchObject({
        backgroundColor: DARK_THEME_PALETTES.cassiopeia.accentPrimary,
      });

      await fireEvent.press(screen.getByTestId('home-open-profile-button'));
      expect(mockNavigate).toHaveBeenCalledWith('/(app)/profile');
    });

    async function renderHome(me: MeResponse, summary: () => Response) {
      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: MOCK_SESSION },
        error: null,
      });
      mockHomeApi(me, summary);
      await render(
        <HomeTestProviders>
          <HomeScreen />
        </HomeTestProviders>,
      );
    }

    it('renders weekly telemetry in metric units and navigates to logger, history, and last session', async () => {
      await renderHome(COMPLETED_ME, () =>
        makeJsonResponse(
          200,
          makeSummary({
            sessions_count: 3,
            total_volume_kg: 12450,
            total_distance_km: 5,
            weekly_streak_weeks: 4,
            pr_count_this_week: 2,
            last_session: {
              id: 'sess-9',
              title: 'Push Day',
              performed_at: '2026-12-15T10:00:00Z',
              duration_seconds: 3600,
              exercise_count: 2,
              set_count: 6,
              modalities: ['strength'],
              total_volume_kg: 3000,
              total_distance_km: 0,
              pr_count: 0,
            },
          }),
        ),
      );

      await waitFor(() => {
        expect(screen.getByTestId('home-weekly-sessions').props.children).toBe('3');
      });
      expect(screen.getByTestId('home-weekly-volume').props.children).toBe('12,450 kg');
      expect(screen.getByTestId('home-weekly-distance').props.children).toBe('5.00 km');
      expect(screen.getByTestId('home-weekly-summary-card-telemetry').props.children).toBe(
        '2026-12-14 .. 2026-12-20',
      );
      expect(screen.getByTestId('home-weekly-streak-tag-text').props.children).toBe('[streak: 4w]');
      expect(screen.getByTestId('home-weekly-pr-tag-text').props.children).toBe('[pr: ★ 2]');

      await fireEvent.press(screen.getByTestId('home-log-workout-button'));
      expect(mockNavigate).toHaveBeenLastCalledWith('/(app)/workouts/new', { withAnchor: true });
      await fireEvent.press(screen.getByTestId('home-history-button'));
      expect(mockNavigate).toHaveBeenLastCalledWith('/(app)/workouts?view=history');
      await fireEvent.press(screen.getByTestId('home-weekly-last-button'));
      expect(mockNavigate).toHaveBeenLastCalledWith('/(app)/workouts/sess-9', {
        withAnchor: true,
      });
    });

    it('renders the empty week in imperial units without PR tag or last-session row', async () => {
      await renderHome(
        {
          ...COMPLETED_ME,
          profile: { ...COMPLETED_ME.profile!, unit_system: 'imperial' },
        },
        () => makeJsonResponse(200, makeSummary()),
      );

      await waitFor(() => {
        expect(screen.getByTestId('home-weekly-volume').props.children).toBe('0 lb');
      });
      expect(screen.getByTestId('home-weekly-sessions').props.children).toBe('0');
      expect(screen.getByTestId('home-weekly-distance').props.children).toBe('0.00 mi');
      expect(screen.getByTestId('home-weekly-status-tag-text').props.children).toBe(
        '[status: awaiting log]',
      );
      expect(screen.queryByTestId('home-weekly-pr-tag')).toBeNull();
      expect(screen.queryByTestId('home-weekly-last-button')).toBeNull();
    });

    it('refetches the summary when Home regains focus', async () => {
      let sessions = 1;
      await renderHome(COMPLETED_ME, () =>
        makeJsonResponse(200, makeSummary({ sessions_count: sessions })),
      );
      await waitFor(() => {
        expect(screen.getByTestId('home-weekly-sessions').props.children).toBe('1');
      });

      sessions = 2;
      // Refocus runs every card's effect, so the test does not depend on their order.
      const effects = new Set(jest.mocked(useFocusEffect).mock.calls.map(([effect]) => effect));
      await act(async () => {
        effects.forEach((effect) => effect());
      });
      await waitFor(() => {
        expect(screen.getByTestId('home-weekly-sessions').props.children).toBe('2');
      });
    });

    it('shows a retryable banner when the summary fails and recovers on retry', async () => {
      let attempts = 0;
      await renderHome(COMPLETED_ME, () => {
        attempts += 1;
        return attempts === 1
          ? makeJsonResponse(503, {
              error: { code: 'unavailable', message: 'Telemetry offline.', details: null },
            })
          : makeJsonResponse(200, makeSummary({ sessions_count: 1 }));
      });

      await waitFor(() => {
        expect(screen.getByTestId('home-weekly-error-message').props.children).toBe(
          'Telemetry offline.',
        );
      });
      await fireEvent.press(screen.getByTestId('home-weekly-error-retry'));
      await waitFor(() => {
        expect(screen.getByTestId('home-weekly-sessions').props.children).toBe('1');
      });
      expect(screen.queryByTestId('home-weekly-error')).toBeNull();
    });

    it('keeps the other cards working when the weekly briefing fails', async () => {
      await renderHome(COMPLETED_ME, () => makeJsonResponse(200, makeSummary({ sessions_count: 3 })));
      const answer = mockFetch.getMockImplementation() as (input: string | Request) => Promise<Response>;
      mockFetch.mockImplementation(async (input: string | Request) => {
        const url = typeof input === 'string' ? input : input.url;
        return url.endsWith('/v1/observatory/weekly-briefing')
          ? makeJsonResponse(503, { detail: 'unavailable' })
          : answer(input);
      });
      await act(async () => {
        for (const [effect] of (useFocusEffect as jest.Mock).mock.calls) effect();
      });

      await waitFor(() => {
        expect(screen.getByTestId('home-alignment-error')).toBeTruthy();
        expect(screen.getByTestId('home-weekly-sessions').props.children).toBe('3');
      });
      expect(screen.getByTestId('home-daily-nutrition-card')).toBeTruthy();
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
        selected: true,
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
        selected: true,
      });
      expect(screen.getByTestId('nutrition-panel-foods')).toBeTruthy();
    });
  });
});
