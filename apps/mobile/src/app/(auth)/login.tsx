import { Link, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useAuth } from '@/features/auth/AuthProvider';
import { AuthScreen } from '@/features/auth/AuthScreen';
import { supabase } from '@/lib/supabase';
import { MoonPhase } from '@/ui/celestial/MoonPhase';
import { Button } from '@/ui/primitives/Button';
import { FormError } from '@/ui/primitives/FormError';
import { TextField } from '@/ui/primitives/TextField';
import { TextLink } from '@/ui/primitives/TextLink';
import { useDockLayout } from '@/ui/shell/Dock';
import { SPACING } from '@/ui/tokens';

// A decorative crescent, not a score: DESIGN_SYSTEM.md Section 1.
const CRESCENT_SCORE = 14;
const MOON_SIZE = { phone: 250, wide: 200 };

function isUnverifiedEmailError(code: string | undefined, message: string): boolean {
  if (code === 'email_not_confirmed') {
    return true;
  }
  return /email not confirmed/i.test(message);
}

export default function LoginScreen() {
  const router = useRouter();
  const { authError, clearAuthError } = useAuth();
  const wide = useDockLayout() === 'left';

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
    <AuthScreen
      title="Sign in"
      sentence="Use your Elumia account."
      art={<MoonPhase score={CRESCENT_SCORE} size={wide ? MOON_SIZE.wide : MOON_SIZE.phone} decorative />}
      testID="login-screen"
    >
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
        testID="login-email-input"
      />

      <TextField
        label="Password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="password"
        textContentType="password"
        error={passwordError}
        editable={!submitting}
        returnKeyType="done"
        onSubmitEditing={() => void handleSubmit()}
        testID="login-password-input"
      />

      <FormError
        message={displayedError}
        onDismiss={displayedError ? handleDismissError : undefined}
        testID="login-error-banner"
      />

      <Button
        label="Sign in"
        icon="password"
        loading={submitting}
        style={styles.main}
        testID="login-submit-button"
        onPress={() => void handleSubmit()}
      />

      {needsVerificationEmail ? (
        <Button
          label="Verify email or resend link"
          icon="email"
          variant="secondary"
          testID="login-go-verify-button"
          onPress={() =>
            router.push({
              pathname: '/(auth)/verify-email',
              params: { email: needsVerificationEmail },
            })
          }
        />
      ) : null}

      <View style={styles.linksRow}>
        <Link href="/(auth)/forgot-password" asChild>
          <TextLink label="Forgot password?" testID="login-forgot-password-link" />
        </Link>
        <Link href="/(auth)/signup" asChild>
          <TextLink label="Create an account" testID="login-signup-link" />
        </Link>
      </View>
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  main: {
    marginTop: SPACING.sm,
  },
  linksRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    columnGap: SPACING.lg,
  },
});
