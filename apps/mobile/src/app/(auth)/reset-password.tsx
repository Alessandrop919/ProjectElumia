import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { ElumiaLogo } from '@/components/ElumiaLogo';
import { ErrorBanner } from '@/components/ErrorBanner';
import { FormField } from '@/components/FormField';
import { ObservatoryCard } from '@/components/ObservatoryCard';
import { ScreenContainer } from '@/components/ScreenContainer';
import { useAuth } from '@/features/auth/AuthProvider';
import { scrubWebAuthUrlParams } from '@/features/auth/deep-links';
import { useTheme } from '@/features/theme/ThemeProvider';
import { supabase } from '@/lib/supabase';

const MIN_PASSWORD_LENGTH = 8;

type RecoveryPhase = 'preparing' | 'ready' | 'missing_verifier' | 'error';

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

export default function ResetPasswordScreen() {
  const router = useRouter();
  const { enterPasswordRecovery, signOutLocal } = useAuth();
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

  const [phase, setPhase] = useState<RecoveryPhase>('preparing');
  const [phaseError, setPhaseError] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const processedKeyRef = useRef<string | null>(null);

  useEffect(() => {
    // Enter PasswordRecovery BEFORE exchanging any PKCE code so route guards
    // keep the user on reset-password across native SIGNED_IN events (CUJ 5).
    enterPasswordRecovery();

    const effectKey = `${code ?? ''}|${urlError ?? ''}|${urlErrorCode ?? ''}|${urlErrorDescription ?? ''}`;
    if (processedKeyRef.current === effectKey) {
      return;
    }
    processedKeyRef.current = effectKey;

    let cancelled = false;

    const prepareRecoverySession = async () => {
      if (urlError || urlErrorDescription) {
        scrubWebAuthUrlParams();
        const combined = urlErrorDescription ?? urlError ?? 'Invalid or expired reset link.';
        if (!cancelled) {
          if (isMissingVerifierError(urlErrorCode ?? undefined, combined)) {
            setPhase('missing_verifier');
          } else {
            setPhaseError(combined);
            setPhase('error');
          }
        }
        return;
      }

      try {
        if (Platform.OS === 'web') {
          const { data: existingData } = await supabase.auth.getSession();
          if (existingData.session) {
            scrubWebAuthUrlParams();
            if (!cancelled) {
              setPhase('ready');
            }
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
              setPhase('missing_verifier');
            } else {
              setPhaseError(error.message || 'Unable to verify this password reset link.');
              setPhase('error');
            }
            return;
          }

          setPhase('ready');
          return;
        }

        const { data: sessionData } = await supabase.auth.getSession();
        scrubWebAuthUrlParams();

        if (cancelled) {
          return;
        }

        if (sessionData.session) {
          setPhase('ready');
        } else {
          setPhase('missing_verifier');
        }
      } catch (err) {
        scrubWebAuthUrlParams();
        if (cancelled) {
          return;
        }
        const message =
          err instanceof Error && err.message.trim()
            ? err.message
            : 'Unable to verify this password reset link.';
        if (isMissingVerifierError(undefined, message)) {
          setPhase('missing_verifier');
        } else {
          setPhaseError(message);
          setPhase('error');
        }
      }
    };

    void prepareRecoverySession();

    return () => {
      cancelled = true;
    };
  }, [code, enterPasswordRecovery, urlError, urlErrorCode, urlErrorDescription]);

  const handleSubmit = async () => {
    let hasValidationError = false;

    if (password.length < MIN_PASSWORD_LENGTH) {
      setPasswordError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
      hasValidationError = true;
    } else {
      setPasswordError(null);
    }

    if (confirmPassword !== password) {
      setConfirmError('Passwords do not match.');
      hasValidationError = true;
    } else {
      setConfirmError(null);
    }

    if (hasValidationError) {
      return;
    }

    setSubmitError(null);
    setSubmitting(true);

    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) {
        setSubmitError(error.message || 'Unable to update your password. Please try again.');
        return;
      }

      await signOutLocal();
      router.replace('/(auth)/login');
    } catch (err) {
      setSubmitError(
        err instanceof Error && err.message.trim()
          ? err.message
          : 'Unable to update your password. Check your connection and try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async () => {
    setSubmitting(true);
    try {
      await signOutLocal();
      router.replace('/(auth)/login');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRequestNewLink = async () => {
    await signOutLocal();
    router.replace('/(auth)/forgot-password');
  };

  if (phase === 'preparing') {
    return (
      <ScreenContainer
        header={<ElumiaLogo size={32} testID="reset-password-logo" />}
        title="Verifying reset link"
        subtitle="Preparing your password recovery session..."
        testID="reset-password-preparing"
      >
        <ObservatoryCard code="AUTH.04 // RECOVERY" telemetry="VERIFYING">
          <View style={styles.centered}>
            <ActivityIndicator size="large" color={colors.brandAmber} />
          </View>
        </ObservatoryCard>
      </ScreenContainer>
    );
  }

  if (phase === 'missing_verifier') {
    return (
      <ScreenContainer
        header={<ElumiaLogo size={32} testID="reset-password-logo" />}
        title="Open link on the same device"
        subtitle="This password reset link could not be verified on this device."
        testID="reset-password-missing-verifier"
      >
        <ObservatoryCard code="AUTH.04 // RECOVERY" telemetry="VERIFIER MISSING">
          <ErrorBanner
            message="Password reset links must be opened on the same device and browser where you requested them. Please request a new reset link from this device."
            testID="reset-password-verifier-error"
          />
          <Button
            label="Request a new reset link"
            variant="primary"
            family="wireframe"
            testID="reset-password-request-new-button"
            onPress={() => void handleRequestNewLink()}
          />
          <Button
            label="Back to Sign in"
            variant="ghost"
            family="wireframe"
            testID="reset-password-back-login-button"
            onPress={() => void handleCancel()}
          />
        </ObservatoryCard>
      </ScreenContainer>
    );
  }

  if (phase === 'error') {
    return (
      <ScreenContainer
        header={<ElumiaLogo size={32} testID="reset-password-logo" />}
        title="Reset link invalid"
        subtitle="We could not start password recovery."
        testID="reset-password-error-screen"
      >
        <ObservatoryCard code="AUTH.04 // RECOVERY" telemetry="LINK INVALID">
          <ErrorBanner
            message={phaseError ?? 'This password reset link is invalid or has expired.'}
            testID="reset-password-error-banner"
          />
          <Button
            label="Request a new reset link"
            variant="primary"
            family="wireframe"
            testID="reset-password-request-new-button"
            onPress={() => void handleRequestNewLink()}
          />
          <Button
            label="Back to Sign in"
            variant="ghost"
            family="wireframe"
            testID="reset-password-back-login-button"
            onPress={() => void handleCancel()}
          />
        </ObservatoryCard>
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer
      header={<ElumiaLogo size={32} testID="reset-password-logo" />}
      title="Set a new password"
      subtitle="Choose a new password of at least 8 characters. You will sign in again afterward."
      testID="reset-password-screen"
    >
      <ObservatoryCard code="AUTH.04 // RECOVERY" telemetry="SESSION LOCKED">
        <ErrorBanner message={submitError} testID="reset-password-submit-error" />

        <FormField
          label="New password"
          value={password}
          onChangeText={setPassword}
          placeholder="At least 8 characters"
          secureTextEntry
          autoComplete="password-new"
          textContentType="newPassword"
          helperText="Minimum 8 characters."
          error={passwordError}
          editable={!submitting}
          testID="reset-password-input"
        />

        <FormField
          label="Confirm new password"
          value={confirmPassword}
          onChangeText={setConfirmPassword}
          placeholder="Re-enter your new password"
          secureTextEntry
          autoComplete="password-new"
          textContentType="newPassword"
          error={confirmError}
          editable={!submitting}
          returnKeyType="done"
          onSubmitEditing={() => void handleSubmit()}
          testID="reset-password-confirm-input"
        />

        <Button
          label={submitting ? 'Updating password...' : 'Update password'}
          variant="primary"
          family="wireframe"
          loading={submitting}
          disabled={submitting}
          testID="reset-password-submit-button"
          onPress={() => void handleSubmit()}
        />

        <Button
          label="Cancel"
          variant="ghost"
          family="wireframe"
          disabled={submitting}
          testID="reset-password-cancel-button"
          onPress={() => void handleCancel()}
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
});
