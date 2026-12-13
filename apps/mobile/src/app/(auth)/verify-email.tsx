import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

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

function readParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) {
    return value[0] ?? '';
  }
  return value ?? '';
}

export default function VerifyEmailScreen() {
  const router = useRouter();
  const { colors } = useTheme();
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
      header={<ElumiaLogo size={32} testID="verify-email-logo" />}
      title="Verify your email"
      subtitle="Open the verification link we sent to activate your account before signing in."
      testID="verify-email-screen"
    >
      <ObservatoryCard
        code="AUTH.05 // VERIFICATION"
        telemetry="EMAIL PENDING"
        testID="verify-email-card"
      >
        <ErrorBanner message={bannerError} testID="verify-email-error-banner" />

        {initialEmail ? (
          <View
            style={[
              styles.emailBox,
              {
                backgroundColor: colors.surface,
                borderColor: colors.hairline,
              },
            ]}
          >
            <Text style={[styles.emailLabel, { color: colors.inkSecondary }]}>
              Verification sent to
            </Text>
            <Text
              testID="verify-email-address"
              style={[styles.emailValue, { color: colors.inkPrimary }]}
            >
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
          <View
            style={[
              styles.successBox,
              {
                backgroundColor: colors.brandAmberTint,
                borderColor: colors.hairline,
                borderLeftColor: colors.brandAmber,
              },
            ]}
            testID="verify-email-resend-success"
          >
            <TelemetryTag label="dispatch" value="sent" tone="amber" />
            <Text style={[styles.successText, { color: colors.inkPrimary }]}>{resendSuccess}</Text>
          </View>
        ) : null}

        <Button
          label={resending ? 'Sending...' : 'Resend verification email'}
          variant="secondary"
          family="wireframe"
          loading={resending}
          disabled={resending}
          testID="verify-email-resend-button"
          onPress={() => void handleResend()}
        />

        <Button
          label="I've verified my email — Sign in"
          variant="primary"
          family="wireframe"
          testID="verify-email-signin-button"
          onPress={() => router.replace('/(auth)/login')}
        />
      </ObservatoryCard>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  emailBox: {
    borderWidth: 1,
    borderRadius: 2,
    padding: 12,
    gap: 4,
  },
  emailLabel: {
    fontFamily: FONT_FAMILIES.sansRegular,
    fontSize: 12,
    lineHeight: 16,
  },
  emailValue: {
    fontFamily: FONT_FAMILIES.monoMedium,
    fontSize: 14,
    lineHeight: 20,
    ...TABULAR_NUMS,
  },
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
});
