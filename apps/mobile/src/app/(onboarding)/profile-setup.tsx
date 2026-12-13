import type { ProfileUpsertRequest } from '@elumia/api-client';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { ElumiaLogo } from '@/components/ElumiaLogo';
import { ErrorBanner, parseApiError } from '@/components/ErrorBanner';
import { FormField } from '@/components/FormField';
import { ObservatoryCard } from '@/components/ObservatoryCard';
import { ScreenContainer } from '@/components/ScreenContainer';
import { SegmentedControl } from '@/components/SegmentedControl';
import { useAuth } from '@/features/auth/AuthProvider';
import { getDeviceDefaults, type UnitSystem } from '@/features/auth/device-defaults';
import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES } from '@/features/theme/tokens';
import { apiClient, upsertMyProfile } from '@/lib/api';

const MAX_DISPLAY_NAME_LENGTH = 80;

export default function ProfileSetupScreen() {
  const { setMeProfile, signOutLocal } = useAuth();
  const { colors } = useTheme();
  const [initialDefaults] = useState(() => getDeviceDefaults());

  const [displayName, setDisplayName] = useState('');
  const [locale, setLocale] = useState(initialDefaults.locale);
  const [timezone, setTimezone] = useState(initialDefaults.timezone);
  const [unitSystem, setUnitSystem] = useState<UnitSystem>(initialDefaults.unit_system);

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    const trimmedName = displayName.trim();
    if (trimmedName.length === 0) {
      setFieldErrors({ display_name: 'Display name is required.' });
      return;
    }
    if (trimmedName.length > MAX_DISPLAY_NAME_LENGTH) {
      setFieldErrors({
        display_name: `Display name must be ${MAX_DISPLAY_NAME_LENGTH} characters or fewer.`,
      });
      return;
    }

    setFieldErrors({});
    setBannerError(null);
    setSubmitting(true);

    const body: ProfileUpsertRequest = {
      display_name: trimmedName,
    };

    const trimmedLocale = locale.trim();
    if (trimmedLocale.length > 0) {
      body.locale = trimmedLocale;
    }

    const trimmedTimezone = timezone.trim();
    if (trimmedTimezone.length > 0) {
      body.timezone = trimmedTimezone;
    }

    body.unit_system = unitSystem;

    try {
      const result = await upsertMyProfile({
        client: apiClient,
        body,
      });

      if (result.data) {
        setMeProfile(result.data);
        return;
      }

      if (result.response?.status === 401) {
        return;
      }

      const parsed = parseApiError(
        result.error,
        'Unable to save your profile. Check your connection and try again.',
      );
      setFieldErrors(parsed.fieldErrors);
      setBannerError(parsed.message);
    } catch (err) {
      const parsed = parseApiError(
        err,
        'Unable to save your profile. Check your connection and try again.',
      );
      setBannerError(parsed.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScreenContainer
      header={<ElumiaLogo size={32} testID="profile-setup-logo" />}
      title="Set up your profile"
      subtitle="Choose how you appear in ProjectElumia and confirm your regional preferences."
      testID="profile-setup-screen"
    >
      <ObservatoryCard
        code="ONB.01 // PROFILE SETUP"
        telemetry="INITIALIZATION"
        testID="profile-setup-card"
      >
        <ErrorBanner
          message={bannerError}
          onRetry={() => void handleSubmit()}
          testID="profile-setup-error-banner"
        />

        <FormField
          label="Display name"
          value={displayName}
          onChangeText={setDisplayName}
          placeholder="Ada Lovelace"
          autoCapitalize="words"
          autoComplete="name"
          textContentType="name"
          maxLength={MAX_DISPLAY_NAME_LENGTH}
          error={fieldErrors.display_name}
          editable={!submitting}
          testID="profile-setup-display-name-input"
        />

        <FormField
          label="Locale"
          value={locale}
          onChangeText={setLocale}
          placeholder="en"
          monospace
          helperText="Language/region tag (for example, en or en-US)."
          error={fieldErrors.locale}
          editable={!submitting}
          testID="profile-setup-locale-input"
        />

        <FormField
          label="Timezone"
          value={timezone}
          onChangeText={setTimezone}
          placeholder="UTC"
          monospace
          helperText="IANA timezone identifier (for example, UTC or Europe/Rome)."
          error={fieldErrors.timezone}
          editable={!submitting}
          testID="profile-setup-timezone-input"
        />

        <View style={styles.unitGroup}>
          <SegmentedControl
            label="Unit system"
            value={unitSystem}
            onChange={setUnitSystem}
            disabled={submitting}
            testID="profile-setup-unit-system"
            options={[
              { value: 'metric', label: 'Metric', testID: 'profile-setup-unit-metric' },
              { value: 'imperial', label: 'Imperial', testID: 'profile-setup-unit-imperial' },
            ]}
          />
          {fieldErrors.unit_system ? (
            <Text
              accessibilityRole="alert"
              style={[styles.errorText, { color: colors.dangerText }]}
            >
              {fieldErrors.unit_system}
            </Text>
          ) : null}
        </View>

        <Button
          label={submitting ? 'Saving profile...' : 'Complete setup'}
          variant="primary"
          family="wireframe"
          loading={submitting}
          disabled={submitting}
          testID="profile-setup-submit-button"
          onPress={() => void handleSubmit()}
        />

        <Button
          label="Sign out"
          variant="ghost"
          family="terminal"
          disabled={submitting}
          testID="profile-setup-signout-button"
          onPress={() => void signOutLocal()}
        />
      </ObservatoryCard>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  unitGroup: {
    gap: 6,
  },
  errorText: {
    fontFamily: FONT_FAMILIES.sansMedium,
    fontSize: 13,
    lineHeight: 18,
  },
});
