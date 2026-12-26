import type { MeResponse, ProfileResponse } from '@elumia/api-client';
import { useState } from 'react';

import { parseApiError } from '@/lib/api-error';
import type { UnitSystem } from '@/features/auth/device-defaults';
import {
  buildDiceBearAvatarUrl,
  DEFAULT_DICEBEAR_STYLE,
  type DiceBearStyle,
  generateClientAvatarSeed,
  isStudioDiceBearStyle,
  parseDiceBearAvatarUrl,
} from '@/features/profile/avatar';
import {
  buildProfileBody,
  type ProfileFormValues,
  validateProfileForm,
} from '@/features/profile/profile-form';
import { STEP_TARGET, WORKOUT_TARGET } from '@/features/profile/targets';
import { useDraft } from '@/features/profile/useDraft';
import { useThemePreview } from '@/features/profile/useThemePreview';
import { apiClient, upsertMyProfile } from '@/lib/api';

interface ProfileFormOptions {
  savedProfile: ProfileResponse | null;
  onSaved: (nextMe: MeResponse) => void;
  onClearSuccess: () => void;
}

/** State and save of the `Profile` form. Remount it to drop the drafts for the server values. */
export function useProfileForm({ savedProfile, onSaved, onClearSuccess }: ProfileFormOptions) {
  const parsedAvatar = parseDiceBearAvatarUrl(savedProfile?.avatar_url);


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
  const {
    themeMode,
    darkTheme,
    lightTheme,
    selectThemeMode,
    selectDarkTheme,
    selectLightTheme,
    keepPreview,
    stopRestoring,
  } = useThemePreview(savedProfile);

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const currentAvatarUrl = buildDiceBearAvatarUrl(avatarStyle, avatarSeed);

  const selectAvatarStyle = (nextStyle: DiceBearStyle) => {
    setAvatarStyle(nextStyle);
    setAvatarTouched(true);
  };

  const regenerateAvatar = () => {
    if (!isStudioDiceBearStyle(avatarStyle)) {
      setAvatarStyle(DEFAULT_DICEBEAR_STYLE);
    }
    setAvatarSeed(generateClientAvatarSeed());
    setAvatarTouched(true);
  };

  const save = async () => {
    const values: ProfileFormValues = {
      displayName,
      locale,
      timezone,
      unitSystem,
      workoutTarget,
      stepTarget,
      avatarUrl: currentAvatarUrl,
      themeMode,
      darkTheme,
      lightTheme,
    };
    const errors = validateProfileForm(values);
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      onClearSuccess();
      return;
    }

    setFieldErrors({});
    setBannerError(null);
    onClearSuccess();
    setSaving(true);

    const body = buildProfileBody(values, savedProfile, parsedAvatar !== null || avatarTouched);

    try {
      const result = await upsertMyProfile({
        client: apiClient,
        body,
      });

      if (result.data) {
        keepPreview();
        onSaved(result.data);
        return;
      }

      if (result.response?.status === 401) {
        keepPreview();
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

  return {
    displayName,
    setDisplayName,
    locale,
    setLocale,
    timezone,
    setTimezone,
    unitSystem,
    setUnitSystem,
    workoutTarget,
    setWorkoutTarget,
    stepTarget,
    setStepTarget,
    avatarStyle,
    avatarUrl: currentAvatarUrl,
    selectAvatarStyle,
    regenerateAvatar,
    themeMode,
    darkTheme,
    lightTheme,
    selectThemeMode,
    selectDarkTheme,
    selectLightTheme,
    stopRestoring,
    fieldErrors,
    bannerError,
    saving,
    save,
  };
}
