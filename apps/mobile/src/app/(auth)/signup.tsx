import { Link, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ErrorBanner } from '@/components/ErrorBanner';
import { FormField } from '@/components/FormField';
import { ScreenContainer } from '@/components/ScreenContainer';
import { getAuthRedirectUrl } from '@/features/auth/deep-links';
import { useTheme } from '@/features/theme/ThemeProvider';
import { supabase } from '@/lib/supabase';

const MIN_PASSWORD_LENGTH = 8;

export default function SignUpScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    const trimmedEmail = email.trim();
    let hasValidationError = false;

    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setEmailError('Enter a valid email address.');
      hasValidationError = true;
    } else {
      setEmailError(null);
    }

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

    setBannerError(null);
    setSubmitting(true);

    try {
      const { error } = await supabase.auth.signUp({
        email: trimmedEmail,
        password,
        options: {
          emailRedirectTo: getAuthRedirectUrl('callback'),
        },
      });

      if (error) {
        setBannerError(error.message || 'Unable to create your account. Please try again.');
        return;
      }

      router.replace({
        pathname: '/(auth)/verify-email',
        params: { email: trimmedEmail },
      });
    } catch (err) {
      setBannerError(
        err instanceof Error && err.message.trim()
          ? err.message
          : 'Unable to create your account. Check your connection and try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScreenContainer
      title="Create account"
      subtitle="Register with your email address and a password of at least 8 characters."
      testID="signup-screen"
    >
      <ErrorBanner message={bannerError} testID="signup-error-banner" />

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
        testID="signup-email-input"
      />

      <FormField
        label="Password"
        value={password}
        onChangeText={setPassword}
        placeholder="At least 8 characters"
        secureTextEntry
        autoComplete="password-new"
        textContentType="newPassword"
        helperText="Minimum 8 characters."
        error={passwordError}
        editable={!submitting}
        testID="signup-password-input"
      />

      <FormField
        label="Confirm password"
        value={confirmPassword}
        onChangeText={setConfirmPassword}
        placeholder="Re-enter your password"
        secureTextEntry
        autoComplete="password-new"
        textContentType="newPassword"
        error={confirmError}
        editable={!submitting}
        returnKeyType="done"
        onSubmitEditing={() => void handleSubmit()}
        testID="signup-confirm-password-input"
      />

      <Pressable
        accessibilityRole="button"
        testID="signup-submit-button"
        style={[
          styles.primaryButton,
          { backgroundColor: colors.primary },
          submitting && styles.buttonDisabled,
        ]}
        disabled={submitting}
        onPress={() => void handleSubmit()}
      >
        <Text style={[styles.primaryButtonText, { color: colors.onPrimary }]}>
          {submitting ? 'Creating account...' : 'Create account'}
        </Text>
      </Pressable>

      <View style={styles.footer}>
        <Text style={[styles.footerText, { color: colors.textSecondary }]}>
          Already have an account?
        </Text>
        <Link href="/(auth)/login" asChild>
          <Pressable accessibilityRole="link" testID="signup-login-link">
            <Text style={[styles.linkText, { color: colors.accentText }]}>Sign in</Text>
          </Pressable>
        </Link>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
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
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    paddingTop: 4,
  },
  footerText: {
    fontSize: 14,
  },
  linkText: {
    fontSize: 14,
    fontWeight: '600',
  },
});
