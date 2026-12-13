import { Link, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ErrorBanner } from '@/components/ErrorBanner';
import { FormField } from '@/components/FormField';
import { ScreenContainer } from '@/components/ScreenContainer';
import { useAuth } from '@/features/auth/AuthProvider';
import { useTheme } from '@/features/theme/ThemeProvider';
import { supabase } from '@/lib/supabase';

function isUnverifiedEmailError(code: string | undefined, message: string): boolean {
  if (code === 'email_not_confirmed') {
    return true;
  }
  return /email not confirmed/i.test(message);
}

export default function LoginScreen() {
  const router = useRouter();
  const { authError, clearAuthError } = useAuth();
  const { colors } = useTheme();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [needsVerificationEmail, setNeedsVerificationEmail] = useState<string | null>(null);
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

    if (!password) {
      setPasswordError('Enter your password.');
      hasValidationError = true;
    } else {
      setPasswordError(null);
    }

    if (hasValidationError) {
      return;
    }

    setBannerError(null);
    setNeedsVerificationEmail(null);
    clearAuthError();
    setSubmitting(true);

    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });

      if (error) {
        if (isUnverifiedEmailError(error.code, error.message)) {
          setBannerError(
            'Your email address has not been verified yet. Verify your email before signing in.',
          );
          setNeedsVerificationEmail(trimmedEmail);
        } else {
          setBannerError(error.message || 'Unable to sign in. Please try again.');
        }
      }
    } catch (err) {
      setBannerError(
        err instanceof Error && err.message.trim()
          ? err.message
          : 'Unable to sign in. Check your connection and try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const displayedError = bannerError ?? authError;

  const handleDismissError = () => {
    setBannerError(null);
    clearAuthError();
  };

  return (
    <ScreenContainer
      title="Sign in"
      subtitle="Access your ProjectElumia account."
      testID="login-screen"
    >
      <ErrorBanner
        message={displayedError}
        onDismiss={displayedError ? handleDismissError : undefined}
        testID="login-error-banner"
      />

      {needsVerificationEmail ? (
        <Pressable
          accessibilityRole="button"
          testID="login-go-verify-button"
          style={[
            styles.secondaryButton,
            {
              borderColor: colors.primary,
              backgroundColor: colors.surface,
            },
          ]}
          onPress={() =>
            router.push({
              pathname: '/(auth)/verify-email',
              params: { email: needsVerificationEmail },
            })
          }
        >
          <Text style={[styles.secondaryButtonText, { color: colors.accentText }]}>
            Verify email or resend link
          </Text>
        </Pressable>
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
        testID="login-email-input"
      />

      <FormField
        label="Password"
        value={password}
        onChangeText={setPassword}
        placeholder="Enter your password"
        secureTextEntry
        autoComplete="password"
        textContentType="password"
        error={passwordError}
        editable={!submitting}
        returnKeyType="done"
        onSubmitEditing={() => void handleSubmit()}
        testID="login-password-input"
      />

      <Pressable
        accessibilityRole="button"
        testID="login-submit-button"
        style={[
          styles.primaryButton,
          { backgroundColor: colors.primary },
          submitting && styles.buttonDisabled,
        ]}
        disabled={submitting}
        onPress={() => void handleSubmit()}
      >
        <Text style={[styles.primaryButtonText, { color: colors.onPrimary }]}>
          {submitting ? 'Signing in...' : 'Sign in'}
        </Text>
      </Pressable>

      <View style={styles.linksRow}>
        <Link href="/(auth)/forgot-password" asChild>
          <Pressable accessibilityRole="link" testID="login-forgot-password-link">
            <Text style={[styles.linkText, { color: colors.accentText }]}>Forgot password?</Text>
          </Pressable>
        </Link>
        <Link href="/(auth)/signup" asChild>
          <Pressable accessibilityRole="link" testID="login-signup-link">
            <Text style={[styles.linkText, { color: colors.accentText }]}>Create an account</Text>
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
  secondaryButton: {
    borderWidth: 1,
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: 'center',
  },
  secondaryButtonText: {
    fontSize: 14,
    fontWeight: '600',
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  linksRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 4,
  },
  linkText: {
    fontSize: 14,
    fontWeight: '600',
  },
});
