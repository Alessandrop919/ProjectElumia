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

import {
  APPEARANCE_STORAGE_KEY,
  clearCachedAppearance,
  readCachedAppearance,
  writeCachedAppearance,
} from '../appearance-storage';
import { DEFAULT_THEME_CONTEXT_VALUE, ThemeProvider, useTheme } from '../ThemeProvider';
import {
  DARK_THEME_PALETTES,
  DARK_THEMES,
  DEFAULT_DARK_THEME,
  DEFAULT_LIGHT_THEME,
  DEFAULT_THEME_MODE,
  FONT_FAMILIES,
  LIGHT_THEME_PALETTES,
  LIGHT_THEMES,
  resolveActiveThemeId,
  resolveThemeColors,
  TABULAR_NUMS,
  THEME_MODES,
  TYPOGRAPHY,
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
    colors,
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
      <Text testID="color-void">{colors.void}</Text>
      <Text testID="color-surface">{colors.surface}</Text>
      <Text testID="color-brand-amber">{colors.brandAmber}</Text>
      <Text testID="color-accent-primary">{colors.accentPrimary}</Text>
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

  it('defines all 5 Dark and 5 Light Space Theme palettes matching DESIGN_SYSTEM.md hexes and derived tokens', () => {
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

    expect(DARK_THEME_PALETTES.umbra).toMatchObject({
      void: '#121214',
      surface: '#1A1A1E',
      elevated: '#232328',
      recessed: '#0C0C0E',
      hairline: '#2C2C32',
      borderStrong: '#40404A',
      brandAmber: '#F5B841',
      accentPrimary: '#F5B841',
      accentSecondary: '#93A8C4',
      inkPrimary: '#ECECEE',
      inkSecondary: '#9C9CA6',
      inkMuted: '#686873',
      inkOnAmber: '#141008',
      brandAmberTint: 'rgba(245, 184, 65, 0.11)',
      brandAmberGlow: 'rgba(245, 184, 65, 0.28)',
      accentPrimaryTint: 'rgba(245, 184, 65, 0.09)',
      accentSecondaryTint: 'rgba(147, 168, 196, 0.09)',
      dotMatrix: 'rgba(156, 156, 166, 0.135)',
      warn: '#F59E0B',
      danger: '#F87171',
    });

    expect(DARK_THEME_PALETTES.betelgeuse).toMatchObject({
      void: '#0E0A09',
      surface: '#17110F',
      elevated: '#211815',
      recessed: '#090605',
      hairline: '#2F221E',
      borderStrong: '#4A352E',
      brandAmber: '#F5B841',
      accentPrimary: '#F06A42',
      accentSecondary: '#E8B25D',
      inkPrimary: '#F5ECE6',
      inkSecondary: '#A8958B',
      inkMuted: '#6E5D55',
      inkOnAmber: '#170905',
    });

    expect(DARK_THEME_PALETTES.cassiopeia).toMatchObject({
      void: '#0A0812',
      surface: '#130F20',
      elevated: '#1C1630',
      recessed: '#06040C',
      hairline: '#282042',
      borderStrong: '#3E3266',
      brandAmber: '#F6C14D',
      accentPrimary: '#C084FC',
      accentSecondary: '#F472B6',
      inkPrimary: '#EFEBF9',
      inkSecondary: '#9A90B8',
      inkMuted: '#645B82',
      inkOnAmber: '#140D05',
    });

    expect(DARK_THEME_PALETTES.europa).toMatchObject({
      void: '#080E14',
      surface: '#101A24',
      elevated: '#162432',
      recessed: '#050A0E',
      hairline: '#203445',
      borderStrong: '#33516B',
      brandAmber: '#F4B942',
      accentPrimary: '#93C5FD',
      accentSecondary: '#D99B66',
      inkPrimary: '#EDF4FA',
      inkSecondary: '#8CA3B5',
      inkMuted: '#586F82',
      inkOnAmber: '#0C1219',
    });

    expect(DARK_THEME_PALETTES.kepler).toMatchObject({
      void: '#070D0B',
      surface: '#0E1815',
      elevated: '#14231E',
      recessed: '#040807',
      hairline: '#1E322B',
      borderStrong: '#2E4D42',
      brandAmber: '#F5B841',
      accentPrimary: '#4ADE80',
      accentSecondary: '#A3E635',
      inkPrimary: '#E8F3EE',
      inkSecondary: '#87A397',
      inkMuted: '#546E63',
      inkOnAmber: '#0A130D',
    });

    expect(LIGHT_THEME_PALETTES.aphelion).toMatchObject({
      void: '#F5F7FA',
      surface: '#FFFFFF',
      elevated: '#EEF2F7',
      recessed: '#E9EFF6',
      hairline: '#D4DCE8',
      borderStrong: '#9EB0C7',
      brandAmber: '#C97A0A',
      accentPrimary: '#1D4ED8',
      accentSecondary: '#2563EB',
      inkPrimary: '#0F172A',
      inkSecondary: '#475569',
      inkMuted: '#6E7E95',
      inkOnAmber: '#FFFFFF',
      brandAmberTint: 'rgba(201, 122, 10, 0.1)',
      brandAmberGlow: 'rgba(201, 122, 10, 0.22)',
      accentPrimaryTint: 'rgba(29, 78, 216, 0.09)',
      accentSecondaryTint: 'rgba(37, 99, 235, 0.09)',
      dotMatrix: 'rgba(15, 23, 42, 0.09)',
      warn: '#B45309',
      danger: '#DC2626',
    });

    expect(LIGHT_THEME_PALETTES.solstice).toMatchObject({
      void: '#F7F6F2',
      surface: '#FFFFFF',
      elevated: '#EFECE5',
      recessed: '#EAE6DC',
      hairline: '#DCD6C8',
      borderStrong: '#B4AA96',
      brandAmber: '#B86E06',
      accentPrimary: '#B86E06',
      accentSecondary: '#2B4C7E',
      inkPrimary: '#191714',
      inkSecondary: '#534E46',
      inkMuted: '#7B7468',
      inkOnAmber: '#FFFFFF',
    });

    expect(LIGHT_THEME_PALETTES.lyra).toMatchObject({
      void: '#F5F3FA',
      surface: '#FFFFFF',
      elevated: '#ECE8F6',
      recessed: '#E7E2F3',
      hairline: '#D9D1EC',
      borderStrong: '#B2A3D6',
      brandAmber: '#B86E06',
      accentPrimary: '#7C3AED',
      accentSecondary: '#A21CAF',
      inkPrimary: '#1A1529',
      inkSecondary: '#52486E',
      inkMuted: '#7C7199',
      inkOnAmber: '#FFFFFF',
    });

    expect(LIGHT_THEME_PALETTES.aurora).toMatchObject({
      void: '#F1F7F5',
      surface: '#FFFFFF',
      elevated: '#E6F1ED',
      recessed: '#DFECE8',
      hairline: '#C9DFD8',
      borderStrong: '#93BEB1',
      brandAmber: '#BA6E06',
      accentPrimary: '#0F766E',
      accentSecondary: '#0369A1',
      inkPrimary: '#0E1F1C',
      inkSecondary: '#3E5B55',
      inkMuted: '#68857E',
      inkOnAmber: '#FFFFFF',
    });

    expect(LIGHT_THEME_PALETTES.ares).toMatchObject({
      void: '#FAF4F1',
      surface: '#FFFFFF',
      elevated: '#F3E9E4',
      recessed: '#EDE1DB',
      hairline: '#E2CFC6',
      borderStrong: '#C5A697',
      brandAmber: '#B86B05',
      accentPrimary: '#C2410C',
      accentSecondary: '#9A3412',
      inkPrimary: '#211512',
      inkSecondary: '#5E4943',
      inkMuted: '#8A716A',
      inkOnAmber: '#FFFFFF',
    });

    expect(FONT_FAMILIES).toEqual({
      sansRegular: 'IBMPlexSans-Regular',
      sansMedium: 'IBMPlexSans-Medium',
      sansSemiBold: 'IBMPlexSans-SemiBold',
      monoRegular: 'JetBrainsMono-Regular',
      monoMedium: 'JetBrainsMono-Medium',
      monoSemiBold: 'JetBrainsMono-SemiBold',
    });
    expect(TABULAR_NUMS.fontVariant).toEqual(['tabular-nums']);
    expect(TYPOGRAPHY.mono.fontVariant).toEqual(['tabular-nums']);
  });

  it('meets WCAG 2.1 AA contrast for primary/secondary inks and semantic danger across all 10 space palettes', () => {
    for (const darkTheme of DARK_THEMES) {
      const tokens = resolveThemeColors('dark', darkTheme.id, DEFAULT_LIGHT_THEME);
      expect(resolveActiveThemeId('dark', darkTheme.id, DEFAULT_LIGHT_THEME)).toBe(darkTheme.id);
      expect(contrastRatio(tokens.inkPrimary, tokens.void)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(tokens.inkPrimary, tokens.surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(tokens.inkPrimary, tokens.recessed)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(tokens.inkSecondary, tokens.surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(tokens.inkSecondary, tokens.recessed)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(tokens.inkOnAmber, tokens.brandAmber)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(tokens.brandAmber, tokens.surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(tokens.onDanger, tokens.danger)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(tokens.dangerText, tokens.surface)).toBeGreaterThanOrEqual(4.5);
    }

    for (const lightTheme of LIGHT_THEMES) {
      const tokens = resolveThemeColors('light', DEFAULT_DARK_THEME, lightTheme.id);
      expect(resolveActiveThemeId('light', DEFAULT_DARK_THEME, lightTheme.id)).toBe(lightTheme.id);
      expect(contrastRatio(tokens.inkPrimary, tokens.void)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(tokens.inkPrimary, tokens.surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(tokens.inkPrimary, tokens.recessed)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(tokens.inkSecondary, tokens.surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(tokens.inkSecondary, tokens.recessed)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(tokens.onDanger, tokens.danger)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(tokens.dangerText, tokens.surface)).toBeGreaterThanOrEqual(4.5);
    }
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
    expect(screen.getByTestId('color-void').props.children).toBe('#080E14');

    await darkRender.unmount();

    jest.spyOn(ReactNative, 'useColorScheme').mockReturnValue('light');
    await render(
      <ThemeProvider>
        <ThemeTestHarness />
      </ThemeProvider>,
    );

    expect(screen.getByTestId('resolved-scheme').props.children).toBe('light');
    expect(screen.getByTestId('active-theme-id').props.children).toBe('aurora');
    expect(screen.getByTestId('color-void').props.children).toBe('#F1F7F5');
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
    expect(screen.getByTestId('color-void').props.children).toBe('#0E0A09');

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
