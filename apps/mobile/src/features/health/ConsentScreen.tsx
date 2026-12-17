import { acceptHealthConsent } from '@elumia/api-client';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { Button } from '@/components/Button';
import { ErrorBanner, parseApiError } from '@/components/ErrorBanner';
import { ObservatoryCard } from '@/components/ObservatoryCard';
import { ScreenContainer } from '@/components/ScreenContainer';
import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES } from '@/features/theme/tokens';
import { apiClient } from '@/lib/api';

const CONSENT_SAVE_ERROR = 'Unable to save your consent. Check your connection and try again.';

export function ConsentScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const accept = async () => {
    if (saving) {
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const result = await acceptHealthConsent({ client: apiClient });
      if (result.data) {
        router.back();
        return;
      }
      if (result.response?.status !== 401) {
        setError(parseApiError(result.error, CONSENT_SAVE_ERROR).message);
      }
    } catch (err) {
      setError(parseApiError(err, CONSENT_SAVE_ERROR).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScreenContainer
      centered={false}
      title="Health data consent"
      subtitle="Review what is stored before you import."
      testID="health-consent-screen"
    >
      <ObservatoryCard code="CONSENT // SAMSUNG HEALTH" testID="health-consent-card">
        <Text style={[styles.body, { color: colors.inkPrimary }]}>
          Elumia stores the workout sessions from your Samsung Health export in a private archive,
          together with their original data. Only you can read them.
        </Text>
        <Text style={[styles.body, { color: colors.inkSecondary }]}>
          You can delete everything you imported at any time with Delete imported data in
          Profile, Integrations. Your Elumia workouts are not affected.
        </Text>
      </ObservatoryCard>

      <ErrorBanner
        message={error}
        onRetry={() => void accept()}
        testID="health-consent-error"
      />

      <Button
        label="Accept"
        loading={saving}
        testID="health-consent-accept"
        onPress={() => void accept()}
      />
      <Button
        label="Cancel"
        variant="ghost"
        disabled={saving}
        testID="health-consent-cancel"
        onPress={() => router.back()}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  body: {
    fontFamily: FONT_FAMILIES.sansRegular,
    fontSize: 14,
    lineHeight: 20,
  },
});
