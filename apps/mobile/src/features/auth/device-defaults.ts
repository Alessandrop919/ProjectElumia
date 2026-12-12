export type UnitSystem = 'metric' | 'imperial';

export interface DeviceDefaults {
  locale: string;
  timezone: string;
  unit_system: UnitSystem;
}

const DEFAULT_LOCALE = 'en';
const DEFAULT_TIMEZONE = 'UTC';
const DEFAULT_UNIT_SYSTEM: UnitSystem = 'metric';

// Matches FastAPI `ProfileUpsertRequest.locale` validation regex.
const LOCALE_REGEX = /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/;

export function detectDeviceLocale(): string {
  try {
    const resolved = Intl.DateTimeFormat().resolvedOptions().locale;
    if (typeof resolved === 'string') {
      const normalized = resolved.trim().replace(/_/g, '-');
      if (normalized.length >= 2 && normalized.length <= 35 && LOCALE_REGEX.test(normalized)) {
        return normalized;
      }
    }
  } catch {
    // Fall through to default locale.
  }
  return DEFAULT_LOCALE;
}

export function detectDeviceTimezone(): string {
  try {
    const resolved = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (typeof resolved === 'string') {
      const trimmed = resolved.trim();
      if (trimmed.length >= 1 && trimmed.length <= 64) {
        return trimmed;
      }
    }
  } catch {
    // Fall through to default timezone.
  }
  return DEFAULT_TIMEZONE;
}

export function getDeviceDefaults(): DeviceDefaults {
  return {
    locale: detectDeviceLocale(),
    timezone: detectDeviceTimezone(),
    unit_system: DEFAULT_UNIT_SYSTEM,
  };
}
