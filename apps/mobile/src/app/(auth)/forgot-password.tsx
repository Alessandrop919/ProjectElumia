import { Link } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ErrorBanner } from '@/components/ErrorBanner';
import { FormField } from '@/components/FormField';
import { ScreenContainer } from '@/components/ScreenContainer';
import { getAuthRedirectUrl } from '@/features/auth/deep-links';
import { useTheme } from '@/features/theme/ThemeProvider';
import { supabase } from '@/lib/supabase';

export default function ForgotPasswordScreen() {
  const { colors } = useTheme();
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
    <ScreenContainer
      title="Reset password"
      subtitle="Enter your account email and we will send you a password reset link. Open the link on this same device."
      testID="forgot-password-screen"
    >
      <ErrorBanner message={bannerError} testID="forgot-password-error-banner" />

      {submittedEmail ? (
        <View
          style={[
            styles.successBox,
            {
              backgroundColor: colors.successBg,
              borderColor: colors.successBorder,
            },
          ]}
          testID="forgot-password-success"
        >
          <Text style={[styles.successText, { color: colors.successText }]}>
            If an account exists for {submittedEmail}, a password reset link has been sent. Open
            the link on this same device or browser to set a new password.
          </Text>
        </View>
      ) : null}

      <FormField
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

      <Pressable
        accessibilityRole="button"
        testID="forgot-password-submit-button"
        style={[
          styles.primaryButton,
          { backgroundColor: colors.primary },
          submitting && styles.buttonDisabled,
        ]}
        disabled={submitting}
        onPress={() => void handleSubmit()}
      >
        <Text style={[styles.primaryButtonText, { color: colors.onPrimary }]}>
          {submitting ? 'Sending link...' : 'Send reset link'}
        </Text>
      </Pressable>

      <View style={styles.footer}>
        <Link href="/(auth)/login" asChild>
          <Pressable accessibilityRole="link" testID="forgot-password-back-link">
            <Text style={[styles.linkText, { color: colors.accentText }]}>Back to Sign in</Text>
          </Pressable>
        </Link>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  successBox: {
    borderWidth: 1,
    borderRadius: 8,
    padding: 12,
  },
  successText: {
    fontSize: 14,
    lineHeight: 20,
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
  buttonDisabled: {
    opacity: 0.6,
  },
  footer: {
    alignItems: 'center',
    paddingTop: 4,
  },
  linkText: {
    fontSize: 14,
    fontWeight: '600',
  },
});
