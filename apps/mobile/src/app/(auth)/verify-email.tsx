import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ErrorBanner } from '@/components/ErrorBanner';
import { FormField } from '@/components/FormField';
import { ScreenContainer } from '@/components/ScreenContainer';
import { getAuthRedirectUrl } from '@/features/auth/deep-links';
import { supabase } from '@/lib/supabase';

function readParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) {
    return value[0] ?? '';
  }
  return value ?? '';
}

export default function VerifyEmailScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ email?: string | string[] }>();
  const initialEmail = readParam(params.email).trim();

  const [emailInput, setEmailInput] = useState(initialEmail);
  const [resending, setResending] = useState(false);
  const [resendSuccess, setResendSuccess] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);

  const targetEmail = (initialEmail || emailInput).trim();

  const handleResend = async () => {
    if (!targetEmail || !targetEmail.includes('@')) {
      setBannerError('Enter the email address you registered with to resend the link.');
      return;
    }

    setBannerError(null);
    setResendSuccess(null);
    setResending(true);

    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: targetEmail,
        options: {
          emailRedirectTo: getAuthRedirectUrl('callback'),
        },
      });

      if (error) {
        setBannerError(error.message || 'Unable to resend verification email.');
        return;
      }

      setResendSuccess(`Verification email sent to ${targetEmail}.`);
    } catch (err) {
      setBannerError(
        err instanceof Error && err.message.trim()
          ? err.message
          : 'Unable to resend verification email. Check your connection and try again.',
      );
    } finally {
      setResending(false);
    }
  };

  return (
    <ScreenContainer
      title="Verify your email"
      subtitle="Open the verification link we sent to activate your account before signing in."
      testID="verify-email-screen"
    >
      <ErrorBanner message={bannerError} testID="verify-email-error-banner" />

      {initialEmail ? (
        <View style={styles.emailBox}>
          <Text style={styles.emailLabel}>Verification sent to</Text>
          <Text testID="verify-email-address" style={styles.emailValue}>
            {initialEmail}
          </Text>
        </View>
      ) : (
        <FormField
          label="Email"
          value={emailInput}
          onChangeText={setEmailInput}
          placeholder="you@example.com"
          keyboardType="email-address"
          autoComplete="email"
          textContentType="emailAddress"
          editable={!resending}
          testID="verify-email-input"
        />
      )}

      {resendSuccess ? (
        <View style={styles.successBox} testID="verify-email-resend-success">
          <Text style={styles.successText}>{resendSuccess}</Text>
        </View>
      ) : null}

      <Pressable
        accessibilityRole="button"
        testID="verify-email-resend-button"
        style={[styles.secondaryButton, resending && styles.buttonDisabled]}
        disabled={resending}
        onPress={() => void handleResend()}
      >
        <Text style={styles.secondaryButtonText}>
          {resending ? 'Sending...' : 'Resend verification email'}
        </Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        testID="verify-email-signin-button"
        style={styles.primaryButton}
        onPress={() => router.replace('/(auth)/login')}
      >
        <Text style={styles.primaryButtonText}>{"I've verified my email — Sign in"}</Text>
      </Pressable>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  emailBox: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 8,
    padding: 12,
    gap: 4,
  },
  emailLabel: {
    fontSize: 12,
    color: '#64748B',
  },
  emailValue: {
    fontSize: 15,
    fontWeight: '600',
    color: '#0F172A',
  },
  successBox: {
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    borderRadius: 8,
    padding: 12,
  },
  successText: {
    fontSize: 14,
    color: '#166534',
  },
  primaryButton: {
    backgroundColor: '#0F172A',
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
  secondaryButton: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
  },
  secondaryButtonText: {
    color: '#1E293B',
    fontSize: 15,
    fontWeight: '600',
  },
  buttonDisabled: {
    opacity: 0.6,
  },
});
