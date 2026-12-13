import type { MeResponse } from '@elumia/api-client';
import type { AuthChangeEvent, Session } from '@supabase/supabase-js';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { Appearance, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import ProfileScreen from '@/app/(app)/profile';
import AuthCallbackScreen from '@/app/(auth)/callback';
import ResetPasswordScreen from '@/app/(auth)/reset-password';
import ProfileSetupScreen from '@/app/(onboarding)/profile-setup';
import { AuthProvider, useAuth } from '@/features/auth/AuthProvider';
import { clearCachedAppearance } from '@/features/theme/appearance-storage';
import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { supabase } from '@/lib/supabase';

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
    accent_color: 'indigo',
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
    avatar_url: 'https://api.dicebear.com/9.x/lorelei/png?seed=grace1234567890a&size=128',
    theme_mode: 'dark',
    accent_color: 'emerald',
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
  return (
    <View style={{ flex: 1 }}>
      <Text testID="observed-auth-status">{status}</Text>
      <Text testID="observed-display-name">{me?.profile?.display_name ?? 'none'}</Text>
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
      await fireEvent.changeText(screen.getByTestId('profile-setup-locale-input'), 'en-US');
      await fireEvent.changeText(screen.getByTestId('profile-setup-timezone-input'), '');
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
        locale: 'en-US',
        unit_system: 'metric',
      });
      // Empty optional timezone must be omitted rather than sent as null.
      expect('timezone' in sentBody).toBe(false);
    });

    it('preserves form input with in-place ErrorBanner on 503 failure and succeeds on retry', async () => {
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
        expect(screen.getByTestId('profile-setup-error-banner-message').props.children).toBe(
          'Auth service temporarily unavailable',
        );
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
    it('renders saved profile, persists valid updates into AuthProvider, and signs out locally', async () => {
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
      expect(screen.getByTestId('profile-locale-input').props.value).toBe('en-US');
      expect(screen.getByTestId('profile-timezone-input').props.value).toBe('UTC');

      await fireEvent.changeText(
        screen.getByTestId('profile-display-name-input'),
        'Grace Hopper',
      );
      await fireEvent.changeText(screen.getByTestId('profile-locale-input'), 'en-GB');
      await fireEvent.changeText(screen.getByTestId('profile-timezone-input'), 'Europe/London');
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

      await fireEvent.changeText(
        screen.getByTestId('profile-timezone-input'),
        'Mars/Olympus_Mons',
      );
      await fireEvent.press(screen.getByTestId('profile-save-button'));

      await waitFor(() => {
        expect(screen.getByTestId('profile-timezone-input-error').props.children).toBe(
          'Invalid IANA timezone',
        );
      });
      expect(screen.getByTestId('profile-error-banner-message').props.children).toBe(
        'Validation failed',
      );
      expect(screen.getByTestId('profile-timezone-input').props.value).toBe(
        'Mars/Olympus_Mons',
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

      expect(screen.getByTestId('profile-avatar-style-bottts-neutral').props.accessibilityState).toMatchObject({
        selected: true,
      });
      expect(screen.getByTestId('profile-avatar-preview-image').props.source).toEqual({
        uri: 'https://api.dicebear.com/9.x/bottts-neutral/png?seed=ada1234567890abc&size=128',
      });

      await fireEvent.press(screen.getByTestId('profile-avatar-style-lorelei'));

      expect(screen.getByTestId('profile-avatar-style-lorelei').props.accessibilityState).toMatchObject({
        selected: true,
      });
      const loreleiBeforeRegen =
        'https://api.dicebear.com/9.x/lorelei/png?seed=ada1234567890abc&size=128';
      expect(screen.getByTestId('profile-avatar-preview-image').props.source).toEqual({
        uri: loreleiBeforeRegen,
      });

      await fireEvent.press(screen.getByTestId('profile-avatar-regenerate'));

      const regeneratedUri = (
        screen.getByTestId('profile-avatar-preview-image').props.source as { uri: string }
      ).uri;
      expect(regeneratedUri).toMatch(
        /^https:\/\/api\.dicebear\.com\/9\.x\/lorelei\/png\?seed=[0-9a-f]{16}&size=128$/,
      );
      expect(regeneratedUri).not.toBe(loreleiBeforeRegen);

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

    it('updates active theme_mode and accent_color UI live on selection and persists via PUT /v1/me/profile', async () => {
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

      expect(screen.getByTestId('profile-save-button').props.style).toEqual(
        expect.arrayContaining([expect.objectContaining({ backgroundColor: '#4338CA' })]),
      );

      await fireEvent.press(screen.getByTestId('profile-theme-mode-dark'));
      await fireEvent.press(screen.getByTestId('profile-accent-emerald'));

      expect(screen.getByTestId('profile-theme-mode-dark').props.accessibilityState).toMatchObject({
        selected: true,
      });
      expect(screen.getByTestId('profile-accent-emerald').props.accessibilityState).toMatchObject({
        selected: true,
      });
      expect(screen.getByTestId('profile-screen').props.style).toEqual(
        expect.arrayContaining([expect.objectContaining({ backgroundColor: '#0B1120' })]),
      );
      expect(screen.getByTestId('profile-save-button').props.style).toEqual(
        expect.arrayContaining([expect.objectContaining({ backgroundColor: '#34D399' })]),
      );

      await fireEvent.press(screen.getByTestId('profile-save-button'));

      await waitFor(() => {
        expect(screen.getByTestId('profile-save-success')).toBeTruthy();
      });

      const putRequest = mockFetch.mock.calls[1][0] as Request;
      const sentBody = JSON.parse(await putRequest.text()) as Record<string, unknown>;
      expect(sentBody).toEqual({
        display_name: 'Ada Lovelace',
        theme_mode: 'dark',
        accent_color: 'emerald',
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

      await fireEvent.press(screen.getByTestId('profile-avatar-style-pixel-art'));
      await fireEvent.press(screen.getByTestId('profile-theme-mode-dark'));
      await fireEvent.press(screen.getByTestId('profile-save-button'));

      await waitFor(() => {
        expect(screen.getByTestId('profile-error-banner-message').props.children).toBe(
          'Auth service temporarily unavailable',
        );
      });
      expect(screen.getByTestId('profile-avatar-style-pixel-art').props.accessibilityState).toMatchObject({
        selected: true,
      });
      expect(screen.getByTestId('profile-theme-mode-dark').props.accessibilityState).toMatchObject({
        selected: true,
      });

      await fireEvent.press(screen.getByTestId('profile-error-banner-retry'));

      await waitFor(() => {
        expect(screen.getByTestId('profile-error-banner-message').props.children).toBe(
          'Validation failed',
        );
      });
      expect(screen.getByText('Disallowed avatar URL')).toBeTruthy();

      await fireEvent.press(screen.getByTestId('profile-error-banner-retry'));

      await waitFor(() => {
        expect(screen.getByTestId('profile-save-success')).toBeTruthy();
      });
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
      expect(screen.getByTestId('reset-password-verifier-error-message').props.children).toContain(
        'same device',
      );
    });
  });
});
