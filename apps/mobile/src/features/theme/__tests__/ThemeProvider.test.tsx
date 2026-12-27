import type { MeResponse } from '@elumia/api-client';
import type { Session } from '@supabase/supabase-js';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useFonts } from 'expo-font';
import * as SecureStore from 'expo-secure-store';
import * as SplashScreen from 'expo-splash-screen';
import { Appearance, Platform, Pressable, Text, View } from 'react-native';
import * as ReactNative from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import RootLayout from '@/app/_layout';
import { supabase } from '@/lib/supabase';
import { PALETTES } from '@/ui/tokens';

import {
  APPEARANCE_STORAGE_KEY,
  clearCachedAppearance,
  readCachedAppearance,
  writeCachedAppearance,
} from '../appearance-storage';
import { DEFAULT_THEME_CONTEXT_VALUE, ThemeProvider, useTheme } from '../ThemeProvider';
import {
  DARK_THEMES,
  DEFAULT_DARK_THEME,
  DEFAULT_LIGHT_THEME,
  DEFAULT_THEME_MODE,
  isDarkThemeId,
  isLightThemeId,
  LIGHT_THEMES,
  resolveActiveThemeId,
  THEME_MODES,
} from '../tokens';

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

const COMPLETED_CASSIOPEIA_LYRA_ME: MeResponse = {
  user_id: '11111111-1111-1111-1111-111111111111',
  onboarding_state: 'completed',
  profile: {
    display_name: 'Ada Lovelace',
    locale: 'en-US',
    timezone: 'UTC',
    unit_system: 'metric',
    avatar_url: 'https://api.dicebear.com/9.x/bottts-neutral/png?seed=ada1234567890abc&size=128',
    theme_mode: 'dark',
    dark_theme: 'cassiopeia',
    light_theme: 'lyra',
    created_at: '2026-12-12T00:00:00Z',
    updated_at: '2026-12-12T00:00:00Z',
  },
};

function ThemeTestHarness() {
  const {
    themeMode,
    darkTheme,
    lightTheme,
    activeThemeId,
    resolvedScheme,
    firstLight,
    previewAppearance,
    commitAppearance,
    resetAppearance,
  } = useTheme();

  return (
    <View>
      <Text testID="theme-mode">{themeMode}</Text>
      <Text testID="dark-theme">{darkTheme}</Text>
      <Text testID="light-theme">{lightTheme}</Text>
      <Text testID="active-theme-id">{activeThemeId}</Text>
      <Text testID="resolved-scheme">{resolvedScheme}</Text>
      <Text testID="color-sky">{firstLight.palette.sky}</Text>
      <Pressable
        testID="btn-preview-dark-kepler"
        onPress={() => previewAppearance({ themeMode: 'dark', darkTheme: 'kepler' })}
      >
        <Text>Preview Dark Kepler</Text>
      </Pressable>
      <Pressable
        testID="btn-commit-light-aurora"
        onPress={() =>
          commitAppearance({
            themeMode: 'light',
            darkTheme: 'europa',
            lightTheme: 'aurora',
          })
        }
      >
        <Text>Commit Light Aurora</Text>
      </Pressable>
      <Pressable testID="btn-reset" onPress={resetAppearance}>
        <Text>Reset</Text>
      </Pressable>
    </View>
  );
}

describe('Space Theme Tokens, Appearance Storage, and ThemeProvider', () => {
  const originalOS = Platform.OS;
  const originalWindow = globalThis.window;
  const originalFetch = globalThis.fetch;
  let mockFetch: jest.Mock;

  beforeEach(async () => {
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    await clearCachedAppearance();
    jest.clearAllMocks();
    (useFonts as jest.Mock).mockReturnValue([true, null]);
    jest.spyOn(Appearance, 'getColorScheme').mockReturnValue('light');
    jest.spyOn(ReactNative, 'useColorScheme').mockReturnValue('light');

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

  it('defines 5 Dark and 5 Light Space Themes with their references, without colors', () => {
    expect(DEFAULT_THEME_MODE).toBe('system');
    expect(DEFAULT_DARK_THEME).toBe('umbra');
    expect(DEFAULT_LIGHT_THEME).toBe('aphelion');
    expect(THEME_MODES.map((mode) => mode.id)).toEqual(['system', 'dark', 'light']);
    expect(DARK_THEMES.map((theme) => theme.id)).toEqual([
      'umbra',
      'betelgeuse',
      'cassiopeia',
      'europa',
      'kepler',
    ]);
    expect(LIGHT_THEMES.map((theme) => theme.id)).toEqual([
      'aphelion',
      'solstice',
      'lyra',
      'aurora',
      'ares',
    ]);

    for (const theme of [...DARK_THEMES, ...LIGHT_THEMES]) {
      expect(Object.keys(theme).sort()).toEqual(['id', 'name', 'reference', 'scheme']);
    }
    expect(DARK_THEMES.map((theme) => theme.reference)).toEqual([
      'Lunar eclipse shadow, neutral light',
      'Red supergiant in Orion',
      'Cas A supernova remnant',
      'Ice moon of Jupiter',
      'Habitable-zone planets',
    ]);
    expect(LIGHT_THEMES.map((theme) => theme.reference)).toEqual([
      'Earth at its farthest from the Sun, clear dawn',
      'Longest day, warm light',
      'Vega at first light',
      'Polar ionosphere',
      'Daylight on Mars',
    ]);
    for (const { id } of DARK_THEMES) {
      expect(resolveActiveThemeId('dark', id, DEFAULT_LIGHT_THEME)).toBe(id);
      expect([isDarkThemeId(id), isLightThemeId(id)]).toEqual([true, false]);
    }
    for (const { id } of LIGHT_THEMES) {
      expect(resolveActiveThemeId('light', DEFAULT_DARK_THEME, id)).toBe(id);
      expect([isDarkThemeId(id), isLightThemeId(id)]).toEqual([false, true]);
    }
    for (const value of ['toString', '', undefined, 0]) {
      expect([isDarkThemeId(value), isLightThemeId(value)]).toEqual([false, false]);
    }
    expect(DEFAULT_THEME_CONTEXT_VALUE).not.toHaveProperty('colors');
  });

  it('provides a safe non-null default context when rendered without ThemeProvider', async () => {
    await render(<ThemeTestHarness />);

    expect(screen.getByTestId('theme-mode').props.children).toBe(
      DEFAULT_THEME_CONTEXT_VALUE.themeMode,
    );
    expect(screen.getByTestId('dark-theme').props.children).toBe('umbra');
    expect(screen.getByTestId('light-theme').props.children).toBe('aphelion');
    expect(screen.getByTestId('active-theme-id').props.children).toBe('aphelion');
    expect(screen.getByTestId('resolved-scheme').props.children).toBe('light');
  });

  it('automatically maps darkTheme and lightTheme when themeMode is system', async () => {
    writeCachedAppearance({
      themeMode: 'system',
      darkTheme: 'europa',
      lightTheme: 'aurora',
    });

    jest.spyOn(ReactNative, 'useColorScheme').mockReturnValue('dark');
    const darkRender = await render(
      <ThemeProvider>
        <ThemeTestHarness />
      </ThemeProvider>,
    );

    expect(screen.getByTestId('resolved-scheme').props.children).toBe('dark');
    expect(screen.getByTestId('active-theme-id').props.children).toBe('europa');
    expect(screen.getByTestId('color-sky').props.children).toBe(PALETTES.europa.sky);

    await darkRender.unmount();

    jest.spyOn(ReactNative, 'useColorScheme').mockReturnValue('light');
    await render(
      <ThemeProvider>
        <ThemeTestHarness />
      </ThemeProvider>,
    );

    expect(screen.getByTestId('resolved-scheme').props.children).toBe('light');
    expect(screen.getByTestId('active-theme-id').props.children).toBe('aurora');
    expect(screen.getByTestId('color-sky').props.children).toBe(PALETTES.aurora.sky);
  });

  it('hydrates synchronously from SecureStore (elumia.appearance.v2) on native cold start and ignores corrupt/legacy cache JSON', async () => {
    expect(APPEARANCE_STORAGE_KEY).toBe('elumia.appearance.v2');

    writeCachedAppearance({
      themeMode: 'dark',
      darkTheme: 'betelgeuse',
      lightTheme: 'solstice',
    });
    expect(SecureStore.setItem).toHaveBeenCalledWith(
      APPEARANCE_STORAGE_KEY,
      JSON.stringify({
        themeMode: 'dark',
        darkTheme: 'betelgeuse',
        lightTheme: 'solstice',
      }),
    );

    await render(
      <ThemeProvider>
        <ThemeTestHarness />
      </ThemeProvider>,
    );

    expect(SecureStore.getItem).toHaveBeenCalledWith(APPEARANCE_STORAGE_KEY);
    expect(screen.getByTestId('theme-mode').props.children).toBe('dark');
    expect(screen.getByTestId('dark-theme').props.children).toBe('betelgeuse');
    expect(screen.getByTestId('light-theme').props.children).toBe('solstice');
    expect(screen.getByTestId('active-theme-id').props.children).toBe('betelgeuse');
    expect(screen.getByTestId('color-sky').props.children).toBe(PALETTES.betelgeuse.sky);

    // Legacy v1 or invalid theme names fall back safely to system / umbra / aphelion.
    (SecureStore.getItem as jest.Mock).mockReturnValueOnce(
      '{"themeMode":"dark","accentColor":"indigo"}',
    );
    expect(readCachedAppearance()).toEqual({
      themeMode: 'system',
      darkTheme: 'umbra',
      lightTheme: 'aphelion',
    });

    (SecureStore.getItem as jest.Mock).mockReturnValueOnce('{bad-json');
    expect(readCachedAppearance()).toEqual({
      themeMode: 'system',
      darkTheme: 'umbra',
      lightTheme: 'aphelion',
    });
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

    writeCachedAppearance({
      themeMode: 'dark',
      darkTheme: 'cassiopeia',
      lightTheme: 'lyra',
    });
    expect(readCachedAppearance()).toEqual({
      themeMode: 'dark',
      darkTheme: 'cassiopeia',
      lightTheme: 'lyra',
    });

    await clearCachedAppearance();
    expect(readCachedAppearance()).toEqual({
      themeMode: 'system',
      darkTheme: 'umbra',
      lightTheme: 'aphelion',
    });
  });

  it('supports live previewAppearance without writing cache until commitAppearance, and clears on resetAppearance', async () => {
    await render(
      <ThemeProvider>
        <ThemeTestHarness />
      </ThemeProvider>,
    );

    expect(screen.getByTestId('theme-mode').props.children).toBe('system');
    expect(screen.getByTestId('dark-theme').props.children).toBe('umbra');
    expect(screen.getByTestId('light-theme').props.children).toBe('aphelion');

    await fireEvent.press(screen.getByTestId('btn-preview-dark-kepler'));

    expect(screen.getByTestId('theme-mode').props.children).toBe('dark');
    expect(screen.getByTestId('dark-theme').props.children).toBe('kepler');
    expect(screen.getByTestId('active-theme-id').props.children).toBe('kepler');
    expect(screen.getByTestId('resolved-scheme').props.children).toBe('dark');
    expect(SecureStore.setItem).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId('btn-commit-light-aurora'));

    expect(screen.getByTestId('theme-mode').props.children).toBe('light');
    expect(screen.getByTestId('dark-theme').props.children).toBe('europa');
    expect(screen.getByTestId('light-theme').props.children).toBe('aurora');
    expect(screen.getByTestId('active-theme-id').props.children).toBe('aurora');
    expect(SecureStore.setItem).toHaveBeenCalledWith(
      APPEARANCE_STORAGE_KEY,
      JSON.stringify({
        themeMode: 'light',
        darkTheme: 'europa',
        lightTheme: 'aurora',
      }),
    );

    await fireEvent.press(screen.getByTestId('btn-reset'));

    expect(screen.getByTestId('theme-mode').props.children).toBe('system');
    expect(screen.getByTestId('dark-theme').props.children).toBe('umbra');
    expect(screen.getByTestId('light-theme').props.children).toBe('aphelion');
    expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith(APPEARANCE_STORAGE_KEY);
  });

  it('holds splash screen until fonts are loaded and hides splash screen when ready', async () => {
    (useFonts as jest.Mock).mockReturnValue([false, null]);
    (supabase.auth.getSession as jest.Mock).mockResolvedValue({
      data: { session: null },
      error: null,
    });

    const view = await render(
      <SafeAreaProvider initialMetrics={INITIAL_SAFE_AREA_METRICS}>
        <RootLayout />
      </SafeAreaProvider>,
    );

    expect(screen.queryByTestId('bootstrap-loading')).toBeNull();
    expect(SplashScreen.hideAsync).not.toHaveBeenCalled();

    (useFonts as jest.Mock).mockReturnValue([true, null]);
    await view.rerender(
      <SafeAreaProvider initialMetrics={INITIAL_SAFE_AREA_METRICS}>
        <RootLayout />
      </SafeAreaProvider>,
    );

    await waitFor(() => {
      expect(SplashScreen.hideAsync).toHaveBeenCalled();
    });
  });

  it('preserves cached space theme during Bootstrapping and NetworkError, and syncs or resets with AuthProvider in RootLayout', async () => {
    writeCachedAppearance({
      themeMode: 'dark',
      darkTheme: 'europa',
      lightTheme: 'aurora',
    });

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

    // Frame 0 while Bootstrapping must preserve cached Europa void background.
    const loadingView = screen.getByTestId('bootstrap-loading');
    expect(loadingView.props.style).toEqual(
      expect.arrayContaining([expect.objectContaining({ backgroundColor: '#0A1118' })]),
    );
    expect(screen.getByTestId('bootstrap-logo')).toBeTruthy();
    expect(screen.getByText('Loading your account')).toBeTruthy();

    // NetworkError (503) must keep cached space theme untouched.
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
    expect(await screen.findByTestId('bootstrap-error-banner')).toBeTruthy();
    expect(SecureStore.deleteItemAsync).not.toHaveBeenCalled();
    expect(readCachedAppearance()).toEqual({
      themeMode: 'dark',
      darkTheme: 'europa',
      lightTheme: 'aurora',
    });

    // Retry succeeds with Completed profile -> commits dark + cassiopeia + lyra.
    (supabase.auth.getSession as jest.Mock).mockResolvedValueOnce({
      data: { session: MOCK_SESSION },
      error: null,
    });
    mockFetch.mockResolvedValueOnce(makeJsonResponse(200, COMPLETED_CASSIOPEIA_LYRA_ME));
    await fireEvent.press(screen.getByTestId('bootstrap-retry-button'));

    await waitFor(() => {
      expect(readCachedAppearance()).toEqual({
        themeMode: 'dark',
        darkTheme: 'cassiopeia',
        lightTheme: 'lyra',
      });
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
    expect(readCachedAppearance()).toEqual({
      themeMode: 'system',
      darkTheme: 'umbra',
      lightTheme: 'aphelion',
    });
  });
});
