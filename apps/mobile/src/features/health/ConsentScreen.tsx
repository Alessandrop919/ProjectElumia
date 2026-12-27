// First Light health data consent: US-0034 AC-7, AC-9; text and version: US-0037.
import { acceptHealthConsent } from '@elumia/api-client';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/features/theme/ThemeProvider';
import { apiClient } from '@/lib/api';
import { parseApiError } from '@/lib/api-error';
import { Button } from '@/ui/primitives/Button';
import { LoadError } from '@/ui/primitives/LoadError';
import { Screen } from '@/ui/shell/Screen';
import { SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

// Version of the text below: change both together.
const CONSENT_VERSION = 2;
const CONSENT_SAVE_ERROR = 'Unable to save your consent. Check your connection and try again.';

export function ConsentScreen() {
  const router = useRouter();
  const { palette } = useTheme().firstLight;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const accept = async () => {
    if (saving) {
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const result = await acceptHealthConsent({
        client: apiClient,
        body: { version: CONSENT_VERSION },
      });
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
    <Screen testID="health-consent-screen">
      <Text accessibilityRole="header" style={[TYPE_ROLES.title, { color: palette.ink }]}>
        Health data consent
      </Text>
      <View testID="health-consent-card" style={styles.text}>
        <Text style={[TYPE_ROLES.body, { color: palette.ink }]}>
          Elumia stores a copy of the health data in your Samsung Health export in a private archive
          linked to your account: workouts with their GPS routes and heart rate, heart rate, sleep
          and snoring, heart rate variability, blood oxygen, breathing rate, skin temperature,
          stress, steps and movement, food and nutrition, and any other health category in the
          export, with the original records.
        </Text>
        <Text style={[TYPE_ROLES.body, { color: palette.ink }]}>
          Elumia uses this data to show your workouts and to calculate the Recovery score in your
          Weekly Briefing. Other users cannot see it.
        </Text>
        <Text style={[TYPE_ROLES.body, { color: palette.ink }]}>
          Elumia does not store the export file, app settings, badges, social data, reports, food
          favorites, your Samsung Health profile, ECG, or Health Monitor data.
        </Text>
        <Text style={[TYPE_ROLES.body, { color: palette.inkSecondary }]}>
          You can delete everything you imported at any time with Delete imported data in Profile,
          Integrations. Your Elumia workouts are not affected. Without this consent nothing is
          imported, and the rest of Elumia works as usual.
        </Text>
      </View>

      <LoadError message={error} onRetry={() => void accept()} testID="health-consent-error" />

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
    </Screen>
  );
}

const styles = StyleSheet.create({
  text: {
    gap: SPACING.md,
  },
});
