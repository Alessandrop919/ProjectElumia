import { Link } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { ElumiaLogo } from '@/components/ElumiaLogo';
import { ErrorBanner } from '@/components/ErrorBanner';
import { FormField } from '@/components/FormField';
import { ObservatoryCard } from '@/components/ObservatoryCard';
import { ScreenContainer } from '@/components/ScreenContainer';
import { TelemetryTag } from '@/components/TelemetryTag';
import { getAuthRedirectUrl } from '@/features/auth/deep-links';
import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES, TABULAR_NUMS } from '@/features/theme/tokens';
import { supabase } from '@/lib/supabase';

export default function ForgotPasswordScreen() {
  const { colors, resolvedScheme } = useTheme();
  const isDark = resolvedScheme === 'dark';
  const linkColor = isDark ? colors.brandAmber : colors.accentPrimary;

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
      header={<ElumiaLogo size={32} testID="forgot-password-logo" />}
      title="Reset password"
      subtitle="Enter your account email and we will send you a password reset link. Open the link on this same device."
      testID="forgot-password-screen"
    >
      <ObservatoryCard
        code="AUTH.03 // RECOVERY"
        telemetry="SAME-DEVICE PKCE"
        testID="forgot-password-card"
      >
        <ErrorBanner message={bannerError} testID="forgot-password-error-banner" />

        {submittedEmail ? (
          <View
            style={[
              styles.successBox,
              {
                backgroundColor: colors.brandAmberTint,
                borderColor: colors.hairline,
                borderLeftColor: colors.brandAmber,
              },
            ]}
            testID="forgot-password-success"
          >
            <TelemetryTag label="dispatch" value="sent" tone="amber" />
            <Text style={[styles.successText, { color: colors.inkPrimary }]}>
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

        <Button
          label={submitting ? 'Sending link...' : 'Send reset link'}
          variant="primary"
          family="wireframe"
          loading={submitting}
          disabled={submitting}
          testID="forgot-password-submit-button"
          onPress={() => void handleSubmit()}
        />

        <View style={styles.footer}>
          <Link href="/(auth)/login" asChild>
            <Pressable accessibilityRole="link" testID="forgot-password-back-link">
              <Text style={[styles.linkText, { color: linkColor }]}>Back to Sign in</Text>
            </Pressable>
          </Link>
        </View>
      </ObservatoryCard>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  successBox: {
    borderWidth: 1,
    borderLeftWidth: 3,
    borderRadius: 2,
    padding: 12,
    gap: 8,
  },
  successText: {
    fontFamily: FONT_FAMILIES.sansRegular,
    fontSize: 14,
    lineHeight: 20,
  },
  footer: {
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
