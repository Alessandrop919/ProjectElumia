import type { ProfileResponse, ProfileUpsertRequest } from '@elumia/api-client';

import type { UnitSystem } from '@/features/auth/device-defaults';
import { parseTarget, STEP_TARGET, WORKOUT_TARGET } from '@/features/profile/targets';
import {
  type DarkThemeId,
  DEFAULT_DARK_THEME,
  DEFAULT_LIGHT_THEME,
  DEFAULT_THEME_MODE,
  type LightThemeId,
  type ThemeMode,
} from '@/features/theme/tokens';

export const MAX_DISPLAY_NAME_LENGTH = 80;

export interface ProfileFormValues {
  displayName: string;
  locale: string;
  timezone: string;
  unitSystem: UnitSystem;
  /** The two targets as typed. */
  workoutTarget: string;
  stepTarget: string;
  avatarUrl: string;
  themeMode: ThemeMode;
  darkTheme: DarkThemeId;
  lightTheme: LightThemeId;
}

/** Errors by API field name; empty when the form can be saved. */
export function validateProfileForm(values: ProfileFormValues): Record<string, string> {
  const errors: Record<string, string> = {};
  const trimmedName = values.displayName.trim();
  if (trimmedName.length === 0) {
    errors.display_name = 'Display name is required.';
  } else if (trimmedName.length > MAX_DISPLAY_NAME_LENGTH) {
    errors.display_name = `Display name must be ${MAX_DISPLAY_NAME_LENGTH} characters or fewer.`;
  }
  if (parseTarget(values.workoutTarget, WORKOUT_TARGET) === null) {
    errors.weekly_workout_target = WORKOUT_TARGET.errorText;
  }
  if (parseTarget(values.stepTarget, STEP_TARGET) === null) {
    errors.daily_step_target = STEP_TARGET.errorText;
  }
  return errors;
}

/**
 * The request body for valid values. Unchanged or empty optional keys are omitted rather than
 * sent as `null`. `sendAvatar` is false while the account has no avatar and none was chosen.
 */
export function buildProfileBody(
  values: ProfileFormValues,
  savedProfile: ProfileResponse | null,
  sendAvatar: boolean,
): ProfileUpsertRequest {
  const body: ProfileUpsertRequest = {
    display_name: values.displayName.trim(),
  };

  const locale = values.locale.trim();
  if (locale.length > 0 && locale !== savedProfile?.locale) {
    body.locale = locale;
  }

  const timezone = values.timezone.trim();
  if (timezone.length > 0 && timezone !== savedProfile?.timezone) {
    body.timezone = timezone;
  }

  if (values.unitSystem !== savedProfile?.unit_system) {
    body.unit_system = values.unitSystem;
  }

  const workoutTarget = parseTarget(values.workoutTarget, WORKOUT_TARGET);
  const savedWorkoutTarget = savedProfile?.weekly_workout_target ?? WORKOUT_TARGET.fallback;
  if (workoutTarget !== null && workoutTarget !== savedWorkoutTarget) {
    body.weekly_workout_target = workoutTarget;
  }

  const stepTarget = parseTarget(values.stepTarget, STEP_TARGET);
  const savedStepTarget = savedProfile?.daily_step_target ?? STEP_TARGET.fallback;
  if (stepTarget !== null && stepTarget !== savedStepTarget) {
    body.daily_step_target = stepTarget;
  }

  if (sendAvatar && values.avatarUrl !== savedProfile?.avatar_url) {
    body.avatar_url = values.avatarUrl;
  }

  if (values.themeMode !== (savedProfile?.theme_mode ?? DEFAULT_THEME_MODE)) {
    body.theme_mode = values.themeMode;
  }

  if (values.darkTheme !== (savedProfile?.dark_theme ?? DEFAULT_DARK_THEME)) {
    body.dark_theme = values.darkTheme;
  }

  if (values.lightTheme !== (savedProfile?.light_theme ?? DEFAULT_LIGHT_THEME)) {
    body.light_theme = values.lightTheme;
  }

  return body;
}
