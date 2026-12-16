import { COUNTRIES, LANGUAGE_NAMES, TIMEZONES } from './regions';

export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
  code?: string;
  flag?: string;
}

/** ISO country code to flag emoji (Chromium on Windows shows the two letters instead). */
function countryFlag(countryCode: string): string {
  return String.fromCodePoint(
    ...[...countryCode].map((letter) => 0x1f1e6 + letter.charCodeAt(0) - 65),
  );
}

export const LOCALE_OPTIONS: readonly SelectOption[] = [
  { value: 'en', label: 'English (Generic)', code: 'en' },
  ...COUNTRIES.flatMap(([country, name, languages]) =>
    languages.map((language) => ({
      value: `${language}-${country}`,
      label: `${name} (${LANGUAGE_NAMES[language]})`,
      code: `${language}-${country}`,
      flag: countryFlag(country),
    })),
  ),
];

export const TIMEZONE_OPTIONS: readonly SelectOption[] = [
  { value: 'UTC', label: 'Coordinated Universal Time', code: 'UTC' },
  ...COUNTRIES.flatMap(([country, name]) =>
    TIMEZONES.filter(([, zoneCountry]) => zoneCountry === country).map(([zone]) => ({
      value: zone,
      label: `${name} (${zone.slice(zone.lastIndexOf('/') + 1).replace(/_/g, ' ')})`,
      code: zone,
      flag: countryFlag(country),
    })),
  ),
];

/**
 * Ensures an existing saved or device-detected option remains selectable
 * even if it is not in the list (for example `en-IT` or a legacy timezone alias).
 */
export function withCurrentOption(
  options: readonly SelectOption[],
  currentValue: string,
): readonly SelectOption[] {
  const trimmed = currentValue.trim();
  if (!trimmed || options.some((option) => option.value === trimmed)) {
    return options;
  }
  return [{ value: trimmed, label: trimmed, code: trimmed }, ...options];
}
