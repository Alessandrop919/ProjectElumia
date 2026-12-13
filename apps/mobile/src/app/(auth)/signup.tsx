import { Link, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { ElumiaLogo } from '@/components/ElumiaLogo';
import { ErrorBanner } from '@/components/ErrorBanner';
import { FormField } from '@/components/FormField';
import { ObservatoryCard } from '@/components/ObservatoryCard';
import { ScreenContainer } from '@/components/ScreenContainer';
import { getAuthRedirectUrl } from '@/features/auth/deep-links';
import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES, TABULAR_NUMS } from '@/features/theme/tokens';
import { supabase } from '@/lib/supabase';

const MIN_PASSWORD_LENGTH = 8;

export default function SignUpScreen() {
  const router = useRouter();
  const { colors, resolvedScheme } = useTheme();
  const isDark = resolvedScheme === 'dark';
  const linkColor = isDark ? colors.brandAmber : colors.accentPrimary;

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
      header={<ElumiaLogo size={32} testID="signup-logo" />}
      title="Create account"
      subtitle="Register with your email address and a password of at least 8 characters."
      testID="signup-screen"
    >
      <ObservatoryCard
        code="AUTH.02 // REGISTER"
        telemetry="MIN 8 CHARS"
        testID="signup-card"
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

        <Button
          label={submitting ? 'Creating account...' : 'Create account'}
          variant="primary"
          family="wireframe"
          loading={submitting}
          disabled={submitting}
          testID="signup-submit-button"
          onPress={() => void handleSubmit()}
        />

        <View style={styles.footer}>
          <Text style={[styles.footerText, { color: colors.inkSecondary }]}>
            Already have an account?
          </Text>
          <Link href="/(auth)/login" asChild>
            <Pressable accessibilityRole="link" testID="signup-login-link">
              <Text style={[styles.linkText, { color: linkColor }]}>Sign in</Text>
            </Pressable>
          </Link>
        </View>
      </ObservatoryCard>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    paddingTop: 4,
  },
  footerText: {
    fontFamily: FONT_FAMILIES.sansRegular,
    fontSize: 13,
    lineHeight: 18,
  },
  linkText: {
    fontFamily: FONT_FAMILIES.monoMedium,
    fontSize: 13,
    lineHeight: 18,
    ...TABULAR_NUMS,
  },
});
