import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, Text } from 'react-native';

import { useAuth } from '@/features/auth/AuthProvider';
import { AuthNote, AuthScreen } from '@/features/auth/AuthScreen';
import { scrubWebAuthUrlParams } from '@/features/auth/deep-links';
import { useTheme } from '@/features/theme/ThemeProvider';
import { supabase } from '@/lib/supabase';
import { Button } from '@/ui/primitives/Button';
import { FormError } from '@/ui/primitives/FormError';
import { SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

type CallbackPhase = 'processing' | 'success' | 'cross_device_fallback' | 'error';

function readParam(value: string | string[] | undefined): string | null {
  const raw = Array.isArray(value) ? value[0] : value;
  if (typeof raw !== 'string') {
    return null;
  }
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function isMissingVerifierError(code: string | undefined, message: string): boolean {
  if (code === 'pkce_code_verifier_not_found' || code === 'flow_state_not_found') {
    return true;
  }
  return /code verifier|pkce|flow state|invalid grant/i.test(message);
}

export default function AuthCallbackScreen() {
  const router = useRouter();
  const { status, authError, clearAuthError, refreshMe } = useAuth();
  const { palette } = useTheme().firstLight;
  const params = useLocalSearchParams<{
    code?: string | string[];
    error?: string | string[];
    error_code?: string | string[];
    error_description?: string | string[];
  }>();

  const code = readParam(params.code);
  const urlError = readParam(params.error);
  const urlErrorCode = readParam(params.error_code);
  const urlErrorDescription = readParam(params.error_description);

  const [phase, setPhase] = useState<CallbackPhase>('processing');
  const [awaitingAuthResolution, setAwaitingAuthResolution] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const processedKeyRef = useRef<string | null>(null);

  const handleContinueToSignIn = () => {
    clearAuthError();
    router.replace('/(auth)/login');
  };

  useEffect(() => {
    const effectKey = `${code ?? ''}|${urlError ?? ''}|${urlErrorCode ?? ''}|${urlErrorDescription ?? ''}`;
    if (processedKeyRef.current === effectKey) {
      return;
    }
    processedKeyRef.current = effectKey;

    let cancelled = false;

    const handleCallback = async () => {
      if (urlError || urlErrorDescription) {
        scrubWebAuthUrlParams();
        const combined = urlErrorDescription ?? urlError ?? 'Verification failed.';
        if (!cancelled) {
          if (isMissingVerifierError(urlErrorCode ?? undefined, combined)) {
            setPhase('cross_device_fallback');
          } else {
            setErrorMessage(combined);
            setPhase('error');
          }
        }
        return;
      }

      const finishWithSession = async () => {
        const loadedMe = await refreshMe();
        if (cancelled) {
          return;
        }
        if (loadedMe) {
          setPhase('success');
        } else {
          setAwaitingAuthResolution(true);
        }
      };

      try {
        if (Platform.OS === 'web') {
          const { data: webSessionData } = await supabase.auth.getSession();
          if (webSessionData.session) {
            scrubWebAuthUrlParams();
            await finishWithSession();
            return;
          }
        }

        if (code) {
          const { error } = await supabase.auth.exchangeCodeForSession(code);
          scrubWebAuthUrlParams();

          if (cancelled) {
            return;
          }

          if (error) {
            if (isMissingVerifierError(error.code, error.message)) {
              setPhase('cross_device_fallback');
            } else {
              setErrorMessage(error.message || 'Unable to complete verification.');
              setPhase('error');
            }
            return;
          }

          await finishWithSession();
          return;
        }

        const { data: sessionData } = await supabase.auth.getSession();
        scrubWebAuthUrlParams();

        if (cancelled) {
          return;
        }

        if (sessionData.session) {
          await finishWithSession();
          return;
        }

        setPhase('cross_device_fallback');
      } catch (err) {
        scrubWebAuthUrlParams();
        if (cancelled) {
          return;
        }
        const message =
          err instanceof Error && err.message.trim()
            ? err.message
            : 'Unable to complete verification.';
        if (isMissingVerifierError(undefined, message)) {
          setPhase('cross_device_fallback');
        } else {
          setErrorMessage(message);
          setPhase('error');
        }
      }
    };

    void handleCallback();

    return () => {
      cancelled = true;
    };
  }, [code, refreshMe, urlError, urlErrorCode, urlErrorDescription]);

  const effectivePhase: CallbackPhase =
    phase === 'processing' && awaitingAuthResolution
      ? status === 'Completed' || status === 'NeedsProfile'
        ? 'success'
        : status === 'Unauthenticated'
          ? 'error'
          : 'processing'
      : phase;

  const effectiveErrorMessage =
    errorMessage ??
    (awaitingAuthResolution
      ? (authError ??
        'We could not verify your session after email confirmation. Please sign in to continue.')
      : 'This verification link is invalid or has expired.');

  const noteText = [TYPE_ROLES.body, { color: palette.ink }];
  const continueButton = (
    <Button
      label="Continue to Sign in"
      style={styles.main}
      testID="callback-continue-signin-button"
      onPress={handleContinueToSignIn}
    />
  );

  if (effectivePhase === 'success') {
    return (
      <AuthScreen
        title="Email verified"
        sentence="Your email address has been verified. Taking you to your account..."
        testID="callback-success-screen"
      >
        <AuthNote testID="callback-success-banner">
          <Text style={noteText}>Verification complete. Loading your account now.</Text>
        </AuthNote>
      </AuthScreen>
    );
  }

  if (effectivePhase === 'cross_device_fallback') {
    return (
      <AuthScreen
        title="Email confirmed"
        sentence="Your email address has been verified. Because this link was opened on a different device or browser, please sign in manually."
        testID="callback-cross-device-fallback"
      >
        <AuthNote>
          <Text style={noteText}>Continue to sign in with your email address and password.</Text>
        </AuthNote>
        {continueButton}
      </AuthScreen>
    );
  }

  // Both views pass a fragment that starts with a `FormError`, so React keeps its live region and
  // the error is announced when it appears.
  const failed = effectivePhase === 'error';
  return (
    <AuthScreen
      title={failed ? 'Verification failed' : 'Verifying your email'}
      sentence={
        failed
          ? 'We could not complete your email verification link.'
          : 'Completing sign-in and loading your account...'
      }
      testID={failed ? 'callback-error-screen' : 'callback-processing'}
    >
      <>
        <FormError
          message={failed ? effectiveErrorMessage : null}
          testID="callback-error-banner"
        />
        {failed ? continueButton : null}
      </>
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  main: {
    marginTop: SPACING.sm,
  },
});
