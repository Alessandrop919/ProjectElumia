import type { MeResponse } from '@elumia/api-client';
import type { Session } from '@supabase/supabase-js';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useLocalSearchParams, usePathname, useRouter, useSegments } from 'expo-router';
import { type BottomTabBarProps, Tabs } from 'expo-router/js-tabs';
import type { ReactNode } from 'react';
import { Appearance, Dimensions, Platform, Pressable, StyleSheet, Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import RootLayout from '@/app/_layout';
import AppGroupLayout, { PrecisionDock, unstable_settings } from '@/app/(app)/_layout';
import HomeScreen from '@/app/(app)/home';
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
        { key: 'profile-key', name: 'profile' },
      ],
    },
    descriptors: {
      'home-key': { options: homeProps.options },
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

  beforeEach(async () => {
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    await clearCachedAppearance();
    jest.clearAllMocks();
    jest.spyOn(Appearance, 'getColorScheme').mockReturnValue('light');

    mockFetch = jest.fn();
    globalThis.fetch = mockFetch as unknown as typeof fetch;

    mockReplace = jest.fn();
    mockNavigate = jest.fn();
    (useRouter as jest.Mock).mockReturnValue({
      push: jest.fn(),
      replace: mockReplace,
      navigate: mockNavigate,
      back: jest.fn(),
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
    it('exports unstable_settings with initialRouteName home, registers 2 approved tabs, and renders Precision Dock tokens', async () => {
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

      expect(screenMock).toHaveBeenCalledTimes(2);
      const homeProps = screenMock.mock.calls[0][0] as {
        name: string;
        options: {
          title: string;
          tabBarButtonTestID: string;
          tabBarIcon: (args: { focused: boolean; color: string; size: number }) => ReactNode;
        };
      };
      const profileProps = screenMock.mock.calls[1][0] as {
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

      expect(profileProps.name).toBe('profile');
      expect(profileProps.options.title).toBe('Profile');
      expect(profileProps.options.tabBarButtonTestID).toBe('tab-profile');

      const { props: tabBarProps, emitMock, navigateToTabMock } = buildMockTabBarProps(
        homeProps,
        profileProps,
        0,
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
      });
      const activeIndicator = screen.getByTestId('tab-home-active-indicator');
      expect(StyleSheet.flatten(activeIndicator.props.style)).toMatchObject({
        height: 2,
        backgroundColor: palette.brandAmber,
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
        const profileProps = screenMock.mock.calls[1][0];
        const { props: tabBarProps } = buildMockTabBarProps(homeProps, profileProps, 1);

        const wideDockRender = await render(
          <ThemeProvider>
            <PrecisionDock {...tabBarProps} />
          </ThemeProvider>,
        );

        expect(StyleSheet.flatten(screen.getByTestId('precision-dock').props.style)).toMatchObject({
          maxWidth: 520,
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
  });

  describe('HomeScreen', () => {
    it('renders ElumiaLogo, greeting, avatar, ObservatoryCard telemetry, live space theme updates, workspace TelemetryTag, and Profile CTA', async () => {
      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: MOCK_SESSION },
        error: null,
      });
      mockFetch.mockResolvedValueOnce(makeJsonResponse(200, COMPLETED_ME));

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

      expect(screen.getByTestId('home-preferences-card-code').props.children).toBe(
        'SEC.01 // TELEMETRY',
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

      expect(screen.getByTestId('home-workspace-ready-card-code').props.children).toBe(
        'SEC.02 // WORKSPACE',
      );
      expect(screen.getByTestId('home-workspace-status-tag-text').props.children).toBe(
        '[status: ready]',
      );
      expect(screen.getByTestId('home-specimen-controls-card-code').props.children).toBe(
        'SEC.03 // UI SPECIMEN · CONTROLS',
      );
      expect(screen.getByTestId('home-specimen-inputs-card-code').props.children).toBe(
        'SEC.04 // UI SPECIMEN · INPUTS & ALERTS',
      );
      expect(screen.getByTestId('home-specimen-brand-card-code').props.children).toBe(
        'SEC.05 // UI SPECIMEN · BRAND & PALETTE',
      );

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
  });
});
