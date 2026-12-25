import type {
  MeResponse,
  NutritionTargetsEnvelopeResponse,
  NutritionTargetsResponse,
} from '@elumia/api-client';
import type { Session } from '@supabase/supabase-js';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { Appearance } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import NutritionTargetsScreen from '@/app/(app)/nutrition/targets';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { clearCachedAppearance } from '@/features/theme/appearance-storage';
import { ThemeProvider } from '@/features/theme/ThemeProvider';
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

function TestProviders({ children }: { children: ReactNode }) {
  return (
    <SafeAreaProvider initialMetrics={INITIAL_SAFE_AREA_METRICS}>
      <ThemeProvider>
        <AuthProvider>{children}</AuthProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

describe('(app)/nutrition/targets', () => {
  const originalFetch = globalThis.fetch;
  let mockFetch: jest.Mock;
  let mockNavigate: jest.Mock;
  let mockReplace: jest.Mock;
  let mockBack: jest.Mock;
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
    mockCanGoBack = jest.fn(() => true);

    (useRouter as jest.Mock).mockReturnValue({
      push: jest.fn(),
      replace: mockReplace,
      navigate: mockNavigate,
      back: mockBack,
      dismissAll: jest.fn(),
      canGoBack: mockCanGoBack,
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
