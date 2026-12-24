import type {
  MeResponse,
  NutritionDailySummaryResponse,
  NutritionTargetsEnvelopeResponse,
  NutritionTargetsResponse,
  WeeklyObservatoryBriefingResponse,
  WorkoutSummaryResponse,
} from '@elumia/api-client';
import type { Session } from '@supabase/supabase-js';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useFocusEffect, useNavigation, useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { Appearance, StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import HomeScreen from '@/app/(app)/home';
import NutritionTargetsScreen from '@/app/(app)/nutrition/targets';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { clearCachedAppearance, writeCachedAppearance } from '@/features/theme/appearance-storage';
import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { DARK_THEME_PALETTES, LIGHT_THEME_PALETTES } from '@/features/theme/tokens';
import { supabase } from '@/lib/supabase';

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

const COMPLETED_ME: MeResponse = {
  user_id: '11111111-1111-1111-1111-111111111111',
  onboarding_state: 'completed',
  profile: {
    display_name: 'Ada Lovelace',
    locale: 'en-US',
    timezone: 'UTC',
    unit_system: 'metric',
    avatar_url: 'https://api.dicebear.com/9.x/bottts-neutral/png?seed=ada1234567890abc&size=128',
    theme_mode: 'light',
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

function makeWorkoutSummary(): WorkoutSummaryResponse {
  return {
    timezone: 'UTC',
    week_start_date: '2026-12-14',
    week_end_date: '2026-12-20',
    sessions_count: 1,
    total_volume_kg: 1200,
    total_distance_km: 0,
    weekly_streak_weeks: 1,
    pr_count_this_week: 0,
    last_session: null,
  };
}

function makeTargets(overrides: Partial<NutritionTargetsResponse> = {}): NutritionTargetsResponse {
  return {
    calories_kcal: 2000,
    protein_g: 150,
    carbs_g: 220,
    fat_g: 65,
    created_at: '2026-12-20T08:00:00Z',
    updated_at: '2026-12-20T08:00:00Z',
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

function makeBriefing(): WeeklyObservatoryBriefingResponse {
  const empty = { score: null, effective_weight_pct: 0 };
  return {
    timezone: 'UTC',
    week_start_date: '2026-12-14',
    week_end_date: '2026-12-20',
    is_current_week: true,
    alignment_score: null,
    previous_week_alignment_score: null,
    delta_vs_previous_week: null,
    training: {
      ...empty,
      sessions_count: 0,
      weekly_workout_target: 4,
      total_volume_kg: 0,
      total_distance_km: 0,
      pr_count: 0,
    },
    nutrition: {
      ...empty,
      targets_configured: false,
      logged_days: 0,
      elapsed_days: 1,
      avg_calories_kcal: null,
      target_calories_kcal: null,
      avg_protein_g: null,
      target_protein_g: null,
    },
    recovery: {
      ...empty,
      sleep: { ...empty, days_count: 0, avg_minutes: null },
      hrv: { ...empty, days_count: 0, avg_ms: null, baseline_ms: null },
      steps: { ...empty, days_count: 0, avg_steps: null, daily_step_target: 8000 },
    },
    days: [],
  };
}

function TestProviders({ children }: { children: ReactNode }) {
  return (
    <SafeAreaProvider initialMetrics={INITIAL_SAFE_AREA_METRICS}>
      <ThemeProvider>
        <AuthProvider>{children}</AuthProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

describe('Home DailyNutritionCard & (app)/nutrition/targets', () => {
  const originalFetch = globalThis.fetch;
  let mockFetch: jest.Mock;
  let mockNavigate: jest.Mock;
  let mockReplace: jest.Mock;
  let mockBack: jest.Mock;
  let mockDismissAll: jest.Mock;
  let mockCanGoBack: jest.Mock;

  beforeEach(async () => {
    await clearCachedAppearance();
    jest.clearAllMocks();
    jest.spyOn(Appearance, 'getColorScheme').mockReturnValue('light');

    mockFetch = jest.fn();
    globalThis.fetch = mockFetch as unknown as typeof fetch;

    mockNavigate = jest.fn();
    mockReplace = jest.fn();
    mockBack = jest.fn();
    mockDismissAll = jest.fn();
    mockCanGoBack = jest.fn(() => true);

    (useRouter as jest.Mock).mockReturnValue({
      push: jest.fn(),
      replace: mockReplace,
      navigate: mockNavigate,
      back: mockBack,
      dismissAll: mockDismissAll,
      canGoBack: mockCanGoBack,
    });
    (useNavigation as jest.Mock).mockReturnValue({
      getState: () => ({ routes: [{ name: 'index' }] }),
      getParent: () => ({ getState: () => ({ routes: [{ name: 'home' }] }) }),
    });

    (supabase.auth.getSession as jest.Mock).mockResolvedValue({
      data: { session: MOCK_SESSION },
      error: null,
    });
    (supabase.auth.onAuthStateChange as jest.Mock).mockImplementation(() => ({
      data: { subscription: { unsubscribe: jest.fn() } },
    }));
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(() => {
    globalThis.fetch = originalFetch;
  });

  describe('HomeScreen SEC.01 -> SEC.02 -> SEC.03 and DailyNutritionCard', () => {
    function setupHomeFetch(nutritionHandler: () => Response) {
      mockFetch.mockImplementation(async (input: string | Request) => {
        const url = typeof input === 'string' ? input : input.url;
        if (url.endsWith('/v1/nutrition/summary')) {
          return nutritionHandler();
        }
        if (url.endsWith('/v1/workouts/summary')) {
          return makeJsonResponse(200, makeWorkoutSummary());
        }
        if (url.endsWith('/v1/observatory/weekly-briefing')) {
          return makeJsonResponse(200, makeBriefing());
        }
        return makeJsonResponse(200, COMPLETED_ME);
      });
    }

    it('renders OBS.00 -> SEC.01 // DAILY NUTRITION -> SEC.02 // WEEKLY TELEMETRY -> SEC.03 // ACCOUNT & THEME in order', async () => {
      setupHomeFetch(() => makeJsonResponse(200, makeNutritionSummary()));

      const rendered = await render(
        <TestProviders>
          <HomeScreen />
        </TestProviders>,
      );

      await waitFor(() => {
        expect(screen.getByTestId('home-daily-nutrition-card-telemetry').props.children).toBe(
          '2026-12-20',
        );
      });

      const treeText = JSON.stringify(rendered.toJSON());
      const obsIndex = treeText.indexOf('OBS.00 // WEEKLY ALIGNMENT');
      const sec01Index = treeText.indexOf('SEC.01 // DAILY NUTRITION');
      const sec02Index = treeText.indexOf('SEC.02 // WEEKLY TELEMETRY');
      const sec03Index = treeText.indexOf('SEC.03 // ACCOUNT & THEME');
      expect(obsIndex).toBeGreaterThan(-1);
      expect(sec01Index).toBeGreaterThan(obsIndex);
      expect(sec02Index).toBeGreaterThan(sec01Index);
      expect(sec03Index).toBeGreaterThan(sec02Index);
    });

    it('renders unconfigured state without 404 and routes + Log Food and Set Targets', async () => {
      setupHomeFetch(() =>
        makeJsonResponse(
          200,
          makeNutritionSummary({
            targets_configured: false,
            targets: null,
            consumed: {
              calories_kcal: 420.6,
              protein_g: 32.4,
              carbs_g: 41.2,
              fat_g: 12.1,
            },
            entry_count: 1,
          }),
        ),
      );

      await render(
        <TestProviders>
          <HomeScreen />
        </TestProviders>,
      );

      await waitFor(() => {
        expect(screen.getByTestId('home-nutrition-targets-tag-text').props.children).toBe(
          '[targets: unconfigured]',
        );
      });

      expect(screen.getByTestId('home-nutrition-kcal').props.children).toBe('421');
      expect(screen.getByTestId('home-nutrition-kcal-target').props.children).toBe('—');
      expect(screen.getByTestId('home-nutrition-protein').props.children).toBe('32');
      expect(screen.getByTestId('home-nutrition-protein-target').props.children).toBe('—');
      expect(screen.getByTestId('home-nutrition-carbs').props.children).toBe('41');
      expect(screen.getByTestId('home-nutrition-fat').props.children).toBe('12');
      expect(screen.queryByTestId('home-nutrition-diary-button')).toBeNull();

      await fireEvent.press(screen.getByTestId('home-log-food-button'));
      expect(mockNavigate).toHaveBeenLastCalledWith('/(app)/nutrition/lookup?slot=breakfast', {
        withAnchor: true,
      });

      await fireEvent.press(screen.getByTestId('home-set-targets-button'));
      expect(mockNavigate).toHaveBeenLastCalledWith('/(app)/nutrition/targets', {
        withAnchor: true,
      });
    });

    it('renders configured targets within 90..110% with amber tag and opens Diary', async () => {
      setupHomeFetch(() =>
        makeJsonResponse(
          200,
          makeNutritionSummary({
            targets_configured: true,
            targets: makeTargets(),
            consumed: {
              calories_kcal: 1900,
              protein_g: 150,
              carbs_g: 110,
              fat_g: 32.5,
            },
            entry_count: 3,
          }),
        ),
      );
      // A leftover lookup screen is only visible in the parent tabs state, not the Home stack.
      (useNavigation as jest.Mock).mockReturnValue({
        getState: () => ({ routes: [{ name: 'index' }] }),
        getParent: () => ({
          getState: () => ({
            routes: [
              { name: 'nutrition', state: { routes: [{ name: 'index' }, { name: 'lookup' }] } },
            ],
          }),
        }),
      });

      await render(
        <TestProviders>
          <HomeScreen />
        </TestProviders>,
      );

      await waitFor(() => {
        expect(screen.getByTestId('home-nutrition-kcal-tag-text').props.children).toBe(
          '[kcal: 1900 / 2000]',
        );
      });

      const palette = LIGHT_THEME_PALETTES.aphelion;
      expect(
        StyleSheet.flatten(screen.getByTestId('home-nutrition-kcal-tag-dot').props.style),
      ).toMatchObject({ backgroundColor: palette.brandAmber });
      expect(screen.getByTestId('home-nutrition-entries-tag-text').props.children).toBe(
        '[entries: 3]',
      );
      expect(
        StyleSheet.flatten(screen.getByTestId('home-nutrition-entries-tag-dot').props.style),
      ).toMatchObject({ backgroundColor: palette.accentPrimary });

      expect(screen.getByTestId('home-nutrition-kcal').props.children).toBe('1900');
      expect(screen.getByTestId('home-nutrition-kcal-target').props.children).toBe('/ 2000');
      expect(
        StyleSheet.flatten(screen.getByTestId('home-nutrition-kcal-bar').props.style),
      ).toMatchObject({
        backgroundColor: palette.brandAmber,
        width: '95%',
      });

      await fireEvent.press(screen.getByTestId('home-nutrition-diary-button'));
      expect(mockNavigate).toHaveBeenLastCalledWith('/(app)/nutrition?view=diary');
      expect(mockDismissAll).toHaveBeenCalledTimes(1);
    });

    it('uses warn token and clamps width at 100% when exceeding 110% of calorie target across themes', async () => {
      writeCachedAppearance({
        themeMode: 'dark',
        darkTheme: 'kepler',
        lightTheme: 'aphelion',
      });
      const palette = DARK_THEME_PALETTES.kepler;

      setupHomeFetch(() =>
        makeJsonResponse(
          200,
          makeNutritionSummary({
            targets_configured: true,
            targets: makeTargets({ calories_kcal: 2000 }),
            consumed: {
              calories_kcal: 2400,
              protein_g: 160,
              carbs_g: 250,
              fat_g: 80,
            },
            entry_count: 4,
          }),
        ),
      );

      await render(
        <TestProviders>
          <HomeScreen />
        </TestProviders>,
      );

      await waitFor(() => {
        expect(screen.getByTestId('home-nutrition-kcal-tag-text').props.children).toBe(
          '[kcal: 2400 / 2000]',
        );
      });

      expect(
        StyleSheet.flatten(screen.getByTestId('home-nutrition-kcal-tag-dot').props.style),
      ).toMatchObject({ backgroundColor: palette.accentPrimary });
      expect(
        StyleSheet.flatten(screen.getByTestId('home-nutrition-kcal-bar').props.style),
      ).toMatchObject({
        backgroundColor: palette.warn,
        width: '100%',
      });
    });

    it('shows retryable error banner on 503, ignores 401 on logout, and refetches on focus', async () => {
      let attempts = 0;
      setupHomeFetch(() => {
        attempts += 1;
        if (attempts === 1) {
          return makeJsonResponse(503, {
            error: { code: 'unavailable', message: 'Nutrition summary offline.', details: null },
          });
        }
        return makeJsonResponse(200, makeNutritionSummary({ entry_count: attempts }));
      });

      await render(
        <TestProviders>
          <HomeScreen />
        </TestProviders>,
      );

      await waitFor(() => {
        expect(screen.getByTestId('home-nutrition-error-message').props.children).toBe(
          'Nutrition summary offline.',
        );
      });

      await fireEvent.press(screen.getByTestId('home-nutrition-error-retry'));
      await waitFor(() => {
        expect(screen.queryByTestId('home-nutrition-error')).toBeNull();
      });

      // Refocus runs every card's effect, so the test does not depend on their order.
      const focusEffects = new Set(
        jest.mocked(useFocusEffect).mock.calls.map(([effect]) => effect),
      );
      const refocus = () => focusEffects.forEach((effect) => effect());

      await act(async () => {
        refocus();
      });

      await waitFor(() => {
        expect(attempts).toBeGreaterThanOrEqual(3);
      });

      // 401 during logout transition must not render an error banner.
      setupHomeFetch(() =>
        makeJsonResponse(401, {
          error: { code: 'unauthorized', message: 'Session expired.', details: null },
        }),
      );
      await act(async () => {
        refocus();
      });
      await waitFor(() => {
        expect(screen.queryByTestId('home-nutrition-error')).toBeNull();
      });
    });
  });

  describe('(app)/nutrition/targets screen', () => {
    it('loads existing targets, rejects out-of-bounds kcal while preserving input, and saves localized decimals', async () => {
      let savedBody: unknown = null;
      mockFetch.mockImplementation(async (input: string | Request, init?: RequestInit) => {
        const url = typeof input === 'string' ? input : input.url;
        const method = init?.method ?? (typeof input === 'string' ? 'GET' : input.method);
        if (url.endsWith('/v1/nutrition/targets') && method.toUpperCase() === 'GET') {
          const envelope: NutritionTargetsEnvelopeResponse = {
            configured: true,
            targets: makeTargets({
              calories_kcal: 2100,
              protein_g: 160,
              carbs_g: 200,
              fat_g: 60,
            }),
          };
          return makeJsonResponse(200, envelope);
        }
        if (url.endsWith('/v1/nutrition/targets') && method.toUpperCase() === 'PUT') {
          const rawBody =
            typeof input === 'string'
              ? String(init?.body ?? '{}')
              : await input.clone().text();
          savedBody = JSON.parse(rawBody);
          return makeJsonResponse(200, makeTargets(savedBody as Partial<NutritionTargetsResponse>));
        }
        return makeJsonResponse(200, COMPLETED_ME);
      });

      await render(
        <TestProviders>
          <NutritionTargetsScreen />
        </TestProviders>,
      );

      await waitFor(() => {
        expect(screen.getByTestId('targets-calories-input').props.value).toBe('2100');
      });
      expect(screen.getByTestId('targets-protein-input').props.value).toBe('160');
      expect(screen.getByTestId('targets-carbs-input').props.value).toBe('200');
      expect(screen.getByTestId('targets-fat-input').props.value).toBe('60');

      // Reject < 500 kcal while preserving entered values.
      await fireEvent.changeText(screen.getByTestId('targets-calories-input'), '499');
      await fireEvent.changeText(screen.getByTestId('targets-protein-input'), '165,5');
      await fireEvent.press(screen.getByTestId('targets-save-button'));

      expect(screen.getByTestId('targets-calories-input-error').props.children).toBe(
        'Enter whole calories between 500 and 15,000 kcal.',
      );
      expect(screen.getByTestId('targets-calories-input').props.value).toBe('499');
      expect(screen.getByTestId('targets-protein-input').props.value).toBe('165,5');
      expect(savedBody).toBeNull();

      // Reject > 15000 kcal while preserving entered values.
      await fireEvent.changeText(screen.getByTestId('targets-calories-input'), '15001');
      await fireEvent.press(screen.getByTestId('targets-save-button'));

      expect(screen.getByTestId('targets-calories-input-error').props.children).toBe(
        'Enter whole calories between 500 and 15,000 kcal.',
      );
      expect(screen.getByTestId('targets-calories-input').props.value).toBe('15001');
      expect(savedBody).toBeNull();

      // Reject macro > 2000g while preserving entered values.
      await fireEvent.changeText(screen.getByTestId('targets-calories-input'), '2250');
      await fireEvent.changeText(screen.getByTestId('targets-carbs-input'), '2000,1');
      await fireEvent.press(screen.getByTestId('targets-save-button'));

      expect(screen.getByTestId('targets-carbs-input-error').props.children).toBe(
        'Enter carbs between 0 and 2,000 g.',
      );
      expect(screen.getByTestId('targets-carbs-input').props.value).toBe('2000,1');
      expect(savedBody).toBeNull();

      // Valid save with localized comma decimals.
      await fireEvent.changeText(screen.getByTestId('targets-carbs-input'), '210,2');
      await fireEvent.changeText(screen.getByTestId('targets-fat-input'), '65,0');
      await fireEvent.press(screen.getByTestId('targets-save-button'));

      await waitFor(() => {
        expect(savedBody).toEqual({
          calories_kcal: 2250,
          protein_g: 165.5,
          carbs_g: 210.2,
          fat_g: 65,
        });
      });
      expect(mockBack).toHaveBeenCalledTimes(1);
    });

    it('supports unconfigured targets, retries load errors, and preserves input on save network error', async () => {
      let getAttempts = 0;
      let putAttempts = 0;
      mockFetch.mockImplementation(async (input: string | Request, init?: RequestInit) => {
        const url = typeof input === 'string' ? input : input.url;
        const method = init?.method ?? (typeof input === 'string' ? 'GET' : input.method);
        if (url.endsWith('/v1/nutrition/targets') && method.toUpperCase() === 'GET') {
          getAttempts += 1;
          if (getAttempts === 1) {
            return makeJsonResponse(503, {
              error: { code: 'unavailable', message: 'Targets offline.', details: null },
            });
          }
          return makeJsonResponse(200, { configured: false, targets: null });
        }
        if (url.endsWith('/v1/nutrition/targets') && method.toUpperCase() === 'PUT') {
          putAttempts += 1;
          return makeJsonResponse(503, {
            error: { code: 'unavailable', message: 'Save failed.', details: null },
          });
        }
        return makeJsonResponse(200, COMPLETED_ME);
      });

      await render(
        <TestProviders>
          <NutritionTargetsScreen />
        </TestProviders>,
      );

      await waitFor(() => {
        expect(screen.getByTestId('nutrition-targets-load-error-message').props.children).toBe(
          'Targets offline.',
        );
      });
      expect(screen.queryByTestId('nutrition-targets-card')).toBeNull();

      await fireEvent.press(screen.getByTestId('nutrition-targets-load-error-retry'));
      await waitFor(() => {
        expect(screen.getByTestId('nutrition-targets-card')).toBeTruthy();
      });
      expect(screen.getByTestId('nutrition-targets-card-telemetry').props.children).toBe(
        'UNCONFIGURED',
      );
      expect(screen.getByTestId('targets-calories-input').props.value).toBe('');

      await fireEvent.changeText(screen.getByTestId('targets-calories-input'), '2400');
      await fireEvent.changeText(screen.getByTestId('targets-protein-input'), '180');
      await fireEvent.changeText(screen.getByTestId('targets-carbs-input'), '240');
      await fireEvent.changeText(screen.getByTestId('targets-fat-input'), '75');
      await fireEvent.press(screen.getByTestId('targets-save-button'));

      await waitFor(() => {
        expect(screen.getByTestId('targets-save-error-message').props.children).toBe(
          'Save failed.',
        );
      });
      expect(putAttempts).toBe(1);
      // Preserves entered input values after save error.
      expect(screen.getByTestId('targets-calories-input').props.value).toBe('2400');
      expect(screen.getByTestId('targets-protein-input').props.value).toBe('180');
      expect(screen.getByTestId('targets-carbs-input').props.value).toBe('240');
      expect(screen.getByTestId('targets-fat-input').props.value).toBe('75');
      expect(mockBack).not.toHaveBeenCalled();

      // Back falls back cleanly when stack cannot go back.
      mockCanGoBack.mockReturnValue(false);
      await fireEvent.press(screen.getByTestId('targets-back-button'));
      expect(mockReplace).toHaveBeenCalledWith('/(app)/nutrition?view=diary');
    });
  });
});
