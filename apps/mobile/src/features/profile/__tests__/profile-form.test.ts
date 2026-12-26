import type { ProfileResponse } from '@elumia/api-client';

import {
  buildProfileBody,
  MAX_DISPLAY_NAME_LENGTH,
  type ProfileFormValues,
  validateProfileForm,
} from '@/features/profile/profile-form';
import { STEP_TARGET, WORKOUT_TARGET } from '@/features/profile/targets';

const saved = {
  display_name: 'Ada',
  locale: 'en-GB',
  timezone: 'Europe/London',
  unit_system: 'metric',
  weekly_workout_target: 4,
  daily_step_target: 10000,
  avatar_url: 'https://example.com/a.svg',
  theme_mode: 'system',
  dark_theme: 'umbra',
  light_theme: 'aphelion',
} as ProfileResponse;

const values: ProfileFormValues = {
  displayName: 'Ada',
  locale: 'en-GB',
  timezone: 'Europe/London',
  unitSystem: 'metric',
  workoutTarget: '4',
  stepTarget: '10000',
  avatarUrl: 'https://example.com/a.svg',
  themeMode: 'system',
  darkTheme: 'umbra',
  lightTheme: 'aphelion',
};

const errorsOf = (change: Partial<ProfileFormValues>) =>
  validateProfileForm({ ...values, ...change });

describe('validateProfileForm', () => {
  it('requires a name of up to the maximum length, ignoring outer spaces', () => {
    expect(errorsOf({ displayName: '   ' })).toEqual({
      display_name: 'Display name is required.',
    });
    expect(errorsOf({ displayName: ` ${'a'.repeat(MAX_DISPLAY_NAME_LENGTH)} ` })).toEqual({});
    expect(errorsOf({ displayName: 'a'.repeat(MAX_DISPLAY_NAME_LENGTH + 1) })).toHaveProperty(
      'display_name',
    );
  });

  it.each([
    ['workoutTarget', 'weekly_workout_target', WORKOUT_TARGET],
    ['stepTarget', 'daily_step_target', STEP_TARGET],
  ] as const)('keeps %s within its range', (key, field, rule) => {
    expect(errorsOf({ [key]: String(rule.min) })).toEqual({});
    expect(errorsOf({ [key]: String(rule.max) })).toEqual({});
    for (const bad of [String(rule.min - 1), String(rule.max + 1), '']) {
      expect(errorsOf({ [key]: bad })).toEqual({ [field]: rule.errorText });
    }
  });
});

describe('buildProfileBody', () => {
  it('sends only the name when nothing changed', () => {
    expect(buildProfileBody(values, saved, true)).toEqual({ display_name: 'Ada' });
  });

  it('sends every changed key, trimmed', () => {
    const changed: ProfileFormValues = {
      displayName: ' Grace ',
      locale: ' it-IT ',
      timezone: 'Europe/Rome',
      unitSystem: 'imperial',
      workoutTarget: '5',
      stepTarget: '9000',
      avatarUrl: 'https://example.com/b.svg',
      themeMode: 'dark',
      darkTheme: 'betelgeuse',
      lightTheme: 'solstice',
    };

    expect(buildProfileBody(changed, saved, true)).toEqual({
      display_name: 'Grace',
      locale: 'it-IT',
      timezone: 'Europe/Rome',
      unit_system: 'imperial',
      weekly_workout_target: 5,
      daily_step_target: 9000,
      avatar_url: 'https://example.com/b.svg',
      theme_mode: 'dark',
      dark_theme: 'betelgeuse',
      light_theme: 'solstice',
    });
  });

  it('omits an empty locale and timezone and an avatar that was not chosen', () => {
    const body = buildProfileBody(
      { ...values, locale: ' ', timezone: '', avatarUrl: 'https://example.com/b.svg' },
      saved,
      false,
    );

    expect(body).toEqual({ display_name: 'Ada' });
  });

  it('compares with the defaults while there is no profile', () => {
    expect(buildProfileBody(values, null, false)).toEqual({
      display_name: 'Ada',
      locale: 'en-GB',
      timezone: 'Europe/London',
      unit_system: 'metric',
      daily_step_target: 10000,
    });
  });
});
