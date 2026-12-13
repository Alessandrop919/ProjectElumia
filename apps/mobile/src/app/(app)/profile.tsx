import type { MeResponse, ProfileResponse, ProfileUpsertRequest } from '@elumia/api-client';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ErrorBanner, parseApiError } from '@/components/ErrorBanner';
import { FormField } from '@/components/FormField';
import { ScreenContainer } from '@/components/ScreenContainer';
import { UserAvatar } from '@/components/UserAvatar';
import { useAuth } from '@/features/auth/AuthProvider';
import type { UnitSystem } from '@/features/auth/device-defaults';
import {
  buildDiceBearAvatarUrl,
  DEFAULT_DICEBEAR_STYLE,
  DICEBEAR_STYLES,
  type DiceBearStyle,
  generateClientAvatarSeed,
  parseDiceBearAvatarUrl,
} from '@/features/profile/avatar';
import { useTheme } from '@/features/theme/ThemeProvider';
import {
  ACCENT_COLOR_PRESETS,
  type AccentColor,
  DEFAULT_ACCENT_COLOR,
  DEFAULT_THEME_MODE,
  resolveThemeColors,
  THEME_MODES,
  type ThemeMode,
} from '@/features/theme/tokens';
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
  const { colors, resolvedScheme, previewAppearance } = useTheme();
  const parsedAvatar = parseDiceBearAvatarUrl(savedProfile?.avatar_url);

  const [displayName, setDisplayName] = useState(savedProfile?.display_name ?? '');
  const [locale, setLocale] = useState(savedProfile?.locale ?? 'en');
  const [timezone, setTimezone] = useState(savedProfile?.timezone ?? 'UTC');
  const [unitSystem, setUnitSystem] = useState<UnitSystem>(
    savedProfile?.unit_system ?? 'metric',
  );
  const [avatarStyle, setAvatarStyle] = useState<DiceBearStyle>(
    parsedAvatar?.style ?? DEFAULT_DICEBEAR_STYLE,
  );
  const [avatarSeed, setAvatarSeed] = useState<string>(
    () => parsedAvatar?.seed ?? generateClientAvatarSeed(),
  );
  const [avatarTouched, setAvatarTouched] = useState(false);
  const [themeMode, setThemeMode] = useState<ThemeMode>(
    savedProfile?.theme_mode ?? DEFAULT_THEME_MODE,
  );
  const [accentColor, setAccentColor] = useState<AccentColor>(
    savedProfile?.accent_color ?? DEFAULT_ACCENT_COLOR,
  );

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const currentAvatarUrl = buildDiceBearAvatarUrl(avatarStyle, avatarSeed);

  const handleSelectAvatarStyle = (nextStyle: DiceBearStyle) => {
    setAvatarStyle(nextStyle);
    setAvatarTouched(true);
  };

  const handleRegenerateAvatar = () => {
    setAvatarSeed(generateClientAvatarSeed());
    setAvatarTouched(true);
  };

  const handleSelectThemeMode = (nextMode: ThemeMode) => {
    setThemeMode(nextMode);
    previewAppearance({ themeMode: nextMode, accentColor });
  };

  const handleSelectAccentColor = (nextAccent: AccentColor) => {
    setAccentColor(nextAccent);
    previewAppearance({ themeMode, accentColor: nextAccent });
  };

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

    if ((parsedAvatar !== null || avatarTouched) && currentAvatarUrl !== savedProfile?.avatar_url) {
      body.avatar_url = currentAvatarUrl;
    }

    if (themeMode !== (savedProfile?.theme_mode ?? DEFAULT_THEME_MODE)) {
      body.theme_mode = themeMode;
    }

    if (accentColor !== (savedProfile?.accent_color ?? DEFAULT_ACCENT_COLOR)) {
      body.accent_color = accentColor;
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
        <View
          style={[
            styles.successBox,
            {
              backgroundColor: colors.successBg,
              borderColor: colors.successBorder,
            },
          ]}
          testID="profile-save-success"
        >
          <Text style={[styles.successText, { color: colors.successText }]}>{saveSuccess}</Text>
        </View>
      ) : null}

      <View
        style={[
          styles.sectionBox,
          {
            backgroundColor: colors.surfaceMuted,
            borderColor: colors.borderSubtle,
          },
        ]}
      >
        <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Avatar studio</Text>
        <View style={styles.avatarPreviewRow}>
          <UserAvatar
            avatarUrl={currentAvatarUrl}
            displayName={displayName}
            size={80}
            testID="profile-avatar-preview"
          />
          <View style={styles.avatarPreviewActions}>
            <Text style={[styles.sectionCaption, { color: colors.textSecondary }]}>
              Choose an illustrated avatar style or generate a new look.
            </Text>
            <Pressable
              accessibilityRole="button"
              testID="profile-avatar-regenerate"
              style={[
                styles.regenerateButton,
                {
                  borderColor: colors.border,
                  backgroundColor: colors.surface,
                },
                saving && styles.buttonDisabled,
              ]}
              disabled={saving}
              onPress={handleRegenerateAvatar}
            >
              <Text style={[styles.regenerateButtonText, { color: colors.textPrimary }]}>
                Regenerate
              </Text>
            </Pressable>
          </View>
        </View>

        <View accessibilityRole="radiogroup" style={styles.chipGrid}>
          {DICEBEAR_STYLES.map((styleOption) => {
            const selected = avatarStyle === styleOption.id;
            return (
              <Pressable
                key={styleOption.id}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                testID={`profile-avatar-style-${styleOption.id}`}
                style={[
                  styles.chipOption,
                  {
                    borderColor: colors.border,
                    backgroundColor: colors.surface,
                  },
                  selected && {
                    borderColor: colors.primary,
                    backgroundColor: colors.primary,
                  },
                ]}
                disabled={saving}
                onPress={() => handleSelectAvatarStyle(styleOption.id)}
              >
                <Text
                  style={[
                    styles.chipOptionText,
                    { color: colors.textPrimary },
                    selected && { color: colors.onPrimary },
                  ]}
                >
                  {styleOption.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
        {fieldErrors.avatar_url ? (
          <Text accessibilityRole="alert" style={[styles.errorText, { color: colors.danger }]}>
            {fieldErrors.avatar_url}
          </Text>
        ) : null}
      </View>

      <View
        style={[
          styles.sectionBox,
          {
            backgroundColor: colors.surfaceMuted,
            borderColor: colors.borderSubtle,
          },
        ]}
      >
        <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Appearance</Text>

        <View style={styles.fieldGroup}>
          <Text style={[styles.groupLabel, { color: colors.textSecondary }]}>Theme mode</Text>
          <View accessibilityRole="radiogroup" style={styles.segmentedRow}>
            {THEME_MODES.map((modeOption) => {
              const selected = themeMode === modeOption.id;
              return (
                <Pressable
                  key={modeOption.id}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  testID={`profile-theme-mode-${modeOption.id}`}
                  style={[
                    styles.segmentedOption,
                    {
                      borderColor: colors.border,
                      backgroundColor: colors.surface,
                    },
                    selected && {
                      borderColor: colors.primary,
                      backgroundColor: colors.primary,
                    },
                  ]}
                  disabled={saving}
                  onPress={() => handleSelectThemeMode(modeOption.id)}
                >
                  <Text
                    style={[
                      styles.segmentedOptionText,
                      { color: colors.textPrimary },
                      selected && { color: colors.onPrimary },
                    ]}
                  >
                    {modeOption.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {fieldErrors.theme_mode ? (
            <Text accessibilityRole="alert" style={[styles.errorText, { color: colors.danger }]}>
              {fieldErrors.theme_mode}
            </Text>
          ) : null}
        </View>

        <View style={styles.fieldGroup}>
          <Text style={[styles.groupLabel, { color: colors.textSecondary }]}>Accent color</Text>
          <View accessibilityRole="radiogroup" style={styles.chipGrid}>
            {ACCENT_COLOR_PRESETS.map((preset) => {
              const selected = accentColor === preset.id;
              const swatchColor = resolveThemeColors(resolvedScheme, preset.id).primary;
              return (
                <Pressable
                  key={preset.id}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  testID={`profile-accent-${preset.id}`}
                  style={[
                    styles.accentOption,
                    {
                      borderColor: colors.border,
                      backgroundColor: colors.surface,
                    },
                    selected && {
                      borderColor: colors.primary,
                      backgroundColor: colors.accentSoftBg,
                    },
                  ]}
                  disabled={saving}
                  onPress={() => handleSelectAccentColor(preset.id)}
                >
                  <View style={[styles.swatchDot, { backgroundColor: swatchColor }]} />
                  <Text
                    style={[
                      styles.chipOptionText,
                      { color: selected ? colors.accentSoftText : colors.textPrimary },
                    ]}
                  >
                    {preset.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {fieldErrors.accent_color ? (
            <Text accessibilityRole="alert" style={[styles.errorText, { color: colors.danger }]}>
              {fieldErrors.accent_color}
            </Text>
          ) : null}
        </View>
      </View>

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

      <View style={styles.fieldGroup}>
        <Text style={[styles.unitLabel, { color: colors.textPrimary }]}>Unit system</Text>
        <View accessibilityRole="radiogroup" style={styles.segmentedRow}>
          {(['metric', 'imperial'] as const).map((option) => {
            const selected = unitSystem === option;
            return (
              <Pressable
                key={option}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                testID={`profile-unit-${option}`}
                style={[
                  styles.segmentedOption,
                  {
                    borderColor: colors.border,
                    backgroundColor: colors.surface,
                  },
                  selected && {
                    borderColor: colors.primary,
                    backgroundColor: colors.primary,
                  },
                ]}
                disabled={saving}
                onPress={() => setUnitSystem(option)}
              >
                <Text
                  style={[
                    styles.segmentedOptionText,
                    { color: colors.textPrimary },
                    selected && { color: colors.onPrimary },
                  ]}
                >
                  {option === 'metric' ? 'Metric' : 'Imperial'}
                </Text>
              </Pressable>
            );
          })}
        </View>
        {fieldErrors.unit_system ? (
          <Text accessibilityRole="alert" style={[styles.errorText, { color: colors.danger }]}>
            {fieldErrors.unit_system}
          </Text>
        ) : null}
      </View>

      <Pressable
        accessibilityRole="button"
        testID="profile-save-button"
        style={[
          styles.primaryButton,
          { backgroundColor: colors.primary },
          saving && styles.buttonDisabled,
        ]}
        disabled={saving}
        onPress={() => void handleSave()}
      >
        <Text style={[styles.primaryButtonText, { color: colors.onPrimary }]}>
          {saving ? 'Saving...' : 'Save changes'}
        </Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        testID="profile-signout-button"
        style={[
          styles.secondaryButton,
          {
            borderColor: colors.border,
            backgroundColor: colors.surface,
          },
        ]}
        disabled={saving}
        onPress={() => void onSignOut()}
      >
        <Text style={[styles.secondaryButtonText, { color: colors.textPrimary }]}>Sign out</Text>
      </Pressable>
    </>
  );
}

export default function ProfileScreen() {
  const { me, session, setMeProfile, signOutLocal } = useAuth();
  const { colors, commitAppearance } = useTheme();
  const savedProfile = me?.profile ?? null;
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);

  const handleSaved = (nextMe: MeResponse) => {
    setMeProfile(nextMe);
    if (nextMe.profile) {
      commitAppearance({
        themeMode: nextMe.profile.theme_mode,
        accentColor: nextMe.profile.accent_color,
      });
    }
    setSaveSuccess('Profile updated.');
  };

  return (
    <ScreenContainer
      title="Account profile"
      subtitle="Manage your avatar, appearance, and account preferences."
      testID="profile-screen"
    >
      {session?.user?.email ? (
        <View
          style={[
            styles.emailBox,
            {
              backgroundColor: colors.surfaceMuted,
              borderColor: colors.borderSubtle,
            },
          ]}
        >
          <Text style={[styles.emailLabel, { color: colors.textSecondary }]}>Signed in as</Text>
          <Text testID="profile-email" style={[styles.emailValue, { color: colors.textPrimary }]}>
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
    borderWidth: 1,
    borderRadius: 8,
    padding: 12,
    gap: 4,
  },
  emailLabel: {
    fontSize: 12,
  },
  emailValue: {
    fontSize: 14,
    fontWeight: '600',
  },
  successBox: {
    borderWidth: 1,
    borderRadius: 8,
    padding: 12,
  },
  successText: {
    fontSize: 14,
  },
  sectionBox: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 14,
    gap: 12,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '600',
  },
  sectionCaption: {
    fontSize: 13,
    lineHeight: 18,
  },
  avatarPreviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  avatarPreviewActions: {
    flex: 1,
    gap: 8,
  },
  regenerateButton: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  regenerateButtonText: {
    fontSize: 13,
    fontWeight: '600',
  },
  chipGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chipOption: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  chipOptionText: {
    fontSize: 13,
    fontWeight: '600',
  },
  accentOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  swatchDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  fieldGroup: {
    gap: 6,
  },
  groupLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  unitLabel: {
    fontSize: 14,
    fontWeight: '600',
  },
  segmentedRow: {
    flexDirection: 'row',
    gap: 10,
  },
  segmentedOption: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: 'center',
  },
  segmentedOptionText: {
    fontSize: 14,
    fontWeight: '600',
  },
  errorText: {
    fontSize: 13,
  },
  primaryButton: {
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
  },
  primaryButtonText: {
    fontSize: 16,
    fontWeight: '600',
  },
  secondaryButton: {
    borderWidth: 1,
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
  },
  secondaryButtonText: {
    fontSize: 16,
    fontWeight: '600',
  },
  buttonDisabled: {
    opacity: 0.6,
  },
});
