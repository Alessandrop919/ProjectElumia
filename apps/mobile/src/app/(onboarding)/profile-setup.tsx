import type { ProfileUpsertRequest } from '@elumia/api-client';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/features/auth/AuthProvider';
import { AuthScreen } from '@/features/auth/AuthScreen';
import { getDeviceDefaults, type UnitSystem } from '@/features/auth/device-defaults';
import { FieldGroup } from '@/features/profile/FieldGroup';
import {
  LOCALE_OPTIONS,
  TIMEZONE_OPTIONS,
  withCurrentOption,
} from '@/features/profile/preferences';
import { useTheme } from '@/features/theme/ThemeProvider';
import { apiClient, upsertMyProfile } from '@/lib/api';
import { parseApiError } from '@/lib/api-error';
import { Button } from '@/ui/primitives/Button';
import { Icon } from '@/ui/primitives/Icon';
import { LoadError } from '@/ui/primitives/LoadError';
import { SegmentedControl, type SegmentOptions } from '@/ui/primitives/SegmentedControl';
import { SelectField } from '@/ui/primitives/SelectField';
import { TextField } from '@/ui/primitives/TextField';
import { SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

const MAX_DISPLAY_NAME_LENGTH = 80;

const UNIT_OPTIONS: SegmentOptions<UnitSystem> = [
  { value: 'metric', label: 'Metric' },
  { value: 'imperial', label: 'Imperial' },
];

export default function ProfileSetupScreen() {
  const { setMeProfile, signOutLocal } = useAuth();
  const { palette } = useTheme().firstLight;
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
      locale,
      timezone,
      unit_system: unitSystem,
    };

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
    <AuthScreen
      title="Set up your profile"
      sentence="Set your name, region, and units."
      testID="profile-setup-screen"
    >
      <TextField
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

      <SelectField
        label="Locale"
        value={locale}
        options={withCurrentOption(LOCALE_OPTIONS, initialDefaults.locale)}
        onChange={setLocale}
        helperText="Country and language preference."
        error={fieldErrors.locale}
        disabled={submitting}
        testID="profile-setup-locale-input"
      />

      <SelectField
        label="Timezone"
        value={timezone}
        options={withCurrentOption(TIMEZONE_OPTIONS, initialDefaults.timezone)}
        onChange={setTimezone}
        helperText="Used for your weekly summary."
        error={fieldErrors.timezone}
        disabled={submitting}
        testID="profile-setup-timezone-input"
      />

      <FieldGroup label="Unit system" error={fieldErrors.unit_system}>
        <View style={styles.caption}>
          <Icon name="volume" size={16} color={palette.inkSecondary} />
          <Text style={[TYPE_ROLES.caption, styles.shrink, { color: palette.inkSecondary }]}>
            Unit system
          </Text>
        </View>
        <SegmentedControl
          testID="profile-setup-unit"
          label="Unit system"
          options={UNIT_OPTIONS}
          value={unitSystem}
          onChange={setUnitSystem}
          disabled={submitting}
        />
      </FieldGroup>

      <LoadError
        message={bannerError}
        onRetry={() => void handleSubmit()}
        testID="profile-setup-error-banner"
      />

      <Button
        label="Complete setup"
        icon="check"
        loading={submitting}
        style={styles.main}
        testID="profile-setup-submit-button"
        onPress={() => void handleSubmit()}
      />

      <Button
        label="Sign out"
        variant="ghost"
        disabled={submitting}
        testID="profile-setup-signout-button"
        onPress={() => void signOutLocal()}
      />
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  caption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  shrink: {
    flexShrink: 1,
  },
  main: {
    marginTop: SPACING.sm,
  },
});
