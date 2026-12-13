import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { ElumiaLogo } from '@/components/ElumiaLogo';
import { ErrorBanner } from '@/components/ErrorBanner';
import { ObservatoryCard } from '@/components/ObservatoryCard';
import { ScreenContainer } from '@/components/ScreenContainer';
import { TelemetryTag } from '@/components/TelemetryTag';
import { useAuth } from '@/features/auth/AuthProvider';
import { scrubWebAuthUrlParams } from '@/features/auth/deep-links';
import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES } from '@/features/theme/tokens';
import { supabase } from '@/lib/supabase';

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
  const { colors } = useTheme();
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

  if (effectivePhase === 'processing') {
    return (
      <ScreenContainer
        header={<ElumiaLogo size={32} testID="callback-logo" />}
        title="Verifying your email"
        subtitle="Completing sign-in and loading your account..."
        testID="callback-processing"
      >
        <ObservatoryCard code="AUTH.06 // CALLBACK" telemetry="EXCHANGING">
          <View style={styles.centered}>
            <ActivityIndicator size="large" color={colors.brandAmber} />
          </View>
        </ObservatoryCard>
      </ScreenContainer>
    );
  }

  if (effectivePhase === 'success') {
    return (
      <ScreenContainer
        header={<ElumiaLogo size={32} testID="callback-logo" />}
        title="Email verified"
        subtitle="Your email address has been verified. Taking you to your account..."
        testID="callback-success-screen"
      >
        <ObservatoryCard code="AUTH.06 // CALLBACK" telemetry="VERIFIED">
          <View
            style={[
              styles.infoBox,
              {
                backgroundColor: colors.brandAmberTint,
                borderColor: colors.hairline,
                borderLeftColor: colors.brandAmber,
              },
            ]}
            testID="callback-success-banner"
          >
            <TelemetryTag label="status" value="verified" tone="amber" />
            <Text style={[styles.infoText, { color: colors.inkPrimary }]}>
              Verification complete. Loading your account now.
            </Text>
          </View>
        </ObservatoryCard>
      </ScreenContainer>
    );
  }

  if (effectivePhase === 'cross_device_fallback') {
    return (
      <ScreenContainer
        header={<ElumiaLogo size={32} testID="callback-logo" />}
        title="Email confirmed"
        subtitle="Your email address has been verified. Because this link was opened on a different device or browser, please sign in manually."
        testID="callback-cross-device-fallback"
      >
        <ObservatoryCard code="AUTH.06 // CALLBACK" telemetry="CROSS-DEVICE">
          <View
            style={[
              styles.infoBox,
              {
                backgroundColor: colors.surface,
                borderColor: colors.hairline,
                borderLeftColor: colors.accentSecondary,
              },
            ]}
          >
            <TelemetryTag label="status" value="confirmed" tone="secondary" />
            <Text style={[styles.infoText, { color: colors.inkPrimary }]}>
              Continue to sign in with your email address and password.
            </Text>
          </View>
          <Button
            label="Continue to Sign in"
            variant="primary"
            family="wireframe"
            testID="callback-continue-signin-button"
            onPress={handleContinueToSignIn}
          />
        </ObservatoryCard>
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer
      header={<ElumiaLogo size={32} testID="callback-logo" />}
      title="Verification failed"
      subtitle="We could not complete your email verification link."
      testID="callback-error-screen"
    >
      <ObservatoryCard code="AUTH.06 // CALLBACK" telemetry="ERROR">
        <ErrorBanner message={effectiveErrorMessage} testID="callback-error-banner" />
        <Button
          label="Continue to Sign in"
          variant="primary"
          family="wireframe"
          testID="callback-continue-signin-button"
          onPress={handleContinueToSignIn}
        />
      </ObservatoryCard>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  centered: {
    alignItems: 'center',
    paddingVertical: 16,
  },
  infoBox: {
    borderWidth: 1,
    borderLeftWidth: 3,
    borderRadius: 2,
    padding: 12,
    gap: 8,
  },
  infoText: {
    fontFamily: FONT_FAMILIES.sansRegular,
    fontSize: 14,
    lineHeight: 20,
  },
});
