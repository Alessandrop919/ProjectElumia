import { Link } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AuthNote, AuthScreen } from '@/features/auth/AuthScreen';
import { getAuthRedirectUrl } from '@/features/auth/deep-links';
import { useTheme } from '@/features/theme/ThemeProvider';
import { supabase } from '@/lib/supabase';
import { Button } from '@/ui/primitives/Button';
import { FormError } from '@/ui/primitives/FormError';
import { TextField } from '@/ui/primitives/TextField';
import { TextLink } from '@/ui/primitives/TextLink';
import { SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

export default function ForgotPasswordScreen() {
  const { palette } = useTheme().firstLight;

  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [submittedEmail, setSubmittedEmail] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setEmailError('Enter a valid email address.');
      return;
    }

    setEmailError(null);
    setBannerError(null);
    setSubmitting(true);

    try {
      const { error } = await supabase.auth.resetPasswordForEmail(trimmedEmail, {
        redirectTo: getAuthRedirectUrl('reset-password'),
      });

      if (error) {
        setBannerError(error.message || 'Unable to send password reset email.');
        return;
      }

      setSubmittedEmail(trimmedEmail);
    } catch (err) {
      setBannerError(
        err instanceof Error && err.message.trim()
          ? err.message
          : 'Unable to send password reset email. Check your connection and try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthScreen
      title="Reset password"
      sentence="Enter your account email and we will send you a password reset link. Open the link on this same device."
      testID="forgot-password-screen"
    >
      {submittedEmail ? (
        <AuthNote testID="forgot-password-success">
          <Text style={[TYPE_ROLES.body, { color: palette.ink }]}>
            If an account exists for {submittedEmail}, a password reset link has been sent. Open the
            link on this same device or browser to set a new password.
          </Text>
        </AuthNote>
      ) : null}

      <TextField
        label="Email"
        value={email}
        onChangeText={setEmail}
        placeholder="you@example.com"
        keyboardType="email-address"
        autoComplete="email"
        textContentType="emailAddress"
        error={emailError}
        editable={!submitting}
        returnKeyType="done"
        onSubmitEditing={() => void handleSubmit()}
        testID="forgot-password-email-input"
      />

      <FormError message={bannerError} testID="forgot-password-error-banner" />

      <Button
        label="Send reset link"
        loading={submitting}
        style={styles.main}
        testID="forgot-password-submit-button"
        onPress={() => void handleSubmit()}
      />

      <View style={styles.footer}>
        <Link href="/(auth)/login" asChild>
          <TextLink label="Back to Sign in" testID="forgot-password-back-link" />
        </Link>
      </View>
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  main: {
    marginTop: SPACING.sm,
  },
  footer: {
    alignItems: 'center',
  },
});
