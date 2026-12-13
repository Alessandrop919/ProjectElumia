import type { MeResponse } from '@elumia/api-client';
import type { Session } from '@supabase/supabase-js';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useLocalSearchParams, usePathname, useRouter, useSegments } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import type { ReactNode } from 'react';
import { Appearance, Dimensions, Platform, Pressable, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import RootLayout from '@/app/_layout';
import AppGroupLayout, { unstable_settings } from '@/app/(app)/_layout';
import HomeScreen from '@/app/(app)/home';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { clearCachedAppearance, writeCachedAppearance } from '@/features/theme/appearance-storage';
import { ThemeProvider, useTheme } from '@/features/theme/ThemeProvider';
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
    accent_color: 'indigo',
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
      testID="trigger-preview-dark-rose"
      onPress={() => previewAppearance({ themeMode: 'dark', accentColor: 'rose' })}
    >
      <Text>Preview Dark Rose</Text>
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

describe('Unified (app) Tab Shell, Root Guard, and HomeScreen', () => {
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

  describe('(app)/_layout.tsx tab configuration', () => {
    it('exports unstable_settings with initialRouteName home and registers home/profile tabs', async () => {
      expect(unstable_settings).toEqual({ initialRouteName: 'home' });
      writeCachedAppearance({ themeMode: 'dark', accentColor: 'emerald' });

      await render(
        <ThemeProvider>
          <AppGroupLayout />
        </ThemeProvider>,
      );

      const container = screen.getByTestId('app-tabs-container');
      expect(container.props.style).toEqual(
        expect.arrayContaining([expect.objectContaining({ backgroundColor: '#0B1120' })]),
      );

      const tabsMock = Tabs as unknown as jest.Mock;
      const screenMock = Tabs.Screen as unknown as jest.Mock;
      expect(tabsMock).toHaveBeenCalledTimes(1);
      const tabsProps = tabsMock.mock.calls[0][0] as {
        initialRouteName?: unknown;
        screenOptions: {
          headerShown: boolean;
          sceneStyle: { backgroundColor: string };
          tabBarActiveTintColor: string;
          tabBarInactiveTintColor: string;
          tabBarStyle: unknown[];
        };
      };

      expect('initialRouteName' in tabsProps).toBe(false);
      expect(tabsProps.screenOptions.headerShown).toBe(false);
      expect(tabsProps.screenOptions.sceneStyle).toEqual({ backgroundColor: '#0B1120' });
      expect(tabsProps.screenOptions.tabBarActiveTintColor).toBe('#6EE7B7');
      expect(tabsProps.screenOptions.tabBarInactiveTintColor).toBe('#94A3B8');

      expect(screenMock).toHaveBeenCalledTimes(2);
      const homeProps = screenMock.mock.calls[0][0] as {
        name: string;
        options: {
          title: string;
          tabBarButtonTestID: string;
          tabBarIcon: (args: { color: string }) => ReactNode;
        };
      };
      const profileProps = screenMock.mock.calls[1][0] as {
        name: string;
        options: {
          title: string;
          tabBarButtonTestID: string;
          tabBarIcon: (args: { color: string }) => ReactNode;
        };
      };

      expect(homeProps.name).toBe('home');
      expect(homeProps.options.title).toBe('Home');
      expect(homeProps.options.tabBarButtonTestID).toBe('tab-home');

      expect(profileProps.name).toBe('profile');
      expect(profileProps.options.title).toBe('Profile');
      expect(profileProps.options.tabBarButtonTestID).toBe('tab-profile');

      const homeIconTree = await render(
        <View>{homeProps.options.tabBarIcon({ color: '#6EE7B7' })}</View>,
      );
      expect(homeIconTree.toJSON()).toMatchObject({
        children: [
          expect.objectContaining({
            props: expect.objectContaining({
              name: { ios: 'house.fill', android: 'home', web: 'home' },
              tintColor: '#6EE7B7',
              size: 22,
            }),
          }),
        ],
      });

      const profileIconTree = await render(
        <View>{profileProps.options.tabBarIcon({ color: '#94A3B8' })}</View>,
      );
      expect(profileIconTree.toJSON()).toMatchObject({
        children: [
          expect.objectContaining({
            props: expect.objectContaining({
              name: { ios: 'person.crop.circle.fill', android: 'person', web: 'person' },
              tintColor: '#94A3B8',
              size: 22,
            }),
          }),
        ],
      });
    });

    it('applies centered width containment to tabBarStyle on wide Web viewports only', async () => {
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

        const wideRender = await render(
          <ThemeProvider>
            <AppGroupLayout />
          </ThemeProvider>,
        );

        const tabsMock = Tabs as unknown as jest.Mock;
        const wideStyle = tabsMock.mock.calls[0][0].screenOptions.tabBarStyle as unknown[];
        expect(wideStyle).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              maxWidth: 520,
              width: '100%',
              alignSelf: 'center',
              marginBottom: 12,
              borderRadius: 14,
              borderWidth: 1,
            }),
          ]),
        );

        await wideRender.unmount();
        tabsMock.mockClear();

        Dimensions.set({
          window: {
            width: 390,
            height: 844,
            scale: 1,
            fontScale: 1,
          },
        });

        const narrowRender = await render(
          <ThemeProvider>
            <AppGroupLayout />
          </ThemeProvider>,
        );

        const narrowStyle = tabsMock.mock.calls[0][0].screenOptions.tabBarStyle as unknown[];
        expect(narrowStyle[1]).toBe(false);
        await narrowRender.unmount();
      } finally {
        Dimensions.set({ window: originalWindow });
      }
    });
  });

  describe('HomeScreen', () => {
    it('renders personalized greeting, avatar, preferences summary, live theme updates, workspace card, and Profile shortcut', async () => {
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

      expect(screen.getByTestId('home-email').props.children).toBe('ada@example.com');
      expect(screen.getByTestId('home-avatar-image').props.source).toEqual({
        uri: 'https://api.dicebear.com/9.x/bottts-neutral/png?seed=ada1234567890abc&size=128',
      });

      const summaryCard = screen.getByTestId('home-preferences-card');
      expect(summaryCard).toBeTruthy();
      expect(screen.getByTestId('home-pref-locale').props.children).toBe('en-US');
      expect(screen.getByTestId('home-pref-timezone').props.children).toBe('UTC');
      expect(screen.getByTestId('home-pref-units').props.children).toBe('Metric');
      expect(screen.getByTestId('home-pref-theme').props.children).toBe('System');
      expect(screen.getByTestId('home-pref-accent').props.children).toBe('Indigo');

      const workspaceCard = screen.getByTestId('home-workspace-ready-card');
      expect(workspaceCard).toBeTruthy();
      expect(screen.getByText('Workspace ready')).toBeTruthy();

      // Live ThemeProvider preview immediately updates HomeScreen summary values and swatch dot.
      await fireEvent.press(screen.getByTestId('trigger-preview-dark-rose'));
      expect(screen.getByTestId('home-pref-theme').props.children).toBe('Dark');
      expect(screen.getByTestId('home-pref-accent').props.children).toBe('Rose');
      expect(screen.getByTestId('home-pref-accent-dot').props.style).toEqual(
        expect.arrayContaining([expect.objectContaining({ backgroundColor: '#FB7185' })]),
      );

      await fireEvent.press(screen.getByTestId('home-open-profile-button'));
      expect(mockNavigate).toHaveBeenCalledWith('/(app)/profile');
    });
  });
});
