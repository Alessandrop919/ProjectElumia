// First Light health data consent: US-0034 AC-7, AC-9.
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
    <Screen testID="health-consent-screen">
      <Text accessibilityRole="header" style={[TYPE_ROLES.title, { color: palette.ink }]}>
        Health data consent
      </Text>
      <View testID="health-consent-card" style={styles.text}>
        <Text style={[TYPE_ROLES.body, { color: palette.ink }]}>
          Elumia stores the workout sessions from your Samsung Health export in a private archive,
          together with their original data. Only you can read them.
        </Text>
        <Text style={[TYPE_ROLES.body, { color: palette.inkSecondary }]}>
          You can delete everything you imported at any time with Delete imported data in
          Profile, Integrations. Your Elumia workouts are not affected.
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
