import type { MeResponse } from '@elumia/api-client';
import type { AuthChangeEvent, Session } from '@supabase/supabase-js';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { useLocalSearchParams, useRouter, useSegments } from 'expo-router';
import type { ReactNode } from 'react';
import { Appearance, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import ProfileScreen from '@/app/(app)/profile';
import AuthCallbackScreen from '@/app/(auth)/callback';
import ResetPasswordScreen from '@/app/(auth)/reset-password';
import ProfileSetupScreen from '@/app/(onboarding)/profile-setup';
import { AuthProvider, useAuth } from '@/features/auth/AuthProvider';
import { BriefingTargetsSheet } from '@/features/observatory/BriefingTargetsSheet';
import { clearCachedAppearance, readCachedAppearance } from '@/features/theme/appearance-storage';
import { ThemeProvider, useTheme } from '@/features/theme/ThemeProvider';
import { DARK_THEMES, LIGHT_THEMES } from '@/features/theme/tokens';
import { supabase } from '@/lib/supabase';
import { ICON_PATHS } from '@/ui/primitives/Icon';
import { PALETTES } from '@/ui/tokens';

type AuthStateCallback = (event: AuthChangeEvent, session: Session | null) => void;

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

const UPDATED_ME: MeResponse = {
  user_id: '11111111-1111-1111-1111-111111111111',
  onboarding_state: 'completed',
  profile: {
    display_name: 'Grace Hopper',
    locale: 'en-GB',
    timezone: 'Europe/London',
    unit_system: 'imperial',
    avatar_url: 'https://api.dicebear.com/9.x/shapes/png?seed=grace1234567890a&size=128',
    theme_mode: 'dark',
    dark_theme: 'kepler',
    light_theme: 'aurora',
    created_at: '2026-12-12T00:00:00Z',
    updated_at: '2026-12-12T01:00:00Z',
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

function AuthStatusObserver({ children }: { children: ReactNode }) {
  const { status, me } = useAuth();
  const { activeThemeId, themeMode, darkTheme, lightTheme } = useTheme();
  return (
    <View style={{ flex: 1 }}>
      <Text testID="observed-auth-status">{status}</Text>
      <Text testID="observed-display-name">{me?.profile?.display_name ?? 'none'}</Text>
      <Text testID="observed-active-theme">{activeThemeId}</Text>
      <Text testID="observed-theme-state">{`${themeMode}|${darkTheme}|${lightTheme}`}</Text>
      {children}
    </View>
  );
}

function TestProviders({ children }: { children: ReactNode }) {
  return (
    <SafeAreaProvider initialMetrics={INITIAL_SAFE_AREA_METRICS}>
      <ThemeProvider>
        <AuthProvider>
          <AuthStatusObserver>{children}</AuthStatusObserver>
        </AuthProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

describe('Profile, Onboarding, Callback, and Recovery UI Flows', () => {
  let mockFetch: jest.Mock;
  let mockReplace: jest.Mock;
  let mockPush: jest.Mock;
  let authCallback: AuthStateCallback | null = null;
  const originalFetch = globalThis.fetch;

  beforeEach(async () => {
    await clearCachedAppearance();
    jest.clearAllMocks();
    jest.spyOn(Appearance, 'getColorScheme').mockReturnValue('light');
    authCallback = null;

    mockFetch = jest.fn();
    globalThis.fetch = mockFetch as unknown as typeof fetch;

    mockReplace = jest.fn();
    mockPush = jest.fn();
    (useRouter as jest.Mock).mockReturnValue({
      replace: mockReplace,
      push: mockPush,
      back: jest.fn(),
    });
    (useLocalSearchParams as jest.Mock).mockReturnValue({});
    (useSegments as jest.Mock).mockReturnValue([]);

    (supabase.auth.onAuthStateChange as jest.Mock).mockImplementation(
      (cb: AuthStateCallback) => {
        authCallback = cb;
        return {
          data: {
            subscription: {
              unsubscribe: jest.fn(),
            },
          },
        };
      },
    );
    (supabase.auth.signOut as jest.Mock).mockResolvedValue({ error: null });
  });

  afterAll(() => {
    globalThis.fetch = originalFetch;
  });

  describe('Onboarding ProfileSetupScreen', () => {
    it('blocks blank display_name submission client-side without calling API', async () => {
      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: MOCK_SESSION },
        error: null,
      });
      mockFetch.mockResolvedValueOnce(makeJsonResponse(200, NEEDS_PROFILE_ME));

      await render(
        <TestProviders>
          <ProfileSetupScreen />
        </TestProviders>,
      );

      await waitFor(() => {
        expect(screen.getByTestId('observed-auth-status').props.children).toBe('NeedsProfile');
      });

      expect(screen.getByRole('header', { name: 'Set up your profile' })).toBeTruthy();
      expect(screen.queryByTestId('profile-body-data-button')).toBeNull();
      expect(screen.queryByTestId('body-weight-input')).toBeNull();

      await fireEvent.changeText(
        screen.getByTestId('profile-setup-display-name-input'),
        '   ',
      );
      await fireEvent.press(screen.getByTestId('profile-setup-submit-button'));

      expect(screen.getByTestId('profile-setup-display-name-input-error').props.children).toBe(
        'Display name is required.',
      );
      // Only the initial GET /v1/me call should have been made.
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    async function renderSetup(...responses: Response[]) {
      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: MOCK_SESSION },
        error: null,
      });
      mockFetch.mockResolvedValueOnce(makeJsonResponse(200, NEEDS_PROFILE_ME));
      for (const response of responses) {
        mockFetch.mockResolvedValueOnce(response);
      }
      await render(
        <TestProviders>
          <ProfileSetupScreen />
        </TestProviders>,
      );
      await waitFor(() => {
        expect(screen.getByTestId('observed-auth-status').props.children).toBe('NeedsProfile');
      });
    }

    it('draws decorative icons and keeps the field labels and hints', async () => {
      await renderSetup();

      const submit = screen.getByTestId('profile-setup-submit-button');
      expect(submit).toHaveAccessibleName('Complete setup');
      expect(submit.queryAll((node) => node.props.d === ICON_PATHS.check)).toHaveLength(1);
      const units = screen.getByText('Unit system').parent!;
      expect(units.queryAll((node) => node.props.d === ICON_PATHS.volume)).toHaveLength(1);
      expect(screen.queryByRole('img', { name: /Unit system|Complete setup/ })).toBeNull();
      expect(screen.getByText('Set your name, region, and units.')).toBeOnTheScreen();
      expect(screen.getByText('Display name')).toBeOnTheScreen();
      expect(screen.getByText('Country and language preference.')).toBeOnTheScreen();
      expect(screen.getByText('Used for your weekly summary.')).toBeOnTheScreen();
    });

    it.each([1, 80])('accepts a display name of %i characters', async (length) => {
      await renderSetup(makeJsonResponse(200, COMPLETED_ME));

      await fireEvent.changeText(
        screen.getByTestId('profile-setup-display-name-input'),
        'a'.repeat(length),
      );
      await fireEvent.press(screen.getByTestId('profile-setup-submit-button'));

      await waitFor(() => {
        expect(screen.getByTestId('observed-auth-status').props.children).toBe('Completed');
      });
    });

    it('rejects a display name of 81 characters without a request', async () => {
      await renderSetup();

      await fireEvent.changeText(
        screen.getByTestId('profile-setup-display-name-input'),
        'a'.repeat(81),
      );
      await fireEvent.press(screen.getByTestId('profile-setup-submit-button'));

      expect(screen.getByTestId('profile-setup-display-name-input-error').props.children).toBe(
        'Display name must be 80 characters or fewer.',
      );
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it('submits atomic PUT /v1/me/profile and transitions NeedsProfile -> Completed', async () => {
      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: MOCK_SESSION },
        error: null,
      });
      mockFetch
        .mockResolvedValueOnce(makeJsonResponse(200, NEEDS_PROFILE_ME))
        .mockResolvedValueOnce(makeJsonResponse(200, COMPLETED_ME));

      await render(
        <TestProviders>
          <ProfileSetupScreen />
        </TestProviders>,
      );

      await waitFor(() => {
        expect(screen.getByTestId('observed-auth-status').props.children).toBe('NeedsProfile');
      });

      await fireEvent.changeText(
        screen.getByTestId('profile-setup-display-name-input'),
        '  Ada Lovelace  ',
      );
      await fireEvent.press(screen.getByTestId('profile-setup-locale-input'));
      await fireEvent.changeText(
        screen.getByTestId('profile-setup-locale-input-search'),
        'italy',
      );
      expect(screen.queryByTestId('profile-setup-locale-input-option-fr-FR')).toBeNull();
      await fireEvent.press(screen.getByTestId('profile-setup-locale-input-option-it-IT'));
      await fireEvent.press(screen.getByTestId('profile-setup-timezone-input'));
      await fireEvent.changeText(
        screen.getByTestId('profile-setup-timezone-input-search'),
        'italy',
      );
      await fireEvent.press(
        screen.getByTestId('profile-setup-timezone-input-option-Europe/Rome'),
      );
      await fireEvent.press(screen.getByTestId('profile-setup-submit-button'));

      await waitFor(() => {
        expect(screen.getByTestId('observed-auth-status').props.children).toBe('Completed');
      });

      expect(screen.getByTestId('observed-display-name').props.children).toBe('Ada Lovelace');
      expect(mockFetch).toHaveBeenCalledTimes(2);
      const putRequest = mockFetch.mock.calls[1][0] as Request;
      const sentBody = JSON.parse(await putRequest.text()) as Record<string, unknown>;
      expect(sentBody).toEqual({
        display_name: 'Ada Lovelace',
        locale: 'it-IT',
        timezone: 'Europe/Rome',
        unit_system: 'metric',
      });
    });

    it('preserves form input with in-place error on 503 failure and succeeds on retry', async () => {
      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: MOCK_SESSION },
        error: null,
      });
      mockFetch
        .mockResolvedValueOnce(makeJsonResponse(200, NEEDS_PROFILE_ME))
        .mockResolvedValueOnce(
          makeJsonResponse(503, {
            error: {
              code: 'auth_service_unavailable',
              message: 'Auth service temporarily unavailable',
              details: null,
            },
          }),
        )
        .mockResolvedValueOnce(makeJsonResponse(200, COMPLETED_ME));

      await render(
        <TestProviders>
          <ProfileSetupScreen />
        </TestProviders>,
      );

      await waitFor(() => {
        expect(screen.getByTestId('observed-auth-status').props.children).toBe('NeedsProfile');
      });

      await fireEvent.changeText(
        screen.getByTestId('profile-setup-display-name-input'),
        'Ada Lovelace',
      );
      await fireEvent.press(screen.getByTestId('profile-setup-submit-button'));

      await waitFor(() => {
        expect(
          within(screen.getByTestId('profile-setup-error-banner')).getByText(
            'Auth service temporarily unavailable',
          ),
        ).toBeTruthy();
      });

      // Form stays mounted in NeedsProfile with user input preserved.
      expect(screen.getByTestId('observed-auth-status').props.children).toBe('NeedsProfile');
      expect(screen.getByTestId('profile-setup-display-name-input').props.value).toBe(
        'Ada Lovelace',
      );

      await fireEvent.press(screen.getByTestId('profile-setup-error-banner-retry'));

      await waitFor(() => {
        expect(screen.getByTestId('observed-auth-status').props.children).toBe('Completed');
      });
    });

    it('signs out locally from onboarding screen', async () => {
      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: MOCK_SESSION },
        error: null,
      });
      mockFetch.mockResolvedValueOnce(makeJsonResponse(200, NEEDS_PROFILE_ME));

      await render(
        <TestProviders>
          <ProfileSetupScreen />
        </TestProviders>,
      );

      await waitFor(() => {
        expect(screen.getByTestId('observed-auth-status').props.children).toBe('NeedsProfile');
      });

      await fireEvent.press(screen.getByTestId('profile-setup-signout-button'));

      await waitFor(() => {
        expect(screen.getByTestId('observed-auth-status').props.children).toBe(
          'Unauthenticated',
        );
      });
      expect(supabase.auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
    });
  });

  describe('Account ProfileScreen', () => {
    it('renders saved profile and its sections, persists valid updates into AuthProvider, and signs out locally', async () => {
      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: MOCK_SESSION },
        error: null,
      });
      mockFetch
        .mockResolvedValueOnce(makeJsonResponse(200, COMPLETED_ME))
        .mockResolvedValueOnce(makeJsonResponse(200, UPDATED_ME));

      await render(
        <TestProviders>
          <ProfileScreen />
        </TestProviders>,
      );

      await waitFor(() => {
        expect(screen.getByTestId('profile-display-name-input').props.value).toBe(
          'Ada Lovelace',
        );
      });

      expect(screen.getByRole('header', { name: 'Profile' })).toBeTruthy();
      expect(screen.getByRole('header', { name: 'Appearance' })).toBeTruthy();
      expect(screen.getByRole('header', { name: 'You' })).toBeTruthy();
      expect(screen.getByTestId('profile-email')).toHaveTextContent('ada@example.com');
      expect(screen.getByTestId('profile-locale-input-code').props.children).toBe('en-US');
      expect(screen.getByTestId('profile-timezone-input-code').props.children).toBe('UTC');

      await fireEvent.changeText(
        screen.getByTestId('profile-display-name-input'),
        'Grace Hopper',
      );
      await fireEvent.press(screen.getByTestId('profile-locale-input'));
      await fireEvent.press(screen.getByTestId('profile-locale-input-option-en-GB'));
      await fireEvent.press(screen.getByTestId('profile-timezone-input'));
      await fireEvent.press(screen.getByTestId('profile-timezone-input-option-Europe/London'));
      await fireEvent.press(screen.getByTestId('profile-unit-imperial'));
      await fireEvent.press(screen.getByTestId('profile-save-button'));

      await waitFor(() => {
        expect(screen.getByTestId('observed-display-name').props.children).toBe('Grace Hopper');
      });
      expect(screen.getByTestId('profile-save-success')).toBeTruthy();

      await fireEvent.press(screen.getByTestId('profile-signout-button'));

      await waitFor(() => {
        expect(screen.getByTestId('observed-auth-status').props.children).toBe(
          'Unauthenticated',
        );
      });
      expect(supabase.auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
    });

    it('surfaces 422 validation errors in-place without losing edited input', async () => {
      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: MOCK_SESSION },
        error: null,
      });
      mockFetch
        .mockResolvedValueOnce(makeJsonResponse(200, COMPLETED_ME))
        .mockResolvedValueOnce(
          makeJsonResponse(422, {
            error: {
              code: 'validation_error',
              message: 'Validation failed',
              details: [{ loc: ['body', 'timezone'], msg: 'Invalid IANA timezone' }],
            },
          }),
        );

      await render(
        <TestProviders>
          <ProfileScreen />
        </TestProviders>,
      );

      await waitFor(() => {
        expect(screen.getByTestId('profile-display-name-input').props.value).toBe(
          'Ada Lovelace',
        );
      });

      await fireEvent.press(screen.getByTestId('profile-timezone-input'));
      await fireEvent.press(screen.getByTestId('profile-timezone-input-option-Europe/Rome'));
      await fireEvent.press(screen.getByTestId('profile-save-button'));

      await waitFor(() => {
        expect(screen.getByTestId('profile-timezone-input-error').props.children).toBe(
          'Invalid IANA timezone',
        );
      });
      expect(screen.getByTestId('profile-error-banner')).toHaveTextContent('Validation failed', {
          exact: false,
        });
      expect(screen.getByTestId('profile-timezone-input-code').props.children).toBe(
        'Europe/Rome',
      );
    });

    it('switches DiceBear avatar style, regenerates seed, and persists avatar_url via PUT /v1/me/profile', async () => {
      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: MOCK_SESSION },
        error: null,
      });
      mockFetch
        .mockResolvedValueOnce(makeJsonResponse(200, COMPLETED_ME))
        .mockResolvedValueOnce(makeJsonResponse(200, UPDATED_ME));

      await render(
        <TestProviders>
          <ProfileScreen />
        </TestProviders>,
      );

      await waitFor(() => {
        expect(screen.getByTestId('profile-display-name-input').props.value).toBe(
          'Ada Lovelace',
        );
      });

      expect(screen.getByTestId('profile-avatar-style-bottts-neutral')).toBeChecked();
      expect(screen.getByTestId('profile-avatar-style-shapes')).toBeTruthy();
      expect(screen.getByTestId('profile-avatar-style-identicon')).toBeTruthy();
      expect(screen.queryByTestId('profile-avatar-style-lorelei')).toBeNull();
      expect(screen.queryByTestId('profile-avatar-style-pixel-art')).toBeNull();
      expect(screen.queryByTestId('profile-avatar-style-thumbs')).toBeNull();
      expect(screen.getByTestId('profile-avatar-preview-image').props.source).toEqual({
        uri: 'https://api.dicebear.com/9.x/bottts-neutral/png?seed=ada1234567890abc&size=128',
      });

      await fireEvent.press(screen.getByTestId('profile-avatar-style-shapes'));

      expect(screen.getByTestId('profile-avatar-style-shapes')).toBeChecked();
      const shapesBeforeRegen =
        'https://api.dicebear.com/9.x/shapes/png?seed=ada1234567890abc&size=128';
      expect(screen.getByTestId('profile-avatar-preview-image').props.source).toEqual({
        uri: shapesBeforeRegen,
      });

      await fireEvent.press(screen.getByTestId('profile-avatar-regenerate'));

      const regeneratedUri = (
        screen.getByTestId('profile-avatar-preview-image').props.source as { uri: string }
      ).uri;
      expect(regeneratedUri).toMatch(
        /^https:\/\/api\.dicebear\.com\/9\.x\/shapes\/png\?seed=[0-9a-f]{16}&size=128$/,
      );
      expect(regeneratedUri).not.toBe(shapesBeforeRegen);

      await fireEvent.press(screen.getByTestId('profile-save-button'));

      await waitFor(() => {
        expect(screen.getByTestId('profile-save-success')).toBeTruthy();
      });

      const putRequest = mockFetch.mock.calls[1][0] as Request;
      const sentBody = JSON.parse(await putRequest.text()) as Record<string, unknown>;
      expect(sentBody).toEqual({
        display_name: 'Ada Lovelace',
        avatar_url: regeneratedUri,
      });
    });

    it('renders all 5 Dark + 5 Light space themes, updates UI live on selection, and persists theme_mode/dark_theme/light_theme via PUT /v1/me/profile', async () => {
      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: MOCK_SESSION },
        error: null,
      });
      mockFetch
        .mockResolvedValueOnce(makeJsonResponse(200, COMPLETED_ME))
        .mockResolvedValueOnce(makeJsonResponse(200, UPDATED_ME));

      await render(
        <TestProviders>
          <ProfileScreen />
        </TestProviders>,
      );

      await waitFor(() => {
        expect(screen.getByTestId('profile-display-name-input').props.value).toBe(
          'Ada Lovelace',
        );
      });

      // In default "system" mode with OS color scheme = "light", ONLY Daylight ephemeris is visible.
      expect(screen.queryByTestId('profile-dark-theme-group')).toBeNull();
      expect(screen.getByTestId('profile-light-theme-group')).toBeTruthy();
      for (const lightTheme of LIGHT_THEMES) {
        expect(screen.getByTestId(`profile-light-theme-${lightTheme.id}`)).toBeTruthy();
      }

      // Switching to "light" mode keeps only Daylight ephemeris themes visible.
      await fireEvent.press(screen.getByTestId('profile-theme-mode-light'));
      expect(screen.queryByTestId('profile-dark-theme-group')).toBeNull();
      expect(screen.getByTestId('profile-light-theme-group')).toBeTruthy();
      await fireEvent.press(screen.getByTestId('profile-light-theme-aurora'));
      expect(screen.getByTestId('profile-light-theme-aurora')).toBeChecked();

      // Switching to "dark" mode shows only Dark observatory themes (all 5).
      await fireEvent.press(screen.getByTestId('profile-theme-mode-dark'));
      expect(screen.getByTestId('profile-dark-theme-group')).toBeTruthy();
      expect(screen.queryByTestId('profile-light-theme-group')).toBeNull();
      for (const darkTheme of DARK_THEMES) {
        expect(screen.getByTestId(`profile-dark-theme-${darkTheme.id}`)).toBeTruthy();
      }
      await fireEvent.press(screen.getByTestId('profile-dark-theme-kepler'));

      expect(screen.getByTestId('profile-theme-mode-dark')).toBeChecked();
      expect(screen.getByTestId('profile-dark-theme-kepler')).toBeChecked();

      expect(StyleSheet.flatten(screen.getByTestId('profile-screen').props.style)).toMatchObject({
        backgroundColor: PALETTES.kepler.sky,
      });
      expect(screen.getByTestId('observed-active-theme').props.children).toBe('kepler');

      await fireEvent.press(screen.getByTestId('profile-save-button'));

      await waitFor(() => {
        expect(screen.getByTestId('profile-save-success')).toBeTruthy();
      });

      const putRequest = mockFetch.mock.calls[1][0] as Request;
      const sentBody = JSON.parse(await putRequest.text()) as Record<string, unknown>;
      expect(sentBody).toEqual({
        display_name: 'Ada Lovelace',
        theme_mode: 'dark',
        dark_theme: 'kepler',
        light_theme: 'aurora',
      });
      expect('accent_color' in sentBody).toBe(false);
    });

    it('reverts unsaved live space theme preview when unmounting without saving', async () => {
      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: MOCK_SESSION },
        error: null,
      });
      mockFetch.mockResolvedValueOnce(makeJsonResponse(200, COMPLETED_ME));

      function UnmountHarness() {
        const [showProfile, setShowProfile] = [true, jest.fn()];
        void setShowProfile;
        return showProfile ? <ProfileScreen /> : null;
      }

      function ToggleableProfileHarness() {
        return <UnmountHarness />;
      }

      const view = await render(
        <SafeAreaProvider initialMetrics={INITIAL_SAFE_AREA_METRICS}>
          <ThemeProvider>
            <AuthProvider>
              <AuthStatusObserver>
                <ToggleableProfileHarness />
              </AuthStatusObserver>
            </AuthProvider>
          </ThemeProvider>
        </SafeAreaProvider>,
      );

      await waitFor(() => {
        expect(screen.getByTestId('profile-display-name-input').props.value).toBe(
          'Ada Lovelace',
        );
      });

      await fireEvent.press(screen.getByTestId('profile-theme-mode-dark'));
      await fireEvent.press(screen.getByTestId('profile-dark-theme-betelgeuse'));
      expect(screen.getByTestId('observed-theme-state').props.children).toBe(
        'dark|betelgeuse|aphelion',
      );

      // Re-render without ProfileScreen while keeping ThemeProvider mounted.
      await view.rerender(
        <SafeAreaProvider initialMetrics={INITIAL_SAFE_AREA_METRICS}>
          <ThemeProvider>
            <AuthProvider>
              <AuthStatusObserver>
                <Text testID="other-tab">Home</Text>
              </AuthStatusObserver>
            </AuthProvider>
          </ThemeProvider>
        </SafeAreaProvider>,
      );

      expect(screen.getByTestId('observed-theme-state').props.children).toBe(
        'system|umbra|aphelion',
      );
      expect(readCachedAppearance()).toEqual({
        themeMode: 'system',
        darkTheme: 'umbra',
        lightTheme: 'aphelion',
      });
    });

    it('reverts unsaved live space theme preview when switching away from Profile tab without saving', async () => {
      (useSegments as jest.Mock).mockReturnValue(['(app)', 'profile']);
      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: MOCK_SESSION },
        error: null,
      });
      mockFetch.mockResolvedValueOnce(makeJsonResponse(200, COMPLETED_ME));

      const view = await render(
        <TestProviders>
          <ProfileScreen />
        </TestProviders>,
      );

      await waitFor(() => {
        expect(screen.getByTestId('profile-display-name-input').props.value).toBe(
          'Ada Lovelace',
        );
      });

      await fireEvent.press(screen.getByTestId('profile-theme-mode-light'));
      await fireEvent.press(screen.getByTestId('profile-light-theme-ares'));
      expect(screen.getByTestId('observed-theme-state').props.children).toBe(
        'light|umbra|ares',
      );

      // Simulate Expo Router switching active tab to Home (blurring Profile without unmounting).
      (useSegments as jest.Mock).mockReturnValue(['(app)', 'home']);
      await view.rerender(
        <TestProviders>
          <ProfileScreen />
        </TestProviders>,
      );

      await waitFor(() => {
        expect(screen.getByTestId('observed-theme-state').props.children).toBe(
          'system|umbra|aphelion',
        );
      });
      expect(screen.getByTestId('profile-light-theme-aphelion')).toBeChecked();
      expect(readCachedAppearance()).toEqual({
        themeMode: 'system',
        darkTheme: 'umbra',
        lightTheme: 'aphelion',
      });
    });

    it('keeps the saved theme on leaving Profile, and restores it after a later preview', async () => {
      (useSegments as jest.Mock).mockReturnValue(['(app)', 'profile']);
      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: MOCK_SESSION },
        error: null,
      });
      mockFetch
        .mockResolvedValueOnce(makeJsonResponse(200, COMPLETED_ME))
        .mockResolvedValueOnce(makeJsonResponse(200, UPDATED_ME));
      const ui = () => (
        <TestProviders>
          <ProfileScreen />
        </TestProviders>
      );

      const view = await render(ui());
      await waitFor(() => {
        expect(screen.getByTestId('profile-display-name-input').props.value).toBe(
          'Ada Lovelace',
        );
      });

      await fireEvent.press(screen.getByTestId('profile-theme-mode-dark'));
      await fireEvent.press(screen.getByTestId('profile-dark-theme-kepler'));
      await fireEvent.press(screen.getByTestId('profile-save-button'));
      await waitFor(() => {
        expect(screen.getByTestId('profile-save-success')).toBeTruthy();
      });

      const leave = async () => {
        (useSegments as jest.Mock).mockReturnValue(['(app)', 'home']);
        await view.rerender(ui());
      };
      await leave();
      expect(screen.getByTestId('observed-theme-state').props.children).toBe('dark|kepler|aurora');

      (useSegments as jest.Mock).mockReturnValue(['(app)', 'profile']);
      await view.rerender(ui());
      await fireEvent.press(screen.getByTestId('profile-dark-theme-europa'));
      await leave();

      await waitFor(() => {
        expect(screen.getByTestId('observed-theme-state').props.children).toBe(
          'dark|kepler|aurora',
        );
      });
    });

    it('preserves avatar and theme selections on 503 failure, retries, and surfaces 422 avatar/theme errors', async () => {
      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: MOCK_SESSION },
        error: null,
      });
      mockFetch
        .mockResolvedValueOnce(makeJsonResponse(200, COMPLETED_ME))
        .mockResolvedValueOnce(
          makeJsonResponse(503, {
            error: {
              code: 'auth_service_unavailable',
              message: 'Auth service temporarily unavailable',
              details: null,
            },
          }),
        )
        .mockResolvedValueOnce(
          makeJsonResponse(422, {
            error: {
              code: 'validation_error',
              message: 'Validation failed',
              details: [{ loc: ['body', 'avatar_url'], msg: 'Disallowed avatar URL' }],
            },
          }),
        )
        .mockResolvedValueOnce(makeJsonResponse(200, UPDATED_ME));

      await render(
        <TestProviders>
          <ProfileScreen />
        </TestProviders>,
      );

      await waitFor(() => {
        expect(screen.getByTestId('profile-display-name-input').props.value).toBe(
          'Ada Lovelace',
        );
      });

      await fireEvent.press(screen.getByTestId('profile-avatar-style-identicon'));
      await fireEvent.press(screen.getByTestId('profile-theme-mode-dark'));
      await fireEvent.press(screen.getByTestId('profile-dark-theme-europa'));
      await fireEvent.press(screen.getByTestId('profile-save-button'));

      await waitFor(() => {
        expect(screen.getByTestId('profile-error-banner')).toHaveTextContent('Auth service temporarily unavailable', {
          exact: false,
        });
      });
      expect(screen.getByTestId('profile-avatar-style-identicon')).toBeChecked();
      expect(screen.getByTestId('profile-theme-mode-dark')).toBeChecked();
      expect(screen.getByTestId('profile-dark-theme-europa')).toBeChecked();

      await fireEvent.press(screen.getByTestId('profile-error-banner-retry'));

      await waitFor(() => {
        expect(screen.getByTestId('profile-error-banner')).toHaveTextContent('Validation failed', {
          exact: false,
        });
      });
      expect(screen.getByText('Disallowed avatar URL')).toBeTruthy();

      await fireEvent.press(screen.getByTestId('profile-error-banner-retry'));

      await waitFor(() => {
        expect(screen.getByTestId('profile-save-success')).toBeTruthy();
      });
      // The drafts give way to the server values, the theme ones too.
      expect(screen.getByTestId('profile-avatar-style-shapes')).toBeChecked();
      expect(screen.getByTestId('profile-dark-theme-kepler')).toBeChecked();
    });

    it('keeps unsaved edits and picks up new targets when the briefing sheet saves', async () => {
      const savedByModal: MeResponse = {
        ...COMPLETED_ME,
        profile: {
          ...COMPLETED_ME.profile!,
          weekly_workout_target: 6,
          daily_step_target: 12000,
          updated_at: '2026-12-12T02:00:00Z',
        },
      };
      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: MOCK_SESSION },
        error: null,
      });
      mockFetch
        .mockResolvedValueOnce(makeJsonResponse(200, COMPLETED_ME))
        .mockResolvedValueOnce(makeJsonResponse(200, savedByModal))
        .mockResolvedValueOnce(makeJsonResponse(200, UPDATED_ME));

      // Both tabs stay mounted, as in the real tab navigator.
      await render(
        <TestProviders>
          <ProfileScreen />
          <BriefingTargetsSheet visible onClose={jest.fn()} onSaved={jest.fn()} />
        </TestProviders>,
      );
      await waitFor(() => {
        expect(screen.getByTestId('profile-display-name-input').props.value).toBe(
          'Ada Lovelace',
        );
      });

      await fireEvent.changeText(screen.getByTestId('profile-display-name-input'), 'Unsaved name');
      await fireEvent.changeText(screen.getByTestId('profile-step-target-input'), '7000');
      await fireEvent.changeText(screen.getByTestId('briefing-targets-workout-input'), '6');
      await fireEvent.changeText(screen.getByTestId('briefing-targets-step-input'), '12000');
      await fireEvent.press(screen.getByTestId('briefing-targets-save-button'));

      await waitFor(() => {
        expect(screen.getByTestId('profile-workout-target-input').props.value).toBe('6');
      });
      expect(screen.getByTestId('profile-display-name-input').props.value).toBe('Unsaved name');
      expect(screen.getByTestId('profile-step-target-input').props.value).toBe('7000');

      await fireEvent.press(screen.getByTestId('profile-save-button'));
      await waitFor(() => {
        expect(screen.getByTestId('profile-save-success')).toBeTruthy();
      });
      const putRequest = mockFetch.mock.calls[2][0] as Request;
      expect(JSON.parse(await putRequest.text())).toEqual({
        display_name: 'Unsaved name',
        daily_step_target: 7000,
      });
      // A successful Profile save drops the drafts and shows the server values.
      expect(screen.getByTestId('profile-display-name-input').props.value).toBe('Grace Hopper');
    });

    async function renderWithTargets(...responses: Response[]) {
      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: MOCK_SESSION },
        error: null,
      });
      mockFetch.mockResolvedValueOnce(
        makeJsonResponse(200, {
          ...COMPLETED_ME,
          profile: {
            ...COMPLETED_ME.profile,
            weekly_workout_target: 5,
            daily_step_target: 9000,
          },
        }),
      );
      for (const response of responses) {
        mockFetch.mockResolvedValueOnce(response);
      }

      await render(
        <TestProviders>
          <ProfileScreen />
        </TestProviders>,
      );

      await waitFor(() => {
        expect(screen.getByTestId('profile-display-name-input').props.value).toBe(
          'Ada Lovelace',
        );
      });
    }

    it.each([
      ['profile-workout-target-input', '3', { weekly_workout_target: 3 }],
      ['profile-step-target-input', '12000', { daily_step_target: 12000 }],
      ['profile-workout-target-input', '1', { weekly_workout_target: 1 }],
      ['profile-workout-target-input', '14', { weekly_workout_target: 14 }],
      ['profile-step-target-input', '1000', { daily_step_target: 1000 }],
      ['profile-step-target-input', '50000', { daily_step_target: 50000 }],
    ])('shows stored targets and sends only the changed one (%s = %s)', async (testID, text, sent) => {
      await renderWithTargets(makeJsonResponse(200, UPDATED_ME));

      expect(screen.getByTestId('profile-workout-target-input').props.value).toBe('5');
      expect(screen.getByTestId('profile-step-target-input').props.value).toBe('9000');

      await fireEvent.changeText(screen.getByTestId(testID), text);
      await fireEvent.press(screen.getByTestId('profile-save-button'));

      await waitFor(() => {
        expect(screen.getByTestId('profile-save-success')).toBeTruthy();
      });
      const putRequest = mockFetch.mock.calls[1][0] as Request;
      expect(JSON.parse(await putRequest.text())).toEqual({
        display_name: 'Ada Lovelace',
        ...sent,
      });
    });

    it.each([
      ['profile-workout-target-input', '0'],
      ['profile-workout-target-input', '15'],
      ['profile-workout-target-input', ''],
      ['profile-workout-target-input', '2.5'],
      ['profile-step-target-input', '999'],
      ['profile-step-target-input', '50001'],
      ['profile-step-target-input', ''],
      ['profile-step-target-input', '8000.5'],
    ])('rejects an invalid target without a request (%s = "%s")', async (testID, text) => {
      await renderWithTargets();

      await fireEvent.changeText(screen.getByTestId(testID), text);
      await fireEvent.press(screen.getByTestId('profile-save-button'));

      expect(screen.getByTestId(`${testID}-error`)).toBeTruthy();
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it('shows server target errors on the matching fields', async () => {
      await renderWithTargets(
        makeJsonResponse(422, {
          error: {
            code: 'validation_error',
            message: 'Validation failed',
            details: [
              { loc: ['body', 'weekly_workout_target'], msg: 'Bad workout target' },
              { loc: ['body', 'daily_step_target'], msg: 'Bad step target' },
            ],
          },
        }),
      );

      await fireEvent.press(screen.getByTestId('profile-save-button'));

      await waitFor(() => {
        expect(screen.getByTestId('profile-workout-target-input-error').props.children).toBe(
          'Bad workout target',
        );
      });
      expect(screen.getByTestId('profile-step-target-input-error').props.children).toBe(
        'Bad step target',
      );
    });

    it('opens Body Data from Profile', async () => {
      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: MOCK_SESSION },
        error: null,
      });
      mockFetch.mockResolvedValueOnce(makeJsonResponse(200, COMPLETED_ME));

      await render(
        <TestProviders>
          <ProfileScreen />
        </TestProviders>,
      );

      await waitFor(() => {
        expect(screen.getByTestId('profile-body-data-button')).toBeTruthy();
      });

      await fireEvent.press(screen.getByTestId('profile-body-data-button'));
      expect(mockPush).toHaveBeenCalledWith('/(app)/profile/body');
    });
  });

  describe('AuthCallbackScreen', () => {
    it('exchanges PKCE code on same-device verification and triggers GET /v1/me bootstrap', async () => {
      (useLocalSearchParams as jest.Mock).mockReturnValue({ code: 'pkce-verify-code' });
      (supabase.auth.getSession as jest.Mock)
        .mockResolvedValueOnce({ data: { session: null }, error: null })
        .mockResolvedValue({ data: { session: MOCK_SESSION }, error: null });
      (supabase.auth.exchangeCodeForSession as jest.Mock).mockResolvedValueOnce({
        data: { session: MOCK_SESSION },
        error: null,
      });
      mockFetch.mockResolvedValueOnce(makeJsonResponse(200, NEEDS_PROFILE_ME));

      await render(
        <TestProviders>
          <AuthCallbackScreen />
        </TestProviders>,
      );

      await waitFor(() => {
        expect(supabase.auth.exchangeCodeForSession).toHaveBeenCalledWith('pkce-verify-code');
      });

      await waitFor(() => {
        expect(screen.getByTestId('observed-auth-status').props.children).toBe('NeedsProfile');
      });
    });

    it('renders cross-device confirmation fallback when code_verifier is missing', async () => {
      (useLocalSearchParams as jest.Mock).mockReturnValue({ code: 'cross-device-code' });
      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: null },
        error: null,
      });
      (supabase.auth.exchangeCodeForSession as jest.Mock).mockResolvedValueOnce({
        data: { session: null },
        error: {
          code: 'pkce_code_verifier_not_found',
          message: 'both auth code and code verifier should be non-empty',
        },
      });

      await render(
        <TestProviders>
          <AuthCallbackScreen />
        </TestProviders>,
      );

      await waitFor(() => {
        expect(screen.getByTestId('callback-cross-device-fallback')).toBeTruthy();
      });

      await fireEvent.press(screen.getByTestId('callback-continue-signin-button'));
      expect(mockReplace).toHaveBeenCalledWith('/(auth)/login');
    });
  });

  describe('ResetPasswordScreen', () => {
    it('enters PasswordRecovery before PKCE exchange, updates password, and signs out locally', async () => {
      (useLocalSearchParams as jest.Mock).mockReturnValue({ code: 'pkce-reset-code' });
      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: null },
        error: null,
      });

      let resolveExchange!: (value: { data: { session: Session }; error: null }) => void;
      const exchangePromise = new Promise<{ data: { session: Session }; error: null }>(
        (resolve) => {
          resolveExchange = resolve;
        },
      );

      (supabase.auth.exchangeCodeForSession as jest.Mock).mockImplementationOnce(
        () => exchangePromise,
      );
      (supabase.auth.updateUser as jest.Mock).mockResolvedValueOnce({
        data: { user: MOCK_SESSION.user },
        error: null,
      });

      await render(
        <TestProviders>
          <ResetPasswordScreen />
        </TestProviders>,
      );

      // AuthProvider must already be in PasswordRecovery while PKCE exchange is in flight.
      expect(screen.getByTestId('observed-auth-status').props.children).toBe(
        'PasswordRecovery',
      );
      expect(supabase.auth.exchangeCodeForSession).toHaveBeenCalledWith('pkce-reset-code');
      // While preparing: title and sentence only.
      expect(screen.getByTestId('reset-password-preparing')).toBeOnTheScreen();
      expect(screen.getByRole('header', { name: 'Verifying reset link' })).toBeOnTheScreen();
      expect(screen.queryAllByRole('button')).toHaveLength(0);

      await act(async () => {
        authCallback?.('SIGNED_IN', MOCK_SESSION);
        resolveExchange({ data: { session: MOCK_SESSION }, error: null });
      });

      await waitFor(() => {
        expect(screen.getByTestId('reset-password-screen')).toBeTruthy();
      });

      expect(screen.getByTestId('observed-auth-status').props.children).toBe(
        'PasswordRecovery',
      );
      expect(mockFetch).not.toHaveBeenCalled();

      await fireEvent.changeText(screen.getByTestId('reset-password-input'), 'NewSecret123!');
      await fireEvent.changeText(
        screen.getByTestId('reset-password-confirm-input'),
        'NewSecret123!',
      );
      await fireEvent.press(screen.getByTestId('reset-password-submit-button'));

      await waitFor(() => {
        expect(supabase.auth.updateUser).toHaveBeenCalledWith({ password: 'NewSecret123!' });
      });
      await waitFor(() => {
        expect(supabase.auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
      });
      expect(mockReplace).toHaveBeenCalledWith('/(auth)/login');
    });

    it('signs out locally and navigates to login when user cancels password recovery', async () => {
      (useLocalSearchParams as jest.Mock).mockReturnValue({ code: 'pkce-cancel-code' });
      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: null },
        error: null,
      });
      (supabase.auth.exchangeCodeForSession as jest.Mock).mockResolvedValueOnce({
        data: { session: MOCK_SESSION },
        error: null,
      });

      await render(
        <TestProviders>
          <ResetPasswordScreen />
        </TestProviders>,
      );

      await waitFor(() => {
        expect(screen.getByTestId('reset-password-screen')).toBeTruthy();
      });

      await fireEvent.press(screen.getByTestId('reset-password-cancel-button'));

      await waitFor(() => {
        expect(supabase.auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
      });
      expect(mockReplace).toHaveBeenCalledWith('/(auth)/login');
    });

    it('displays actionable same-device retry message when code_verifier is missing', async () => {
      (useLocalSearchParams as jest.Mock).mockReturnValue({ code: 'missing-verifier-code' });
      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: null },
        error: null,
      });
      (supabase.auth.exchangeCodeForSession as jest.Mock).mockResolvedValueOnce({
        data: { session: null },
        error: {
          code: 'pkce_code_verifier_not_found',
          message: 'code verifier not found in storage',
        },
      });

      await render(
        <TestProviders>
          <ResetPasswordScreen />
        </TestProviders>,
      );

      await waitFor(() => {
        expect(screen.getByTestId('reset-password-missing-verifier')).toBeTruthy();
      });
      expect(screen.getByTestId('reset-password-verifier-error')).toHaveTextContent(/same device/);

      await fireEvent.press(screen.getByTestId('reset-password-back-login-button'));
      await waitFor(() => {
        expect(mockReplace).toHaveBeenCalledWith('/(auth)/login');
      });
    });

    it('keeps the live region mounted while preparing, so the link error is announced', async () => {
      (useLocalSearchParams as jest.Mock).mockReturnValue({ code: 'pkce-expired-code' });
      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: null },
        error: null,
      });
      let resolveExchange!: (value: unknown) => void;
      (supabase.auth.exchangeCodeForSession as jest.Mock).mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveExchange = resolve;
          }),
      );

      await render(
        <TestProviders>
          <ResetPasswordScreen />
        </TestProviders>,
      );
      const region = screen.getByTestId('reset-password-error-banner-region');

      await act(async () => {
        resolveExchange({ data: { session: null }, error: { message: 'Link expired' } });
      });

      expect(screen.getByTestId('reset-password-error-banner')).toHaveTextContent('Link expired');
      expect(screen.getByTestId('reset-password-error-banner-region')).toBe(region);
    });

    it('shows the error of an invalid link and lets the user request a new one', async () => {
      (useLocalSearchParams as jest.Mock).mockReturnValue({
        error: 'access_denied',
        error_description: 'Email link is invalid or has expired',
      });

      await render(
        <TestProviders>
          <ResetPasswordScreen />
        </TestProviders>,
      );

      await waitFor(() => {
        expect(screen.getByTestId('reset-password-error-screen')).toBeOnTheScreen();
      });
      expect(screen.getByTestId('reset-password-error-banner')).toHaveTextContent(
        'Email link is invalid or has expired',
      );

      await fireEvent.press(screen.getByTestId('reset-password-request-new-button'));
      await waitFor(() => {
        expect(mockReplace).toHaveBeenCalledWith('/(auth)/forgot-password');
      });
    });
  });
});
