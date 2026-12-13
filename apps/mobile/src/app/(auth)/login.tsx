import { Link, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { ElumiaLogo } from '@/components/ElumiaLogo';
import { ErrorBanner } from '@/components/ErrorBanner';
import { FormField } from '@/components/FormField';
import { ObservatoryCard } from '@/components/ObservatoryCard';
import { ScreenContainer } from '@/components/ScreenContainer';
import { useAuth } from '@/features/auth/AuthProvider';
import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES, TABULAR_NUMS } from '@/features/theme/tokens';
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
  const { colors, resolvedScheme } = useTheme();
  const isDark = resolvedScheme === 'dark';
  const linkColor = isDark ? colors.brandAmber : colors.accentPrimary;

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
      header={<ElumiaLogo size={32} testID="login-logo" />}
      title="Sign in"
      subtitle="Access your ProjectElumia account."
      testID="login-screen"
    >
      <ObservatoryCard
        code="AUTH.01 // SIGN IN"
        telemetry="SUPABASE PKCE"
        testID="login-card"
      >
        <ErrorBanner
          message={displayedError}
          onDismiss={displayedError ? handleDismissError : undefined}
          testID="login-error-banner"
        />

        {needsVerificationEmail ? (
          <Button
            label="Verify email or resend link"
            variant="secondary"
            family="wireframe"
            testID="login-go-verify-button"
            onPress={() =>
              router.push({
                pathname: '/(auth)/verify-email',
                params: { email: needsVerificationEmail },
              })
            }
          />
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

        <Button
          label={submitting ? 'Signing in...' : 'Sign in'}
          variant="primary"
          family="wireframe"
          loading={submitting}
          disabled={submitting}
          testID="login-submit-button"
          onPress={() => void handleSubmit()}
        />

        <View style={styles.linksRow}>
          <Link href="/(auth)/forgot-password" asChild>
            <Pressable accessibilityRole="link" testID="login-forgot-password-link">
              <Text style={[styles.linkText, { color: linkColor }]}>Forgot password?</Text>
            </Pressable>
          </Link>
          <Link href="/(auth)/signup" asChild>
            <Pressable accessibilityRole="link" testID="login-signup-link">
              <Text style={[styles.linkText, { color: linkColor }]}>Create an account</Text>
            </Pressable>
          </Link>
        </View>
      </ObservatoryCard>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  linksRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 4,
  },
  linkText: {
    fontFamily: FONT_FAMILIES.monoMedium,
    fontSize: 13,
    lineHeight: 18,
    ...TABULAR_NUMS,
  },
});
