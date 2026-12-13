export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
  code?: string;
}

export const LOCALE_OPTIONS: readonly SelectOption[] = [
  { value: 'en-US', label: 'English (United States)', code: 'en-US' },
  { value: 'en-GB', label: 'English (United Kingdom)', code: 'en-GB' },
  { value: 'it-IT', label: 'Italiano (Italia)', code: 'it-IT' },
  { value: 'es-ES', label: 'Español (España)', code: 'es-ES' },
  { value: 'fr-FR', label: 'Français (France)', code: 'fr-FR' },
  { value: 'de-DE', label: 'Deutsch (Deutschland)', code: 'de-DE' },
  { value: 'pt-BR', label: 'Português (Brasil)', code: 'pt-BR' },
  { value: 'nl-NL', label: 'Nederlands (Nederland)', code: 'nl-NL' },
  { value: 'ja-JP', label: '日本語 (日本)', code: 'ja-JP' },
  { value: 'en', label: 'English (Generic)', code: 'en' },
] as const;

export const TIMEZONE_OPTIONS: readonly SelectOption[] = [
  { value: 'UTC', label: 'Coordinated Universal Time', code: 'UTC' },
  { value: 'Europe/Rome', label: 'Rome (CET/CEST)', code: 'Europe/Rome' },
  { value: 'Europe/London', label: 'London (GMT/BST)', code: 'Europe/London' },
  { value: 'Europe/Paris', label: 'Paris (CET/CEST)', code: 'Europe/Paris' },
  { value: 'Europe/Berlin', label: 'Berlin (CET/CEST)', code: 'Europe/Berlin' },
  { value: 'Europe/Madrid', label: 'Madrid (CET/CEST)', code: 'Europe/Madrid' },
  { value: 'America/New_York', label: 'New York (EST/EDT)', code: 'America/New_York' },
  { value: 'America/Chicago', label: 'Chicago (CST/CDT)', code: 'America/Chicago' },
  { value: 'America/Denver', label: 'Denver (MST/MDT)', code: 'America/Denver' },
  { value: 'America/Los_Angeles', label: 'Los Angeles (PST/PDT)', code: 'America/Los_Angeles' },
  { value: 'America/Sao_Paulo', label: 'São Paulo (BRT)', code: 'America/Sao_Paulo' },
  { value: 'Asia/Dubai', label: 'Dubai (GST)', code: 'Asia/Dubai' },
  { value: 'Asia/Singapore', label: 'Singapore (SGT)', code: 'Asia/Singapore' },
  { value: 'Asia/Tokyo', label: 'Tokyo (JST)', code: 'Asia/Tokyo' },
  { value: 'Australia/Sydney', label: 'Sydney (AEST/AEDT)', code: 'Australia/Sydney' },
] as const;

/**
 * Ensures an existing saved or device-detected option remains selectable
 * even if it is not part of the default curated preset list.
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
