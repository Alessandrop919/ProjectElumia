import type { ProfileUpsertRequest } from '@elumia/api-client';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ErrorBanner, parseApiError } from '@/components/ErrorBanner';
import { FormField } from '@/components/FormField';
import { ScreenContainer } from '@/components/ScreenContainer';
import { useAuth } from '@/features/auth/AuthProvider';
import { getDeviceDefaults, type UnitSystem } from '@/features/auth/device-defaults';
import { apiClient, upsertMyProfile } from '@/lib/api';

const MAX_DISPLAY_NAME_LENGTH = 80;

export default function ProfileSetupScreen() {
  const { setMeProfile, signOutLocal } = useAuth();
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
      title="Set up your profile"
      subtitle="Choose how you appear in ProjectElumia and confirm your regional preferences."
      testID="profile-setup-screen"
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
        helperText="IANA timezone identifier (for example, UTC or Europe/Rome)."
        error={fieldErrors.timezone}
        editable={!submitting}
        testID="profile-setup-timezone-input"
      />

      <View style={styles.unitGroup}>
        <Text style={styles.unitLabel}>Unit system</Text>
        <View style={styles.unitOptions}>
          {(['metric', 'imperial'] as const).map((option) => {
            const selected = unitSystem === option;
            return (
              <Pressable
                key={option}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                testID={`profile-setup-unit-${option}`}
                style={[styles.unitOption, selected && styles.unitOptionSelected]}
                disabled={submitting}
                onPress={() => setUnitSystem(option)}
              >
                <Text style={[styles.unitOptionText, selected && styles.unitOptionTextSelected]}>
                  {option === 'metric' ? 'Metric' : 'Imperial'}
                </Text>
              </Pressable>
            );
          })}
        </View>
        {fieldErrors.unit_system ? (
          <Text accessibilityRole="alert" style={styles.errorText}>
            {fieldErrors.unit_system}
          </Text>
        ) : null}
      </View>

      <Pressable
        accessibilityRole="button"
        testID="profile-setup-submit-button"
        style={[styles.primaryButton, submitting && styles.buttonDisabled]}
        disabled={submitting}
        onPress={() => void handleSubmit()}
      >
        <Text style={styles.primaryButtonText}>
          {submitting ? 'Saving profile...' : 'Complete setup'}
        </Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        testID="profile-setup-signout-button"
        style={styles.secondaryButton}
        disabled={submitting}
        onPress={() => void signOutLocal()}
      >
        <Text style={styles.secondaryButtonText}>Sign out</Text>
      </Pressable>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  unitGroup: {
    gap: 6,
  },
  unitLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1E293B',
  },
  unitOptions: {
    flexDirection: 'row',
    gap: 10,
  },
  unitOption: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
  },
  unitOptionSelected: {
    borderColor: '#0F172A',
    backgroundColor: '#0F172A',
  },
  unitOptionText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1E293B',
  },
  unitOptionTextSelected: {
    color: '#FFFFFF',
  },
  errorText: {
    fontSize: 13,
    color: '#DC2626',
  },
  primaryButton: {
    backgroundColor: '#0F172A',
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
  secondaryButton: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
  },
  secondaryButtonText: {
    color: '#1E293B',
    fontSize: 16,
    fontWeight: '600',
  },
  buttonDisabled: {
    opacity: 0.6,
  },
});
