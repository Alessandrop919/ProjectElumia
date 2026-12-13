import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { ErrorBanner } from '@/components/ErrorBanner';
import { FormField } from '@/components/FormField';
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
        title="Verifying reset link"
        subtitle="Preparing your password recovery session..."
        testID="reset-password-preparing"
      >
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      </ScreenContainer>
    );
  }

  if (phase === 'missing_verifier') {
    return (
      <ScreenContainer
        title="Open link on the same device"
        subtitle="This password reset link could not be verified on this device."
        testID="reset-password-missing-verifier"
      >
        <ErrorBanner
          message="Password reset links must be opened on the same device and browser where you requested them. Please request a new reset link from this device."
          testID="reset-password-verifier-error"
        />
        <Pressable
          accessibilityRole="button"
          testID="reset-password-request-new-button"
          style={[styles.primaryButton, { backgroundColor: colors.primary }]}
          onPress={() => void handleRequestNewLink()}
        >
          <Text style={[styles.primaryButtonText, { color: colors.onPrimary }]}>
            Request a new reset link
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          testID="reset-password-back-login-button"
          style={[
            styles.secondaryButton,
            {
              borderColor: colors.border,
              backgroundColor: colors.surface,
            },
          ]}
          onPress={() => void handleCancel()}
        >
          <Text style={[styles.secondaryButtonText, { color: colors.textPrimary }]}>
            Back to Sign in
          </Text>
        </Pressable>
      </ScreenContainer>
    );
  }

  if (phase === 'error') {
    return (
      <ScreenContainer
        title="Reset link invalid"
        subtitle="We could not start password recovery."
        testID="reset-password-error-screen"
      >
        <ErrorBanner
          message={phaseError ?? 'This password reset link is invalid or has expired.'}
          testID="reset-password-error-banner"
        />
        <Pressable
          accessibilityRole="button"
          testID="reset-password-request-new-button"
          style={[styles.primaryButton, { backgroundColor: colors.primary }]}
          onPress={() => void handleRequestNewLink()}
        >
          <Text style={[styles.primaryButtonText, { color: colors.onPrimary }]}>
            Request a new reset link
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          testID="reset-password-back-login-button"
          style={[
            styles.secondaryButton,
            {
              borderColor: colors.border,
              backgroundColor: colors.surface,
            },
          ]}
          onPress={() => void handleCancel()}
        >
          <Text style={[styles.secondaryButtonText, { color: colors.textPrimary }]}>
            Back to Sign in
          </Text>
        </Pressable>
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer
      title="Set a new password"
      subtitle="Choose a new password of at least 8 characters. You will sign in again afterward."
      testID="reset-password-screen"
    >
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

      <Pressable
        accessibilityRole="button"
        testID="reset-password-submit-button"
        style={[
          styles.primaryButton,
          { backgroundColor: colors.primary },
          submitting && styles.buttonDisabled,
        ]}
        disabled={submitting}
        onPress={() => void handleSubmit()}
      >
        <Text style={[styles.primaryButtonText, { color: colors.onPrimary }]}>
          {submitting ? 'Updating password...' : 'Update password'}
        </Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        testID="reset-password-cancel-button"
        style={[
          styles.secondaryButton,
          {
            borderColor: colors.border,
            backgroundColor: colors.surface,
          },
        ]}
        disabled={submitting}
        onPress={() => void handleCancel()}
      >
        <Text style={[styles.secondaryButtonText, { color: colors.textPrimary }]}>Cancel</Text>
      </Pressable>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  centered: {
    alignItems: 'center',
    paddingVertical: 16,
  },
  primaryButton: {
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
  },
  primaryButtonText: {
    fontSize: 16,
    fontWeight: '600',
  },
  secondaryButton: {
    borderWidth: 1,
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
  },
  secondaryButtonText: {
    fontSize: 16,
    fontWeight: '600',
  },
  buttonDisabled: {
    opacity: 0.6,
  },
});
