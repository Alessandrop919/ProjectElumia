import type { MeResponse } from '@elumia/api-client';
import type { AuthChangeEvent, Session } from '@supabase/supabase-js';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import AuthCallbackScreen from '@/app/(auth)/callback';
import ForgotPasswordScreen from '@/app/(auth)/forgot-password';
import LoginScreen from '@/app/(auth)/login';
import SignUpScreen from '@/app/(auth)/signup';
import VerifyEmailScreen from '@/app/(auth)/verify-email';
import { AuthProvider, useAuth } from '@/features/auth/AuthProvider';
import { clearCachedAppearance } from '@/features/theme/appearance-storage';
import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { supabase } from '@/lib/supabase';
import { ICON_PATHS } from '@/ui/primitives/Icon';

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
  const { status, authError } = useAuth();
  return (
    <View style={{ flex: 1 }}>
      <Text testID="observed-auth-status">{status}</Text>
      <Text testID="observed-auth-error">{authError ?? 'none'}</Text>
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

describe('Auth Screens Feedback Regressions and Design System Alignment', () => {
  let mockFetch: jest.Mock;
  let mockReplace: jest.Mock;
  let mockPush: jest.Mock;
  let authCallback: AuthStateCallback | null = null;
  const originalFetch = globalThis.fetch;

  beforeEach(async () => {
    await clearCachedAppearance();
    jest.clearAllMocks();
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

  describe('/callback screen', () => {
    it('transitions out of processing into error state when refreshMe fails with 401', async () => {
      (useLocalSearchParams as jest.Mock).mockReturnValue({ code: 'pkce-verify-code' });
      (supabase.auth.getSession as jest.Mock)
        .mockResolvedValueOnce({ data: { session: null }, error: null })
        .mockResolvedValue({ data: { session: MOCK_SESSION }, error: null });
      (supabase.auth.exchangeCodeForSession as jest.Mock).mockResolvedValueOnce({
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

      await render(
        <TestProviders>
          <AuthCallbackScreen />
        </TestProviders>,
      );

      await waitFor(() => {
        expect(screen.getByTestId('callback-error-screen')).toBeTruthy();
      });

      expect(screen.queryByTestId('callback-processing')).toBeNull();
      expect(
        within(screen.getByTestId('callback-error-banner')).getByText(
          'Your session could not be verified or has expired. Please sign in again.',
        ),
      ).toBeTruthy();
      expect(supabase.auth.signOut).toHaveBeenCalledWith({ scope: 'local' });

      await fireEvent.press(screen.getByTestId('callback-continue-signin-button'));
      expect(mockReplace).toHaveBeenCalledWith('/(auth)/login');
      expect(screen.getByTestId('observed-auth-error').props.children).toBe('none');
    });

    it('renders success confirmation when verification and refreshMe succeed', async () => {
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
        expect(screen.getByTestId('callback-success-screen')).toBeTruthy();
      });

      expect(screen.getByTestId('callback-success-banner')).toBeTruthy();
      expect(screen.getByTestId('observed-auth-status').props.children).toBe('NeedsProfile');
    });
  });

  describe('/login screen', () => {
    it('displays unverified-email error banner and verify CTA on email_not_confirmed', async () => {
      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: null },
        error: null,
      });
      (supabase.auth.signInWithPassword as jest.Mock).mockResolvedValueOnce({
        data: { user: null, session: null },
        error: {
          code: 'email_not_confirmed',
          message: 'Email not confirmed',
        },
      });

      await render(
        <TestProviders>
          <LoginScreen />
        </TestProviders>,
      );

      await waitFor(() => {
        expect(screen.getByTestId('observed-auth-status').props.children).toBe('Unauthenticated');
      });

      expect(screen.getByRole('header', { name: 'Sign in' })).toBeOnTheScreen();

      await fireEvent.changeText(screen.getByTestId('login-email-input'), 'ada@example.com');
      await fireEvent.changeText(screen.getByTestId('login-password-input'), 'Password123!');
      await fireEvent.press(screen.getByTestId('login-submit-button'));

      await waitFor(() => {
        expect(screen.getByTestId('login-error-banner')).toHaveTextContent(
          'Your email address has not been verified yet. Verify your email before signing in.',
          { exact: false },
        );
      });

      const verifyButton = screen.getByTestId('login-go-verify-button');
      expect(verifyButton).toHaveAccessibleName('Verify email or resend link');
      expect(verifyButton.queryAll((node) => node.props.d === ICON_PATHS.email)).toHaveLength(1);

      await fireEvent.press(verifyButton);
      expect(mockPush).toHaveBeenCalledWith({
        pathname: '/(auth)/verify-email',
        params: { email: 'ada@example.com' },
      });
    });

    it('displays explicit dismissible error banner when post-login GET /v1/me returns 401', async () => {
      (supabase.auth.getSession as jest.Mock)
        .mockResolvedValueOnce({ data: { session: null }, error: null })
        .mockResolvedValue({ data: { session: MOCK_SESSION }, error: null });
      (supabase.auth.signInWithPassword as jest.Mock).mockImplementationOnce(async () => {
        authCallback?.('SIGNED_IN', MOCK_SESSION);
        return {
          data: { user: MOCK_SESSION.user, session: MOCK_SESSION },
          error: null,
        };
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

      await render(
        <TestProviders>
          <LoginScreen />
        </TestProviders>,
      );

      await waitFor(() => {
        expect(screen.getByTestId('observed-auth-status').props.children).toBe('Unauthenticated');
      });

      await fireEvent.changeText(screen.getByTestId('login-email-input'), 'ada@example.com');
      await fireEvent.changeText(screen.getByTestId('login-password-input'), 'Password123!');
      await fireEvent.press(screen.getByTestId('login-submit-button'));

      await waitFor(() => {
        expect(screen.getByTestId('login-error-banner')).toHaveTextContent(
          'Your session could not be verified or has expired. Please sign in again.',
          { exact: false },
        );
      });

      expect(screen.getByTestId('observed-auth-status').props.children).toBe('Unauthenticated');
      expect(supabase.auth.signOut).toHaveBeenCalledWith({ scope: 'local' });

      // Dismissing the banner clears the AuthProvider error cleanly.
      await fireEvent.press(screen.getByTestId('login-error-banner-dismiss'));
      await waitFor(() => {
        expect(screen.queryByTestId('login-error-banner')).toBeNull();
      });
      expect(screen.getByTestId('observed-auth-error').props.children).toBe('none');
    });

    it('clears stale session authError when starting a new sign-in attempt', async () => {
      (supabase.auth.getSession as jest.Mock).mockResolvedValueOnce({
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

      let resolveSignIn!: (value: { data: { user: null; session: null }; error: null }) => void;
      (supabase.auth.signInWithPassword as jest.Mock).mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveSignIn = resolve;
          }),
      );

      await render(
        <TestProviders>
          <LoginScreen />
        </TestProviders>,
      );

      await waitFor(() => {
        expect(screen.getByTestId('login-error-banner')).toHaveTextContent(
          'Your session could not be verified or has expired. Please sign in again.',
          { exact: false },
        );
      });

      await fireEvent.changeText(screen.getByTestId('login-email-input'), 'ada@example.com');
      await fireEvent.changeText(screen.getByTestId('login-password-input'), 'Password123!');
      await fireEvent.press(screen.getByTestId('login-submit-button'));

      await waitFor(() => {
        expect(screen.queryByTestId('login-error-banner')).toBeNull();
      });

      await act(async () => {
        resolveSignIn({ data: { user: null, session: null }, error: null });
      });
    });
  });

  describe('symbols and shorter texts', () => {
    beforeEach(() => {
      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: null },
        error: null,
      });
    });

    it('draws a decorative lock on Sign in and keeps the field labels', async () => {
      await render(
        <TestProviders>
          <LoginScreen />
        </TestProviders>,
      );

      const submit = screen.getByTestId('login-submit-button');
      expect(submit).toHaveAccessibleName('Sign in');
      expect(submit.queryAll((node) => node.props.d === ICON_PATHS.password)).toHaveLength(1);
      expect(screen.queryByRole('img', { name: /Sign in|password/i })).toBeNull();
      expect(screen.getByText('Use your Elumia account.')).toBeOnTheScreen();
      expect(screen.getByLabelText('Email')).toBeOnTheScreen();
      expect(screen.getByLabelText('Password')).toBeOnTheScreen();
      expect(screen.queryByPlaceholderText('Enter your password')).toBeNull();
    });

    it('draws a decorative icon on Create account and keeps the password rule as text', async () => {
      await render(
        <TestProviders>
          <SignUpScreen />
        </TestProviders>,
      );

      const submit = screen.getByTestId('signup-submit-button');
      expect(submit).toHaveAccessibleName('Create account');
      expect(submit.queryAll((node) => node.props.d === ICON_PATHS.me)).toHaveLength(1);
      expect(screen.queryByRole('img', { name: /Create account/ })).toBeNull();
      expect(screen.getByText('Use your email address.')).toBeOnTheScreen();
      expect(screen.getByText('Minimum 8 characters.')).toBeOnTheScreen();
      expect(screen.getByLabelText('Confirm password')).toBeOnTheScreen();
      expect(screen.queryByPlaceholderText('At least 8 characters')).toBeNull();
      expect(screen.queryByPlaceholderText('Re-enter your password')).toBeNull();
      expect(screen.queryByText('Already have an account?')).toBeNull();
      expect(screen.getByRole('link', { name: 'Sign in' })).toBeOnTheScreen();
    });

    it.each([
      [7, false],
      [8, true],
    ])('applies the minimum password length (%i characters)', async (length, accepted) => {
      (supabase.auth.signUp as jest.Mock).mockResolvedValue({ data: {}, error: null });
      await render(
        <TestProviders>
          <SignUpScreen />
        </TestProviders>,
      );
      const password = 'a'.repeat(length);

      await fireEvent.changeText(screen.getByTestId('signup-email-input'), 'ada@example.com');
      await fireEvent.changeText(screen.getByTestId('signup-password-input'), password);
      await fireEvent.changeText(screen.getByTestId('signup-confirm-password-input'), password);
      await fireEvent.press(screen.getByTestId('signup-submit-button'));

      expect(supabase.auth.signUp).toHaveBeenCalledTimes(accepted ? 1 : 0);
      expect(screen.queryByText('Password must be at least 8 characters.') === null).toBe(accepted);
    });
  });

  describe('/signup, /forgot-password, and /verify-email screens', () => {
    it('resends to a typed address and goes back to Sign in', async () => {
      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: null },
        error: null,
      });
      (supabase.auth.resend as jest.Mock).mockResolvedValueOnce({ error: null });

      await render(
        <TestProviders>
          <VerifyEmailScreen />
        </TestProviders>,
      );

      await fireEvent.changeText(screen.getByTestId('verify-email-input'), 'grace@example.com');
      await fireEvent.press(screen.getByTestId('verify-email-resend-button'));
      await waitFor(() => {
        expect(screen.getByTestId('verify-email-resend-success')).toHaveTextContent(
          'Verification email sent to grace@example.com.',
        );
      });
      expect(supabase.auth.resend).toHaveBeenCalledWith(
        expect.objectContaining({ email: 'grace@example.com' }),
      );

      await fireEvent.press(screen.getByTestId('verify-email-signin-button'));
      expect(mockReplace).toHaveBeenCalledWith('/(auth)/login');
    });

    it('preserves signup, recovery, and email resend flows', async () => {
      (supabase.auth.getSession as jest.Mock).mockResolvedValue({
        data: { session: null },
        error: null,
      });
      (supabase.auth.signUp as jest.Mock).mockResolvedValueOnce({
        data: { user: MOCK_SESSION.user, session: null },
        error: null,
      });
      (supabase.auth.resetPasswordForEmail as jest.Mock).mockResolvedValueOnce({ error: null });
      (supabase.auth.resend as jest.Mock).mockResolvedValueOnce({ error: null });

      const signupRender = await render(
        <TestProviders>
          <SignUpScreen />
        </TestProviders>,
      );
      expect(screen.getByRole('header', { name: 'Create account' })).toBeOnTheScreen();

      await fireEvent.changeText(screen.getByTestId('signup-email-input'), 'ada@example.com');
      await fireEvent.changeText(screen.getByTestId('signup-password-input'), 'Password123!');
      await fireEvent.changeText(
        screen.getByTestId('signup-confirm-password-input'),
        'Password123!',
      );
      await fireEvent.press(screen.getByTestId('signup-submit-button'));

      await waitFor(() => {
        expect(mockReplace).toHaveBeenCalledWith({
          pathname: '/(auth)/verify-email',
          params: { email: 'ada@example.com' },
        });
      });
      await signupRender.unmount();

      const forgotRender = await render(
        <TestProviders>
          <ForgotPasswordScreen />
        </TestProviders>,
      );
      expect(screen.getByRole('header', { name: 'Reset password' })).toBeOnTheScreen();
      expect(screen.getByRole('link', { name: 'Back to Sign in' })).toBeOnTheScreen();
      await fireEvent.changeText(
        screen.getByTestId('forgot-password-email-input'),
        'ada@example.com',
      );
      await fireEvent.press(screen.getByTestId('forgot-password-submit-button'));
      await waitFor(() => {
        expect(screen.getByTestId('forgot-password-success')).toBeTruthy();
      });
      await forgotRender.unmount();

      (useLocalSearchParams as jest.Mock).mockReturnValue({ email: 'ada@example.com' });
      await render(
        <TestProviders>
          <VerifyEmailScreen />
        </TestProviders>,
      );
      expect(screen.getByRole('header', { name: 'Verify your email' })).toBeOnTheScreen();
      expect(screen.getByTestId('verify-email-address').props.children).toBe('ada@example.com');
      await fireEvent.press(screen.getByTestId('verify-email-resend-button'));
      await waitFor(() => {
        expect(screen.getByTestId('verify-email-resend-success')).toBeTruthy();
      });
    });
  });
});
