import type { MeResponse, ProfileResponse, ProfileUpsertRequest } from '@elumia/api-client';
import { type Href, usePathname, useRouter, useSegments } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { ElumiaLogo } from '@/components/ElumiaLogo';
import { ErrorBanner, parseApiError } from '@/components/ErrorBanner';
import { FormField } from '@/components/FormField';
import { ObservatoryCard } from '@/components/ObservatoryCard';
import { ScreenContainer } from '@/components/ScreenContainer';
import { SegmentedControl } from '@/components/SegmentedControl';
import { SelectField } from '@/components/SelectField';
import { TelemetryTag } from '@/components/TelemetryTag';
import { UserAvatar } from '@/components/UserAvatar';
import { useAuth } from '@/features/auth/AuthProvider';
import type { UnitSystem } from '@/features/auth/device-defaults';
import {
  buildDiceBearAvatarUrl,
  DEFAULT_DICEBEAR_STYLE,
  type DiceBearStyle,
  generateClientAvatarSeed,
  isStudioDiceBearStyle,
  parseDiceBearAvatarUrl,
  STUDIO_DICEBEAR_STYLES,
} from '@/features/profile/avatar';
import {
  LOCALE_OPTIONS,
  TIMEZONE_OPTIONS,
  withCurrentOption,
} from '@/features/profile/preferences';
import { parseTarget, STEP_TARGET, WORKOUT_TARGET } from '@/features/profile/targets';
import { useDraft } from '@/features/profile/useDraft';
import type { CachedAppearance } from '@/features/theme/appearance-storage';
import { useTheme } from '@/features/theme/ThemeProvider';
import {
  DARK_THEMES,
  type DarkThemeId,
  DEFAULT_DARK_THEME,
  DEFAULT_LIGHT_THEME,
  DEFAULT_THEME_MODE,
  FONT_FAMILIES,
  getSpaceThemeMeta,
  LIGHT_THEMES,
  type LightThemeId,
  type SpaceThemeMeta,
  TABULAR_NUMS,
  THEME_MODES,
  type ThemeMode,
} from '@/features/theme/tokens';
import { apiClient, upsertMyProfile } from '@/lib/api';

const MAX_DISPLAY_NAME_LENGTH = 80;

interface ThemeOptionCardProps {
  theme: SpaceThemeMeta;
  selected: boolean;
  disabled: boolean;
  testID: string;
  onPress: () => void;
}

function ThemeOptionCard({
  theme,
  selected,
  disabled,
  testID,
  onPress,
}: ThemeOptionCardProps) {
  const { colors, resolvedScheme } = useTheme();
  const isDark = resolvedScheme === 'dark';
  const titleColor = selected ? (isDark ? colors.brandAmber : colors.inkPrimary) : colors.inkPrimary;

  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={`${theme.name}: ${theme.reference}`}
      accessibilityState={{ selected, disabled }}
      testID={testID}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.themeOption,
        {
          borderColor: selected ? colors.brandAmber : colors.hairline,
          backgroundColor: selected ? colors.brandAmberTint : colors.surface,
        },
        pressed && !disabled && !selected && {
          backgroundColor: colors.elevated,
        },
        disabled && styles.buttonDisabled,
      ]}
    >
      <View
        style={[
          styles.themeSwatchPreview,
          {
            backgroundColor: theme.colors.void,
            borderColor: theme.colors.borderStrong,
          },
        ]}
      >
        <View style={[styles.themeSwatchBar, { backgroundColor: theme.colors.brandAmber }]} />
        <View style={[styles.themeSwatchBar, { backgroundColor: theme.colors.accentPrimary }]} />
      </View>

      <View style={styles.themeMeta}>
        <Text style={[styles.themeName, { color: titleColor }]} numberOfLines={1}>
          {theme.name}
        </Text>
        <Text style={[styles.themeReference, { color: colors.inkMuted }]} numberOfLines={1}>
          {theme.reference}
        </Text>
      </View>

      {selected ? (
        <View
          testID={`${testID}-active-dot`}
          style={[styles.activeThemeDot, { backgroundColor: colors.brandAmber }]}
        />
      ) : null}
    </Pressable>
  );
}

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
  const { colors, resolvedScheme, activeThemeId, previewAppearance } = useTheme();
  const isDark = resolvedScheme === 'dark';
  const parsedAvatar = parseDiceBearAvatarUrl(savedProfile?.avatar_url);
  const segments: string[] = useSegments();
  const pathname = usePathname();
  const router = useRouter();

  const [displayName, setDisplayName] = useDraft(savedProfile?.display_name ?? '');
  const [locale, setLocale] = useDraft(savedProfile?.locale ?? 'en');
  const [timezone, setTimezone] = useDraft(savedProfile?.timezone ?? 'UTC');
  const [unitSystem, setUnitSystem] = useDraft<UnitSystem>(savedProfile?.unit_system ?? 'metric');
  const savedWorkoutTarget = savedProfile?.weekly_workout_target ?? WORKOUT_TARGET.fallback;
  const savedStepTarget = savedProfile?.daily_step_target ?? STEP_TARGET.fallback;
  const [workoutTarget, setWorkoutTarget] = useDraft(String(savedWorkoutTarget));
  const [stepTarget, setStepTarget] = useDraft(String(savedStepTarget));
  const [avatarStyle, setAvatarStyle] = useDraft<DiceBearStyle>(
    parsedAvatar?.style ?? DEFAULT_DICEBEAR_STYLE,
  );
  const [fallbackAvatarSeed] = useState(generateClientAvatarSeed);
  const [avatarSeed, setAvatarSeed] = useDraft(parsedAvatar?.seed ?? fallbackAvatarSeed);
  const [avatarTouched, setAvatarTouched] = useState(false);
  const [themeMode, setThemeMode, resetThemeMode] = useDraft<ThemeMode>(
    savedProfile?.theme_mode ?? DEFAULT_THEME_MODE,
  );
  const [darkTheme, setDarkTheme, resetDarkTheme] = useDraft<DarkThemeId>(
    savedProfile?.dark_theme ?? DEFAULT_DARK_THEME,
  );
  const [lightTheme, setLightTheme, resetLightTheme] = useDraft<LightThemeId>(
    savedProfile?.light_theme ?? DEFAULT_LIGHT_THEME,
  );

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const savedAppearanceRef = useRef<CachedAppearance>({
    themeMode: savedProfile?.theme_mode ?? DEFAULT_THEME_MODE,
    darkTheme: savedProfile?.dark_theme ?? DEFAULT_DARK_THEME,
    lightTheme: savedProfile?.light_theme ?? DEFAULT_LIGHT_THEME,
  });
  const hasUnsavedThemePreviewRef = useRef(false);
  const isSigningOutRef = useRef(false);
  const wasOnProfileRef = useRef(false);

  useEffect(() => {
    savedAppearanceRef.current = {
      themeMode: savedProfile?.theme_mode ?? DEFAULT_THEME_MODE,
      darkTheme: savedProfile?.dark_theme ?? DEFAULT_DARK_THEME,
      lightTheme: savedProfile?.light_theme ?? DEFAULT_LIGHT_THEME,
    };
  }, [savedProfile?.dark_theme, savedProfile?.light_theme, savedProfile?.theme_mode]);

  const revertUnsavedPreview = useCallback(() => {
    if (!hasUnsavedThemePreviewRef.current || isSigningOutRef.current) {
      return;
    }
    hasUnsavedThemePreviewRef.current = false;
    resetThemeMode();
    resetDarkTheme();
    resetLightTheme();
    previewAppearance(savedAppearanceRef.current);
  }, [previewAppearance, resetDarkTheme, resetLightTheme, resetThemeMode]);

  const isProfileRoute =
    pathname === '/profile' ||
    pathname === '/(app)/profile' ||
    (segments[0] === '(app)' && segments[1] === 'profile');

  useEffect(() => {
    if (isProfileRoute) {
      wasOnProfileRef.current = true;
      return;
    }
    if (wasOnProfileRef.current) {
      wasOnProfileRef.current = false;
      revertUnsavedPreview();
    }
  }, [isProfileRoute, revertUnsavedPreview]);

  useEffect(() => {
    return () => {
      revertUnsavedPreview();
    };
  }, [revertUnsavedPreview]);

  const currentAvatarUrl = buildDiceBearAvatarUrl(avatarStyle, avatarSeed);
  const activeThemeMeta = getSpaceThemeMeta(activeThemeId);

  const handleSelectAvatarStyle = (nextStyle: DiceBearStyle) => {
    setAvatarStyle(nextStyle);
    setAvatarTouched(true);
  };

  const handleRegenerateAvatar = () => {
    if (!isStudioDiceBearStyle(avatarStyle)) {
      setAvatarStyle(DEFAULT_DICEBEAR_STYLE);
    }
    setAvatarSeed(generateClientAvatarSeed());
    setAvatarTouched(true);
  };

  const handleSelectThemeMode = (nextMode: ThemeMode) => {
    setThemeMode(nextMode);
    hasUnsavedThemePreviewRef.current = true;
    previewAppearance({ themeMode: nextMode, darkTheme, lightTheme });
  };

  const handleSelectDarkTheme = (nextDark: DarkThemeId) => {
    setDarkTheme(nextDark);
    hasUnsavedThemePreviewRef.current = true;
    previewAppearance({ themeMode, darkTheme: nextDark, lightTheme });
  };

  const handleSelectLightTheme = (nextLight: LightThemeId) => {
    setLightTheme(nextLight);
    hasUnsavedThemePreviewRef.current = true;
    previewAppearance({ themeMode, darkTheme, lightTheme: nextLight });
  };

  const handleSave = async () => {
    const trimmedName = displayName.trim();
    const nextWorkoutTarget = parseTarget(workoutTarget, WORKOUT_TARGET);
    const nextStepTarget = parseTarget(stepTarget, STEP_TARGET);
    const errors: Record<string, string> = {};
    if (trimmedName.length === 0) {
      errors.display_name = 'Display name is required.';
    } else if (trimmedName.length > MAX_DISPLAY_NAME_LENGTH) {
      errors.display_name = `Display name must be ${MAX_DISPLAY_NAME_LENGTH} characters or fewer.`;
    }
    if (nextWorkoutTarget === null) {
      errors.weekly_workout_target = WORKOUT_TARGET.errorText;
    }
    if (nextStepTarget === null) {
      errors.daily_step_target = STEP_TARGET.errorText;
    }
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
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

    if (nextWorkoutTarget !== null && nextWorkoutTarget !== savedWorkoutTarget) {
      body.weekly_workout_target = nextWorkoutTarget;
    }

    if (nextStepTarget !== null && nextStepTarget !== savedStepTarget) {
      body.daily_step_target = nextStepTarget;
    }

    if ((parsedAvatar !== null || avatarTouched) && currentAvatarUrl !== savedProfile?.avatar_url) {
      body.avatar_url = currentAvatarUrl;
    }

    if (themeMode !== (savedProfile?.theme_mode ?? DEFAULT_THEME_MODE)) {
      body.theme_mode = themeMode;
    }

    if (darkTheme !== (savedProfile?.dark_theme ?? DEFAULT_DARK_THEME)) {
      body.dark_theme = darkTheme;
    }

    if (lightTheme !== (savedProfile?.light_theme ?? DEFAULT_LIGHT_THEME)) {
      body.light_theme = lightTheme;
    }

    try {
      const result = await upsertMyProfile({
        client: apiClient,
        body,
      });

      if (result.data) {
        hasUnsavedThemePreviewRef.current = false;
        onSaved(result.data);
        return;
      }

      if (result.response?.status === 401) {
        hasUnsavedThemePreviewRef.current = false;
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

  const handleSignOutPress = () => {
    isSigningOutRef.current = true;
    hasUnsavedThemePreviewRef.current = false;
    void onSignOut();
  };

  const showDarkThemes = resolvedScheme === 'dark';
  const showLightThemes = resolvedScheme === 'light';
  const localeOptions = withCurrentOption(LOCALE_OPTIONS, locale);
  const timezoneOptions = withCurrentOption(TIMEZONE_OPTIONS, timezone);

  return (
    <>
      <ObservatoryCard
        code="SEC.01 // AVATAR STUDIO"
        telemetry="DICEBEAR 9.X"
        testID="profile-avatar-card"
      >
        <View style={styles.avatarPreviewRow}>
          <UserAvatar
            avatarUrl={currentAvatarUrl}
            displayName={displayName}
            size={80}
            testID="profile-avatar-preview"
          />
          <View style={styles.avatarPreviewActions}>
            <Text style={[styles.sectionCaption, { color: colors.inkSecondary }]}>
              Choose an illustrated avatar style or generate a new look.
            </Text>
            <Button
              label="Regenerate"
              variant="secondary"
              family="wireframe"
              size="sm"
              disabled={saving}
              onPress={handleRegenerateAvatar}
              testID="profile-avatar-regenerate"
              style={styles.selfStartButton}
            />
          </View>
        </View>

        <View accessibilityRole="radiogroup" style={styles.chipGrid}>
          {STUDIO_DICEBEAR_STYLES.map((styleOption) => {
            const selected = avatarStyle === styleOption.id;
            const selectedColor = isDark ? colors.brandAmber : colors.inkPrimary;
            return (
              <Pressable
                key={styleOption.id}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                testID={`profile-avatar-style-${styleOption.id}`}
                style={({ pressed }) => [
                  styles.chipOption,
                  {
                    borderColor: selected ? colors.brandAmber : colors.hairline,
                    backgroundColor: selected ? colors.brandAmberTint : colors.surface,
                  },
                  pressed && !saving && !selected && { backgroundColor: colors.elevated },
                ]}
                disabled={saving}
                onPress={() => handleSelectAvatarStyle(styleOption.id)}
              >
                <Text
                  style={[
                    styles.chipOptionText,
                    { color: selected ? selectedColor : colors.inkSecondary },
                  ]}
                >
                  {styleOption.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {fieldErrors.avatar_url ? (
          <Text accessibilityRole="alert" style={[styles.errorText, { color: colors.dangerText }]}>
            {fieldErrors.avatar_url}
          </Text>
        ) : null}
      </ObservatoryCard>

      <ObservatoryCard
        code="SEC.02 // SPACE THEME"
        telemetry={activeThemeMeta.name.toUpperCase()}
        testID="profile-theme-card"
      >
        <View style={styles.fieldGroup}>
          <SegmentedControl
            label="Theme mode"
            value={themeMode}
            onChange={handleSelectThemeMode}
            disabled={saving}
            testID="profile-theme-mode"
            options={THEME_MODES.map((modeOption) => ({
              value: modeOption.id,
              label: modeOption.label,
              testID: `profile-theme-mode-${modeOption.id}`,
            }))}
          />
          {fieldErrors.theme_mode ? (
            <Text
              accessibilityRole="alert"
              style={[styles.errorText, { color: colors.dangerText }]}
            >
              {fieldErrors.theme_mode}
            </Text>
          ) : null}
        </View>

        {showDarkThemes ? (
          <View style={styles.fieldGroup} testID="profile-dark-theme-group">
            <Text style={[styles.groupLabel, { color: colors.inkSecondary }]}>
              Dark observatory
            </Text>
            <View
              accessibilityRole="radiogroup"
              accessibilityLabel="Dark observatory theme"
              style={styles.themeList}
            >
              {DARK_THEMES.map((theme) => (
                <ThemeOptionCard
                  key={theme.id}
                  theme={theme}
                  selected={darkTheme === theme.id}
                  disabled={saving}
                  testID={`profile-dark-theme-${theme.id}`}
                  onPress={() => handleSelectDarkTheme(theme.id)}
                />
              ))}
            </View>
            {fieldErrors.dark_theme ? (
              <Text
                accessibilityRole="alert"
                style={[styles.errorText, { color: colors.dangerText }]}
              >
                {fieldErrors.dark_theme}
              </Text>
            ) : null}
          </View>
        ) : null}

        {showLightThemes ? (
          <View style={styles.fieldGroup} testID="profile-light-theme-group">
            <Text style={[styles.groupLabel, { color: colors.inkSecondary }]}>
              Daylight ephemeris
            </Text>
            <View
              accessibilityRole="radiogroup"
              accessibilityLabel="Daylight ephemeris theme"
              style={styles.themeList}
            >
              {LIGHT_THEMES.map((theme) => (
                <ThemeOptionCard
                  key={theme.id}
                  theme={theme}
                  selected={lightTheme === theme.id}
                  disabled={saving}
                  testID={`profile-light-theme-${theme.id}`}
                  onPress={() => handleSelectLightTheme(theme.id)}
                />
              ))}
            </View>
            {fieldErrors.light_theme ? (
              <Text
                accessibilityRole="alert"
                style={[styles.errorText, { color: colors.dangerText }]}
              >
                {fieldErrors.light_theme}
              </Text>
            ) : null}
          </View>
        ) : null}
      </ObservatoryCard>

      <ObservatoryCard
        code="SEC.03 // PREFERENCES"
        telemetry="ACCOUNT"
        testID="profile-preferences-card"
      >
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

        <SelectField
          label="Locale"
          value={locale}
          options={localeOptions}
          searchable
          onChange={setLocale}
          helperText="Country and language preference."
          error={fieldErrors.locale}
          disabled={saving}
          testID="profile-locale-input"
        />

        <SelectField
          label="Timezone"
          value={timezone}
          options={timezoneOptions}
          searchable
          onChange={setTimezone}
          helperText="Used for your weekly summary."
          error={fieldErrors.timezone}
          disabled={saving}
          testID="profile-timezone-input"
        />

        <View style={styles.fieldGroup}>
          <SegmentedControl
            label="Unit system"
            value={unitSystem}
            onChange={setUnitSystem}
            disabled={saving}
            testID="profile-unit-system"
            options={[
              { value: 'metric', label: 'Metric', testID: 'profile-unit-metric' },
              { value: 'imperial', label: 'Imperial', testID: 'profile-unit-imperial' },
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

        <FormField
          label="Weekly workout target"
          value={workoutTarget}
          onChangeText={setWorkoutTarget}
          monospace
          keyboardType="number-pad"
          helperText={WORKOUT_TARGET.helperText}
          error={fieldErrors.weekly_workout_target}
          editable={!saving}
          testID="profile-workout-target-input"
        />

        <FormField
          label="Daily step target"
          value={stepTarget}
          onChangeText={setStepTarget}
          monospace
          keyboardType="number-pad"
          helperText={STEP_TARGET.helperText}
          error={fieldErrors.daily_step_target}
          editable={!saving}
          testID="profile-step-target-input"
        />
      </ObservatoryCard>

      <ObservatoryCard
        code="SEC.04 // INTEGRATIONS"
        telemetry="DATA"
        testID="profile-integrations-card"
      >
        <Text style={[styles.sectionCaption, { color: colors.inkSecondary }]}>
          Import workouts from other apps.
        </Text>
        <Button
          label="Integrations"
          variant="secondary"
          family="wireframe"
          size="sm"
          disabled={saving}
          onPress={() => router.push('/(app)/profile/integrations' as Href)}
          testID="profile-integrations-button"
          style={styles.selfStartButton}
        />
      </ObservatoryCard>

      <View style={styles.actionsGroup}>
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
                backgroundColor: colors.brandAmberTint,
                borderColor: colors.hairline,
                borderLeftColor: colors.brandAmber,
              },
            ]}
            testID="profile-save-success"
          >
            <TelemetryTag label="status" value="saved" tone="amber" />
            <Text style={[styles.successText, { color: colors.inkPrimary }]}>{saveSuccess}</Text>
          </View>
        ) : null}

        <Button
          label={saving ? 'Saving...' : 'Save changes'}
          variant="primary"
          family="wireframe"
          loading={saving}
          disabled={saving}
          testID="profile-save-button"
          onPress={() => void handleSave()}
        />

        <Button
          label="Sign out"
          variant="ghost"
          family="terminal"
          disabled={saving}
          testID="profile-signout-button"
          onPress={handleSignOutPress}
        />
      </View>
    </>
  );
}

export default function ProfileScreen() {
  const { me, session, setMeProfile, signOutLocal } = useAuth();
  const { colors, commitAppearance } = useTheme();
  const savedProfile = me?.profile ?? null;
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  // Remounting after a Profile save drops the drafts in favour of the server values.
  const [formVersion, setFormVersion] = useState(0);

  const handleSaved = (nextMe: MeResponse) => {
    setMeProfile(nextMe);
    if (nextMe.profile) {
      commitAppearance({
        themeMode: nextMe.profile.theme_mode,
        darkTheme: nextMe.profile.dark_theme,
        lightTheme: nextMe.profile.light_theme,
      });
    }
    setSaveSuccess('Profile updated.');
    setFormVersion((version) => version + 1);
  };

  return (
    <ScreenContainer
      centered={false}
      header={<ElumiaLogo size={28} testID="profile-logo" />}
      title="Account profile"
      subtitle="Manage your avatar, space theme, and account preferences."
      testID="profile-screen"
    >
      {session?.user?.email ? (
        <ObservatoryCard
          code="ID.00 // IDENTITY"
          telemetry="VERIFIED"
          testID="profile-identity-card"
        >
          <Text style={[styles.emailLabel, { color: colors.inkSecondary }]}>Signed in as</Text>
          <Text testID="profile-email" style={[styles.emailValue, { color: colors.inkPrimary }]}>
            {session.user.email}
          </Text>
        </ObservatoryCard>
      ) : null}

      <ProfileForm
        key={formVersion}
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
    fontFamily: FONT_FAMILIES.sansMedium,
    fontSize: 14,
    lineHeight: 20,
  },
  sectionCaption: {
    fontFamily: FONT_FAMILIES.sansRegular,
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
  selfStartButton: {
    alignSelf: 'flex-start',
  },
  chipGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chipOption: {
    borderWidth: 1,
    borderRadius: 2,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  chipOptionText: {
    fontFamily: FONT_FAMILIES.monoMedium,
    fontSize: 12,
    lineHeight: 16,
    ...TABULAR_NUMS,
  },
  fieldGroup: {
    gap: 8,
  },
  groupLabel: {
    fontFamily: FONT_FAMILIES.sansMedium,
    fontSize: 13,
    lineHeight: 18,
  },
  themeList: {
    gap: 8,
  },
  themeOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: 2,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  themeSwatchPreview: {
    width: 30,
    height: 24,
    borderRadius: 2,
    borderWidth: 1,
    padding: 3,
    justifyContent: 'space-between',
  },
  themeSwatchBar: {
    height: 4,
    borderRadius: 1,
    width: '100%',
  },
  themeMeta: {
    flex: 1,
    gap: 2,
  },
  themeName: {
    fontFamily: FONT_FAMILIES.monoSemiBold,
    fontSize: 13,
    lineHeight: 17,
    ...TABULAR_NUMS,
  },
  themeReference: {
    fontFamily: FONT_FAMILIES.sansRegular,
    fontSize: 12,
    lineHeight: 16,
  },
  activeThemeDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  errorText: {
    fontFamily: FONT_FAMILIES.sansMedium,
    fontSize: 13,
    lineHeight: 18,
  },
  actionsGroup: {
    gap: 10,
    paddingBottom: 8,
  },
  buttonDisabled: {
    opacity: 0.5,
  },
});
