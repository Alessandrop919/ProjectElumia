import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { AuthNote, AuthScreen } from '@/features/auth/AuthScreen';
import { getAuthRedirectUrl } from '@/features/auth/deep-links';
import { useTheme } from '@/features/theme/ThemeProvider';
import { supabase } from '@/lib/supabase';
import { Button } from '@/ui/primitives/Button';
import { FormError } from '@/ui/primitives/FormError';
import { TextField } from '@/ui/primitives/TextField';
import { SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

function readParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) {
    return value[0] ?? '';
  }
  return value ?? '';
}

export default function VerifyEmailScreen() {
  const router = useRouter();
  const { palette } = useTheme().firstLight;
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
    <AuthScreen
      title="Verify your email"
      sentence="Open the verification link we sent to activate your account before signing in."
      testID="verify-email-screen"
    >
      {initialEmail ? (
        <AuthNote>
          <Text style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}>
            Verification sent to
          </Text>
          <Text testID="verify-email-address" style={[TYPE_ROLES.label, { color: palette.ink }]}>
            {initialEmail}
          </Text>
        </AuthNote>
      ) : (
        <TextField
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
        <Text
          testID="verify-email-resend-success"
          style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}
        >
          {resendSuccess}
        </Text>
      ) : null}

      <FormError message={bannerError} testID="verify-email-error-banner" />

      <Button
        label="I've verified my email, sign in"
        style={styles.main}
        testID="verify-email-signin-button"
        onPress={() => router.replace('/(auth)/login')}
      />

      <Button
        label="Resend verification email"
        variant="secondary"
        loading={resending}
        testID="verify-email-resend-button"
        onPress={() => void handleResend()}
      />
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  main: {
    marginTop: SPACING.sm,
  },
});
