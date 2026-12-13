import type { MeResponse } from '@elumia/api-client';
import type { Session } from '@supabase/supabase-js';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as SecureStore from 'expo-secure-store';
import { Appearance, Platform, Pressable, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import RootLayout from '@/app/_layout';
import { supabase } from '@/lib/supabase';

import {
  APPEARANCE_STORAGE_KEY,
  clearCachedAppearance,
  readCachedAppearance,
  writeCachedAppearance,
} from '../appearance-storage';
import { DEFAULT_THEME_CONTEXT_VALUE, ThemeProvider, useTheme } from '../ThemeProvider';
import {
  ACCENT_COLOR_PRESETS,
  resolveThemeColors,
  THEME_MODES,
} from '../tokens';

function hexToRgb(hex: string): [number, number, number] {
  const normalized = hex.replace('#', '');
  const value = Number.parseInt(normalized, 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((channel) => {
    const srgb = channel / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(foregroundHex: string, backgroundHex: string): number {
  const l1 = relativeLuminance(foregroundHex);
  const l2 = relativeLuminance(backgroundHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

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

const COMPLETED_DARK_ROSE_ME: MeResponse = {
  user_id: '11111111-1111-1111-1111-111111111111',
  onboarding_state: 'completed',
  profile: {
    display_name: 'Ada Lovelace',
    locale: 'en-US',
    timezone: 'UTC',
    unit_system: 'metric',
    avatar_url: 'https://api.dicebear.com/9.x/bottts-neutral/png?seed=ada1234567890abc&size=128',
    theme_mode: 'dark',
    accent_color: 'rose',
    created_at: '2026-12-12T00:00:00Z',
    updated_at: '2026-12-12T00:00:00Z',
  },
};

function ThemeTestHarness() {
  const {
    themeMode,
    accentColor,
    resolvedScheme,
    colors,
    previewAppearance,
    commitAppearance,
    resetAppearance,
  } = useTheme();

  return (
    <View>
      <Text testID="theme-mode">{themeMode}</Text>
      <Text testID="accent-color">{accentColor}</Text>
      <Text testID="resolved-scheme">{resolvedScheme}</Text>
      <Text testID="color-background">{colors.background}</Text>
      <Text testID="color-primary">{colors.primary}</Text>
      <Text testID="color-on-primary">{colors.onPrimary}</Text>
      <Pressable
        testID="btn-preview-dark-emerald"
        onPress={() => previewAppearance({ themeMode: 'dark', accentColor: 'emerald' })}
      >
        <Text>Preview Dark Emerald</Text>
      </Pressable>
      <Pressable
        testID="btn-commit-light-ocean"
        onPress={() => commitAppearance({ themeMode: 'light', accentColor: 'ocean' })}
      >
        <Text>Commit Light Ocean</Text>
      </Pressable>
      <Pressable testID="btn-reset" onPress={resetAppearance}>
        <Text>Reset</Text>
      </Pressable>
    </View>
  );
}

describe('Theme Tokens, Appearance Storage, and ThemeProvider', () => {
  const originalOS = Platform.OS;
  const originalWindow = globalThis.window;
  const originalFetch = globalThis.fetch;
  let mockFetch: jest.Mock;

  beforeEach(async () => {
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    await clearCachedAppearance();
    jest.clearAllMocks();
    jest.spyOn(Appearance, 'getColorScheme').mockReturnValue('light');

    mockFetch = jest.fn();
    globalThis.fetch = mockFetch as unknown as typeof fetch;

    (supabase.auth.onAuthStateChange as jest.Mock).mockImplementation(() => ({
      data: {
        subscription: {
          unsubscribe: jest.fn(),
        },
      },
    }));
    (supabase.auth.signOut as jest.Mock).mockResolvedValue({ error: null });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
    Object.defineProperty(globalThis, 'window', {
      value: originalWindow,
      configurable: true,
      writable: true,
    });
  });

  afterAll(() => {
    globalThis.fetch = originalFetch;
  });

  it('meets WCAG 2.1 AA >= 4.5:1 contrast across all 6 accent presets and neutral/semantic tokens in light and dark modes', () => {
    expect(THEME_MODES.map((mode) => mode.id)).toEqual(['system', 'light', 'dark']);
    expect(ACCENT_COLOR_PRESETS.map((preset) => preset.id)).toEqual([
      'indigo',
      'emerald',
      'ocean',
      'amber',
      'rose',
      'violet',
    ]);

    for (const scheme of ['light', 'dark'] as const) {
      for (const preset of ACCENT_COLOR_PRESETS) {
        const tokens = resolveThemeColors(scheme, preset.id);

        expect(contrastRatio(tokens.onPrimary, tokens.primary)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(tokens.accentText, tokens.surface)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(tokens.accentSoftText, tokens.accentSoftBg)).toBeGreaterThanOrEqual(4.5);

        expect(contrastRatio(tokens.textPrimary, tokens.surface)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(tokens.textSecondary, tokens.surface)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(tokens.textSecondary, tokens.surfaceMuted)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(tokens.textMuted, tokens.surface)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(tokens.textMuted, tokens.background)).toBeGreaterThanOrEqual(4.5);

        expect(contrastRatio(tokens.onDanger, tokens.danger)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(tokens.dangerText, tokens.dangerBg)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(tokens.successText, tokens.successBg)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('provides a safe non-null default context when rendered without ThemeProvider', async () => {
    await render(<ThemeTestHarness />);

    expect(screen.getByTestId('theme-mode').props.children).toBe(
      DEFAULT_THEME_CONTEXT_VALUE.themeMode,
    );
    expect(screen.getByTestId('accent-color').props.children).toBe(
      DEFAULT_THEME_CONTEXT_VALUE.accentColor,
    );
    expect(screen.getByTestId('resolved-scheme').props.children).toBe('light');
  });

  it('hydrates synchronously from SecureStore on native cold start and ignores corrupt cache JSON', async () => {
    writeCachedAppearance({ themeMode: 'dark', accentColor: 'emerald' });
    expect(SecureStore.setItem).toHaveBeenCalledWith(
      APPEARANCE_STORAGE_KEY,
      JSON.stringify({ themeMode: 'dark', accentColor: 'emerald' }),
    );

    await render(
      <ThemeProvider>
        <ThemeTestHarness />
      </ThemeProvider>,
    );

    expect(SecureStore.getItem).toHaveBeenCalledWith(APPEARANCE_STORAGE_KEY);
    expect(screen.getByTestId('theme-mode').props.children).toBe('dark');
    expect(screen.getByTestId('accent-color').props.children).toBe('emerald');
    expect(screen.getByTestId('resolved-scheme').props.children).toBe('dark');
    expect(screen.getByTestId('color-background').props.children).toBe('#0B1120');

    // Corrupt values fall back safely to system / indigo.
    (SecureStore.getItem as jest.Mock).mockReturnValueOnce('{"themeMode":"neon","accentColor":"gold"}');
    expect(readCachedAppearance()).toEqual({ themeMode: 'system', accentColor: 'indigo' });

    (SecureStore.getItem as jest.Mock).mockReturnValueOnce('{bad-json');
    expect(readCachedAppearance()).toEqual({ themeMode: 'system', accentColor: 'indigo' });
  });

  it('reads and writes localStorage synchronously on Web', async () => {
    const webStorage = new Map<string, string>();
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    Object.defineProperty(globalThis, 'window', {
      value: {
        localStorage: {
          getItem: jest.fn((key: string) => webStorage.get(key) ?? null),
          setItem: jest.fn((key: string, value: string) => {
            webStorage.set(key, value);
          }),
          removeItem: jest.fn((key: string) => {
            webStorage.delete(key);
          }),
        },
      },
      configurable: true,
      writable: true,
    });

    writeCachedAppearance({ themeMode: 'dark', accentColor: 'violet' });
    expect(readCachedAppearance()).toEqual({ themeMode: 'dark', accentColor: 'violet' });

    await clearCachedAppearance();
    expect(readCachedAppearance()).toEqual({ themeMode: 'system', accentColor: 'indigo' });
  });

  it('supports live previewAppearance without writing cache until commitAppearance, and clears on resetAppearance', async () => {
    await render(
      <ThemeProvider>
        <ThemeTestHarness />
      </ThemeProvider>,
    );

    expect(screen.getByTestId('theme-mode').props.children).toBe('system');
    expect(screen.getByTestId('accent-color').props.children).toBe('indigo');

    await fireEvent.press(screen.getByTestId('btn-preview-dark-emerald'));

    expect(screen.getByTestId('theme-mode').props.children).toBe('dark');
    expect(screen.getByTestId('accent-color').props.children).toBe('emerald');
    expect(screen.getByTestId('resolved-scheme').props.children).toBe('dark');
    expect(SecureStore.setItem).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId('btn-commit-light-ocean'));

    expect(screen.getByTestId('theme-mode').props.children).toBe('light');
    expect(screen.getByTestId('accent-color').props.children).toBe('ocean');
    expect(SecureStore.setItem).toHaveBeenCalledWith(
      APPEARANCE_STORAGE_KEY,
      JSON.stringify({ themeMode: 'light', accentColor: 'ocean' }),
    );

    await fireEvent.press(screen.getByTestId('btn-reset'));

    expect(screen.getByTestId('theme-mode').props.children).toBe('system');
    expect(screen.getByTestId('accent-color').props.children).toBe('indigo');
    expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith(APPEARANCE_STORAGE_KEY);
  });

  it('preserves cached theme during Bootstrapping and NetworkError, and syncs or resets with AuthProvider in RootLayout', async () => {
    writeCachedAppearance({ themeMode: 'dark', accentColor: 'emerald' });

    let resolveSession!: (value: { data: { session: Session | null }; error: null }) => void;
    (supabase.auth.getSession as jest.Mock).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveSession = resolve;
        }),
    );

    const firstRender = await render(
      <SafeAreaProvider initialMetrics={INITIAL_SAFE_AREA_METRICS}>
        <RootLayout />
      </SafeAreaProvider>,
    );

    // Frame 0 while Bootstrapping must preserve dark cached theme.
    const loadingView = screen.getByTestId('bootstrap-loading');
    expect(loadingView.props.style).toEqual(
      expect.arrayContaining([expect.objectContaining({ backgroundColor: '#0B1120' })]),
    );

    // NetworkError (503) must keep cached theme untouched.
    mockFetch.mockResolvedValueOnce(
      makeJsonResponse(503, {
        error: {
          code: 'auth_service_unavailable',
          message: 'Service unavailable',
          details: null,
        },
      }),
    );

    await act(async () => {
      resolveSession({ data: { session: MOCK_SESSION }, error: null });
    });

    await waitFor(() => {
      expect(screen.getByTestId('bootstrap-network-error-screen')).toBeTruthy();
    });
    expect(SecureStore.deleteItemAsync).not.toHaveBeenCalled();
    expect(readCachedAppearance()).toEqual({ themeMode: 'dark', accentColor: 'emerald' });

    // Retry succeeds with Completed profile -> commits dark + rose.
    (supabase.auth.getSession as jest.Mock).mockResolvedValueOnce({
      data: { session: MOCK_SESSION },
      error: null,
    });
    mockFetch.mockResolvedValueOnce(makeJsonResponse(200, COMPLETED_DARK_ROSE_ME));
    await fireEvent.press(screen.getByTestId('bootstrap-retry-button'));

    await waitFor(() => {
      expect(readCachedAppearance()).toEqual({ themeMode: 'dark', accentColor: 'rose' });
    });

    await firstRender.unmount();

    // Unauthenticated cold start clears cached appearance.
    (supabase.auth.getSession as jest.Mock).mockResolvedValueOnce({
      data: { session: null },
      error: null,
    });

    await render(
      <SafeAreaProvider initialMetrics={INITIAL_SAFE_AREA_METRICS}>
        <RootLayout />
      </SafeAreaProvider>,
    );

    await waitFor(() => {
      expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith(APPEARANCE_STORAGE_KEY);
    });
    expect(readCachedAppearance()).toEqual({ themeMode: 'system', accentColor: 'indigo' });
  });
});
