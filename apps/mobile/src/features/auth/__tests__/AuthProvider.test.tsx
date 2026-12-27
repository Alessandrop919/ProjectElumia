import type { MeResponse } from '@elumia/api-client';
import type { AuthChangeEvent, Session } from '@supabase/supabase-js';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Pressable, Text, View } from 'react-native';

import { startLiveWorkout } from '@/features/workouts/live-workout';
import { liveWorkoutStore } from '@/features/workouts/live-workout-store';
import { apiClient, getMe } from '@/lib/api';
import { supabase } from '@/lib/supabase';

import { AuthProvider, useAuth } from '../AuthProvider';

type AuthStateCallback = (event: AuthChangeEvent, session: Session | null) => void;

const MOCK_SESSION = {
  access_token: 'mock-access-token',
  refresh_token: 'mock-refresh-token',
  expires_in: 3600,
  token_type: 'bearer',
  user: {
    id: '11111111-1111-1111-1111-111111111111',
    email: 'user@example.com',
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
    locale: 'en',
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

function AuthTestHarness() {
  const {
    status,
    session,
    me,
    bootstrapError,
    authError,
    clearAuthError,
    enterPasswordRecovery,
    retryBootstrap,
    setMeProfile,
    signOutLocal,
  } = useAuth();

  return (
    <View>
      <Text testID="auth-status">{status}</Text>
      <Text testID="has-session">{session ? 'yes' : 'no'}</Text>
      <Text testID="display-name">{me?.profile?.display_name ?? 'none'}</Text>
      <Text testID="bootstrap-error">{bootstrapError ?? 'none'}</Text>
      <Text testID="auth-error">{authError ?? 'none'}</Text>
      <Pressable testID="btn-clear-auth-error" onPress={clearAuthError}>
        <Text>Clear Auth Error</Text>
      </Pressable>
      <Pressable testID="btn-retry" onPress={() => void retryBootstrap()}>
        <Text>Retry</Text>
      </Pressable>
      <Pressable testID="btn-enter-recovery" onPress={enterPasswordRecovery}>
        <Text>Enter Recovery</Text>
      </Pressable>
      <Pressable testID="btn-complete-profile" onPress={() => setMeProfile(COMPLETED_ME)}>
        <Text>Complete Profile</Text>
      </Pressable>
      <Pressable testID="btn-sign-out" onPress={() => void signOutLocal()}>
        <Text>Sign Out</Text>
      </Pressable>
    </View>
  );
}

describe('AuthProvider', () => {
  let authCallback: AuthStateCallback | null = null;
  let mockFetch: jest.Mock;
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
    authCallback = null;

    mockFetch = jest.fn();
    globalThis.fetch = mockFetch as unknown as typeof fetch;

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

  it('transitions from Bootstrapping to Unauthenticated when no session exists', async () => {
    (supabase.auth.getSession as jest.Mock).mockResolvedValue({
      data: { session: null },
      error: null,
    });

    await render(
      <AuthProvider>
        <AuthTestHarness />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('auth-status').props.children).toBe('Unauthenticated');
    });
    expect(screen.getByTestId('has-session').props.children).toBe('no');
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('attaches Bearer token and transitions to NeedsProfile, then Completed via setMeProfile', async () => {
    (supabase.auth.getSession as jest.Mock).mockResolvedValue({
      data: { session: MOCK_SESSION },
      error: null,
    });
    mockFetch.mockResolvedValueOnce(makeJsonResponse(200, NEEDS_PROFILE_ME));

    await render(
      <AuthProvider>
        <AuthTestHarness />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('auth-status').props.children).toBe('NeedsProfile');
    });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const requestArg = mockFetch.mock.calls[0][0] as Request;
    expect(requestArg.headers.get('Authorization')).toBe('Bearer mock-access-token');

    await fireEvent.press(screen.getByTestId('btn-complete-profile'));

    await waitFor(() => {
      expect(screen.getByTestId('auth-status').props.children).toBe('Completed');
    });
    expect(screen.getByTestId('display-name').props.children).toBe('Ada Lovelace');
  });

  it('transitions directly to Completed when GET /v1/me returns an existing profile', async () => {
    (supabase.auth.getSession as jest.Mock).mockResolvedValue({
      data: { session: MOCK_SESSION },
      error: null,
    });
    mockFetch.mockResolvedValueOnce(makeJsonResponse(200, COMPLETED_ME));

    await render(
      <AuthProvider>
        <AuthTestHarness />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('auth-status').props.children).toBe('Completed');
    });
    expect(screen.getByTestId('display-name').props.children).toBe('Ada Lovelace');
  });

  it('stays Completed, without reloading the profile, on a repeated SIGNED_IN for the same user', async () => {
    (supabase.auth.getSession as jest.Mock).mockResolvedValue({
      data: { session: MOCK_SESSION },
      error: null,
    });
    mockFetch.mockImplementation(async () => makeJsonResponse(200, COMPLETED_ME));

    await render(
      <AuthProvider>
        <AuthTestHarness />
      </AuthProvider>,
    );
    await waitFor(() => {
      expect(screen.getByTestId('auth-status').props.children).toBe('Completed');
    });
    // A profile save must not re-enable the reload
    await fireEvent.press(screen.getByTestId('btn-complete-profile'));

    await act(async () => {
      authCallback?.('SIGNED_IN', { ...MOCK_SESSION, access_token: 'refocus-token' });
    });

    expect(screen.getByTestId('auth-status').props.children).toBe('Completed');
    expect(mockFetch).toHaveBeenCalledTimes(1);

    // A different account still goes through the full bootstrap
    await act(async () => {
      authCallback?.('SIGNED_IN', {
        ...MOCK_SESSION,
        user: { ...MOCK_SESSION.user, id: '22222222-2222-2222-2222-222222222222' },
      });
    });
    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledTimes(2);
      expect(screen.getByTestId('auth-status').props.children).toBe('Completed');
    });
  });

  it('keeps the onboarding screen on a repeated SIGNED_IN for the same user', async () => {
    (supabase.auth.getSession as jest.Mock).mockResolvedValue({
      data: { session: MOCK_SESSION },
      error: null,
    });
    mockFetch.mockImplementation(async () => makeJsonResponse(200, NEEDS_PROFILE_ME));

    await render(
      <AuthProvider>
        <AuthTestHarness />
      </AuthProvider>,
    );
    await waitFor(() => {
      expect(screen.getByTestId('auth-status').props.children).toBe('NeedsProfile');
    });

    await act(async () => {
      authCallback?.('SIGNED_IN', MOCK_SESSION);
    });

    expect(screen.getByTestId('auth-status').props.children).toBe('NeedsProfile');
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('bootstraps again when sign-out and same-user SIGNED_IN arrive before a re-render', async () => {
    (supabase.auth.getSession as jest.Mock).mockResolvedValue({
      data: { session: MOCK_SESSION },
      error: null,
    });
    mockFetch.mockImplementation(async () => makeJsonResponse(200, COMPLETED_ME));

    await render(
      <AuthProvider>
        <AuthTestHarness />
      </AuthProvider>,
    );
    await waitFor(() => {
      expect(screen.getByTestId('auth-status').props.children).toBe('Completed');
    });

    await act(async () => {
      authCallback?.('SIGNED_OUT', null);
      authCallback?.('SIGNED_IN', MOCK_SESSION);
    });

    await waitFor(() => {
      expect(screen.getByTestId('auth-status').props.children).toBe('Completed');
    });
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it('uses the SIGNED_IN session when another tab signed in before storage is in sync', async () => {
    // Email confirmation opened in a second tab: this tab gets the broadcast while its
    // own storage still reads empty.
    (supabase.auth.getSession as jest.Mock).mockResolvedValue({
      data: { session: null },
      error: null,
    });
    mockFetch.mockImplementation(async (request: Request) =>
      request.headers.get('Authorization') === 'Bearer mock-access-token'
        ? makeJsonResponse(200, NEEDS_PROFILE_ME)
        : makeJsonResponse(401, {
            error: { code: 'unauthorized', message: 'Missing token', details: null },
          }),
    );

    await render(
      <AuthProvider>
        <AuthTestHarness />
      </AuthProvider>,
    );
    await waitFor(() => {
      expect(screen.getByTestId('auth-status').props.children).toBe('Unauthenticated');
    });

    await act(async () => {
      authCallback?.('SIGNED_IN', MOCK_SESSION);
    });

    await waitFor(() => {
      expect(screen.getByTestId('auth-status').props.children).toBe('NeedsProfile');
    });
    // Signing out here would also destroy the valid session of the other tab.
    expect(supabase.auth.signOut).not.toHaveBeenCalled();
  });

  it('preserves session on bootstrap 503 failure and recovers on retryBootstrap', async () => {
    (supabase.auth.getSession as jest.Mock).mockResolvedValue({
      data: { session: MOCK_SESSION },
      error: null,
    });
    mockFetch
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
      <AuthProvider>
        <AuthTestHarness />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('auth-status').props.children).toBe('NetworkError');
    });
    expect(screen.getByTestId('has-session').props.children).toBe('yes');
    expect(screen.getByTestId('bootstrap-error').props.children).toBe(
      'Auth service temporarily unavailable',
    );
    expect(supabase.auth.signOut).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId('btn-retry'));

    await waitFor(() => {
      expect(screen.getByTestId('auth-status').props.children).toBe('Completed');
    });
    expect(screen.getByTestId('bootstrap-error').props.children).toBe('none');
  });

  it('preserves session on bootstrap network rejection and transitions to NetworkError', async () => {
    (supabase.auth.getSession as jest.Mock).mockResolvedValue({
      data: { session: MOCK_SESSION },
      error: null,
    });
    mockFetch.mockRejectedValueOnce(new Error('Network request failed'));

    await render(
      <AuthProvider>
        <AuthTestHarness />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('auth-status').props.children).toBe('NetworkError');
    });
    expect(screen.getByTestId('has-session').props.children).toBe('yes');
    expect(supabase.auth.signOut).not.toHaveBeenCalled();
  });

  it('signs out locally, sets authError, and transitions to Unauthenticated on 401 response', async () => {
    (supabase.auth.getSession as jest.Mock).mockResolvedValue({
      data: { session: MOCK_SESSION },
      error: null,
    });
    mockFetch.mockResolvedValueOnce(
      makeJsonResponse(401, {
        error: {
          code: 'unauthorized',
          message: 'Invalid token',
          details: null,
        },
      }),
    );
    liveWorkoutStore.start(MOCK_SESSION.user.id, startLiveWorkout({ unitSystem: 'metric' }, 0));

    await render(
      <AuthProvider>
        <AuthTestHarness />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('auth-status').props.children).toBe('Unauthenticated');
    });
    // An expired session keeps the workout in progress.
    expect(liveWorkoutStore.load(MOCK_SESSION.user.id)).not.toBeNull();
    expect(screen.getByTestId('has-session').props.children).toBe('no');
    expect(supabase.auth.signOut).toHaveBeenCalledTimes(1);
    expect(supabase.auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(screen.getByTestId('auth-error').props.children).toBe(
      'Your session could not be verified or has expired. Please sign in again.',
    );

    // A delayed SIGNED_OUT event from local sign-out must not erase the 401 authError.
    await act(async () => {
      authCallback?.('SIGNED_OUT', null);
    });
    expect(screen.getByTestId('auth-error').props.children).toBe(
      'Your session could not be verified or has expired. Please sign in again.',
    );

    // Explicit dismissal clears authError.
    await fireEvent.press(screen.getByTestId('btn-clear-auth-error'));
    await waitFor(() => {
      expect(screen.getByTestId('auth-error').props.children).toBe('none');
    });
  });

  it('keeps the workout in progress when a later request gets 401', async () => {
    (supabase.auth.getSession as jest.Mock).mockResolvedValue({
      data: { session: MOCK_SESSION },
      error: null,
    });
    mockFetch.mockResolvedValueOnce(makeJsonResponse(200, COMPLETED_ME));

    await render(
      <AuthProvider>
        <AuthTestHarness />
      </AuthProvider>,
    );
    await waitFor(() => {
      expect(screen.getByTestId('auth-status').props.children).toBe('Completed');
    });
    liveWorkoutStore.start(MOCK_SESSION.user.id, startLiveWorkout({ unitSystem: 'metric' }, 0));

    // The API client interceptor reports it through onApiUnauthorized.
    mockFetch.mockResolvedValueOnce(makeJsonResponse(401, {}));
    await act(async () => {
      await getMe({ client: apiClient });
    });

    expect(screen.getByTestId('auth-status').props.children).toBe('Unauthenticated');
    expect(liveWorkoutStore.load(MOCK_SESSION.user.id)).not.toBeNull();
  });

  it('clears authError on subsequent successful auth transition', async () => {
    (supabase.auth.getSession as jest.Mock).mockResolvedValue({
      data: { session: MOCK_SESSION },
      error: null,
    });
    mockFetch
      .mockResolvedValueOnce(
        makeJsonResponse(401, {
          error: {
            code: 'unauthorized',
            message: 'Invalid token',
            details: null,
          },
        }),
      )
      .mockResolvedValueOnce(makeJsonResponse(200, COMPLETED_ME));

    await render(
      <AuthProvider>
        <AuthTestHarness />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('auth-status').props.children).toBe('Unauthenticated');
    });
    expect(screen.getByTestId('auth-error').props.children).toBe(
      'Your session could not be verified or has expired. Please sign in again.',
    );

    await act(async () => {
      authCallback?.('SIGNED_IN', MOCK_SESSION);
    });

    await waitFor(() => {
      expect(screen.getByTestId('auth-status').props.children).toBe('Completed');
    });
    expect(screen.getByTestId('auth-error').props.children).toBe('none');
  });

  it('holds PasswordRecovery across native PKCE SIGNED_IN and exits via local sign-out', async () => {
    (supabase.auth.getSession as jest.Mock).mockResolvedValue({
      data: { session: null },
      error: null,
    });

    await render(
      <AuthProvider>
        <AuthTestHarness />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('auth-status').props.children).toBe('Unauthenticated');
    });

    // Simulate `/reset-password` explicitly entering PasswordRecovery before exchangeCodeForSession.
    await fireEvent.press(screen.getByTestId('btn-enter-recovery'));

    await waitFor(() => {
      expect(screen.getByTestId('auth-status').props.children).toBe('PasswordRecovery');
    });

    // Simulate Supabase emitting SIGNED_IN during native PKCE code exchange.
    await act(async () => {
      authCallback?.('SIGNED_IN', MOCK_SESSION);
    });

    expect(screen.getByTestId('auth-status').props.children).toBe('PasswordRecovery');
    expect(screen.getByTestId('has-session').props.children).toBe('yes');
    expect(mockFetch).not.toHaveBeenCalled();

    // Completing or cancelling recovery signs out with scope: 'local'.
    await fireEvent.press(screen.getByTestId('btn-sign-out'));

    await waitFor(() => {
      expect(screen.getByTestId('auth-status').props.children).toBe('Unauthenticated');
    });
    expect(supabase.auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
  });

  it('transitions to PasswordRecovery on Supabase PASSWORD_RECOVERY event', async () => {
    (supabase.auth.getSession as jest.Mock).mockResolvedValue({
      data: { session: null },
      error: null,
    });

    await render(
      <AuthProvider>
        <AuthTestHarness />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('auth-status').props.children).toBe('Unauthenticated');
    });

    await act(async () => {
      authCallback?.('PASSWORD_RECOVERY', MOCK_SESSION);
    });

    expect(screen.getByTestId('auth-status').props.children).toBe('PasswordRecovery');
    expect(screen.getByTestId('has-session').props.children).toBe('yes');
  });

  it('executes single-device local sign-out from Completed state', async () => {
    (supabase.auth.getSession as jest.Mock).mockResolvedValue({
      data: { session: MOCK_SESSION },
      error: null,
    });
    mockFetch.mockResolvedValueOnce(makeJsonResponse(200, COMPLETED_ME));

    await render(
      <AuthProvider>
        <AuthTestHarness />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('auth-status').props.children).toBe('Completed');
    });
    liveWorkoutStore.start(MOCK_SESSION.user.id, startLiveWorkout({ unitSystem: 'metric' }, 0));

    await fireEvent.press(screen.getByTestId('btn-sign-out'));

    await waitFor(() => {
      expect(screen.getByTestId('auth-status').props.children).toBe('Unauthenticated');
    });
    expect(liveWorkoutStore.load(MOCK_SESSION.user.id)).toBeNull();
    expect(screen.getByTestId('has-session').props.children).toBe('no');
    expect(supabase.auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
  });
});
