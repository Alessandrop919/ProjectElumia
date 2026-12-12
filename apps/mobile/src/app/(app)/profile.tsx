import type { MeResponse, ProfileResponse, ProfileUpsertRequest } from '@elumia/api-client';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ErrorBanner, parseApiError } from '@/components/ErrorBanner';
import { FormField } from '@/components/FormField';
import { ScreenContainer } from '@/components/ScreenContainer';
import { useAuth } from '@/features/auth/AuthProvider';
import type { UnitSystem } from '@/features/auth/device-defaults';
import { apiClient, upsertMyProfile } from '@/lib/api';

const MAX_DISPLAY_NAME_LENGTH = 80;

interface ProfileFormProps {
  savedProfile: ProfileResponse | null;
  saveSuccess: string | null;
  onSaved: (nextMe: MeResponse) => void;
  onClearSuccess: () => void;
  onSignOut: () => Promise<void>;
}

function ProfileForm({
  savedProfile,
  saveSuccess,
  onSaved,
  onClearSuccess,
  onSignOut,
}: ProfileFormProps) {
  const [displayName, setDisplayName] = useState(savedProfile?.display_name ?? '');
  const [locale, setLocale] = useState(savedProfile?.locale ?? 'en');
  const [timezone, setTimezone] = useState(savedProfile?.timezone ?? 'UTC');
  const [unitSystem, setUnitSystem] = useState<UnitSystem>(
    savedProfile?.unit_system ?? 'metric',
  );

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    const trimmedName = displayName.trim();
    if (trimmedName.length === 0) {
      setFieldErrors({ display_name: 'Display name is required.' });
      onClearSuccess();
      return;
    }
    if (trimmedName.length > MAX_DISPLAY_NAME_LENGTH) {
      setFieldErrors({
        display_name: `Display name must be ${MAX_DISPLAY_NAME_LENGTH} characters or fewer.`,
      });
      onClearSuccess();
      return;
    }

    setFieldErrors({});
    setBannerError(null);
    onClearSuccess();
    setSaving(true);

    // Omit unchanged or empty optional keys rather than passing explicit `null`.
    const body: ProfileUpsertRequest = {
      display_name: trimmedName,
    };

    const trimmedLocale = locale.trim();
    if (trimmedLocale.length > 0 && trimmedLocale !== savedProfile?.locale) {
      body.locale = trimmedLocale;
    }

    const trimmedTimezone = timezone.trim();
    if (trimmedTimezone.length > 0 && trimmedTimezone !== savedProfile?.timezone) {
      body.timezone = trimmedTimezone;
    }

    if (unitSystem !== savedProfile?.unit_system) {
      body.unit_system = unitSystem;
    }

    try {
      const result = await upsertMyProfile({
        client: apiClient,
        body,
      });

      if (result.data) {
        onSaved(result.data);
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
      setSaving(false);
    }
  };

  return (
    <>
      <ErrorBanner
        message={bannerError}
        onRetry={() => void handleSave()}
        testID="profile-error-banner"
      />

      {saveSuccess ? (
        <View style={styles.successBox} testID="profile-save-success">
          <Text style={styles.successText}>{saveSuccess}</Text>
        </View>
      ) : null}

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
        editable={!saving}
        testID="profile-display-name-input"
      />

      <FormField
        label="Locale"
        value={locale}
        onChangeText={setLocale}
        placeholder="en"
        helperText="Language/region tag (for example, en or en-US)."
        error={fieldErrors.locale}
        editable={!saving}
        testID="profile-locale-input"
      />

      <FormField
        label="Timezone"
        value={timezone}
        onChangeText={setTimezone}
        placeholder="UTC"
        helperText="IANA timezone identifier (for example, UTC or Europe/Rome)."
        error={fieldErrors.timezone}
        editable={!saving}
        testID="profile-timezone-input"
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
                testID={`profile-unit-${option}`}
                style={[styles.unitOption, selected && styles.unitOptionSelected]}
                disabled={saving}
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
        testID="profile-save-button"
        style={[styles.primaryButton, saving && styles.buttonDisabled]}
        disabled={saving}
        onPress={() => void handleSave()}
      >
        <Text style={styles.primaryButtonText}>{saving ? 'Saving...' : 'Save changes'}</Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        testID="profile-signout-button"
        style={styles.secondaryButton}
        disabled={saving}
        onPress={() => void onSignOut()}
      >
        <Text style={styles.secondaryButtonText}>Sign out</Text>
      </Pressable>
    </>
  );
}

export default function ProfileScreen() {
  const { me, session, setMeProfile, signOutLocal } = useAuth();
  const savedProfile = me?.profile ?? null;
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);

  const handleSaved = (nextMe: MeResponse) => {
    setMeProfile(nextMe);
    setSaveSuccess('Profile updated.');
  };

  return (
    <ScreenContainer
      title="Account profile"
      subtitle="Manage your display name and preferences."
      testID="profile-screen"
    >
      {session?.user?.email ? (
        <View style={styles.emailBox}>
          <Text style={styles.emailLabel}>Signed in as</Text>
          <Text testID="profile-email" style={styles.emailValue}>
            {session.user.email}
          </Text>
        </View>
      ) : null}

      <ProfileForm
        key={savedProfile?.updated_at ?? 'initial'}
        savedProfile={savedProfile}
        saveSuccess={saveSuccess}
        onSaved={handleSaved}
        onClearSuccess={() => setSaveSuccess(null)}
        onSignOut={signOutLocal}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  emailBox: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 8,
    padding: 12,
    gap: 4,
  },
  emailLabel: {
    fontSize: 12,
    color: '#64748B',
  },
  emailValue: {
    fontSize: 14,
    fontWeight: '600',
    color: '#0F172A',
  },
  successBox: {
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    borderRadius: 8,
    padding: 12,
  },
  successText: {
    fontSize: 14,
    color: '#166534',
  },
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
