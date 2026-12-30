import type { BodyDataResponse, BodyDataWriteRequest } from '@elumia/api-client';

import {
  KG_TO_LB,
  parseDecimalInput,
  type UnitSystem,
} from '@/features/workouts/units';

export const CM_PER_INCH = 2.54;
export const INCHES_PER_FOOT = 12;

export const MIN_WEIGHT_KG = 20;
export const MAX_WEIGHT_KG = 350;
export const MIN_WEIGHT_LB = 44.1;
export const MAX_WEIGHT_LB = 771.6;

export const MIN_HEIGHT_CM = 100;
export const MAX_HEIGHT_CM = 250;
export const MIN_HEIGHT_INCHES = 39.4;
export const MAX_HEIGHT_INCHES = 98.4;

export const MIN_BIRTH_YEAR = 1900;

export type BodySex = NonNullable<BodyDataResponse['sex']>;
export type BodyActivityLevel = NonNullable<BodyDataResponse['activity_level']>;
export type BodyGoal = NonNullable<BodyDataResponse['goal']>;

export interface BodyFormValues {
  weight: string;
  heightMetric: string;
  heightFeet: string;
  heightInches: string;
  birthYear: string;
  sex: BodySex | null;
  activityLevel: BodyActivityLevel | null;
  goal: BodyGoal | null;
}

export interface ImperialHeightInputs {
  feet: string;
  inches: string;
}

export interface BodyValidationOptions {
  currentYear?: number;
  timezone?: string | null;
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  const rounded = Math.round((value + Number.EPSILON) * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function countDecimalPlaces(normalized: string): number {
  const dotIndex = normalized.indexOf('.');
  return dotIndex === -1 ? 0 : normalized.length - dotIndex - 1;
}

function parseBoundedDecimal(
  raw: string,
  maxDecimals: number,
): { kind: 'empty' } | { kind: 'ok'; value: number } | { kind: 'precision' } | { kind: 'invalid' } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { kind: 'empty' };
  }
  const normalized = trimmed.replace(/,/g, '.');
  const parsed = parseDecimalInput(normalized);
  if (parsed === null || !Number.isFinite(parsed)) {
    return { kind: 'invalid' };
  }
  if (countDecimalPlaces(normalized) > maxDecimals) {
    return { kind: 'precision' };
  }
  return { kind: 'ok', value: parsed };
}

/** Current calendar year in `timezone` (falls back to UTC when missing or invalid). */
export function getCurrentYearInTimezone(timezone?: string | null, now = new Date()): number {
  const tz = timezone?.trim() || 'UTC';
  try {
    const formatted = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      year: 'numeric',
    }).format(now);
    const parsed = Number.parseInt(formatted, 10);
    if (Number.isSafeInteger(parsed) && parsed >= MIN_BIRTH_YEAR) {
      return parsed;
    }
  } catch {
    // Fall back to UTC year when Intl rejects a non-standard timezone string.
  }
  return now.getUTCFullYear();
}

export function kgToBodyWeightInput(weightKg: number | null, unitSystem: UnitSystem): string {
  if (weightKg == null || !Number.isFinite(weightKg)) {
    return '';
  }
  return unitSystem === 'imperial'
    ? String(roundTo(weightKg * KG_TO_LB, 1))
    : String(roundTo(weightKg, 2));
}

export function bodyWeightInputToKg(
  raw: string,
  unitSystem: UnitSystem,
): { value: number | null; error?: string } {
  const maxDecimals = unitSystem === 'imperial' ? 1 : 2;
  const parsed = parseBoundedDecimal(raw, maxDecimals);
  if (parsed.kind === 'empty') {
    return { value: null };
  }
  if (parsed.kind === 'precision') {
    return {
      value: null,
      error:
        unitSystem === 'imperial'
          ? 'Enter weight in lb with at most 1 decimal place.'
          : 'Enter weight in kg with at most 2 decimal places.',
    };
  }
  if (parsed.kind === 'invalid') {
    return {
      value: null,
      error:
        unitSystem === 'imperial'
          ? 'Enter weight between 44.1 and 771.6 lb.'
          : 'Enter weight between 20.00 and 350.00 kg.',
    };
  }

  if (unitSystem === 'imperial') {
    if (parsed.value < MIN_WEIGHT_LB || parsed.value > MAX_WEIGHT_LB) {
      return { value: null, error: 'Enter weight between 44.1 and 771.6 lb.' };
    }
    const kg = roundTo(parsed.value / KG_TO_LB, 2);
    if (kg < MIN_WEIGHT_KG || kg > MAX_WEIGHT_KG) {
      return { value: null, error: 'Enter weight between 44.1 and 771.6 lb.' };
    }
    return { value: kg };
  }

  if (parsed.value < MIN_WEIGHT_KG || parsed.value > MAX_WEIGHT_KG) {
    return { value: null, error: 'Enter weight between 20.00 and 350.00 kg.' };
  }
  return { value: roundTo(parsed.value, 2) };
}

export function cmToBodyHeightMetricInput(heightCm: number | null): string {
  if (heightCm == null || !Number.isFinite(heightCm)) {
    return '';
  }
  return String(roundTo(heightCm, 1));
}

export function cmToBodyHeightImperialInputs(heightCm: number | null): ImperialHeightInputs {
  if (heightCm == null || !Number.isFinite(heightCm)) {
    return { feet: '', inches: '' };
  }
  const totalInches = roundTo(heightCm / CM_PER_INCH, 1);
  let feet = Math.floor(totalInches / INCHES_PER_FOOT);
  let inches = roundTo(totalInches - feet * INCHES_PER_FOOT, 1);
  if (inches >= INCHES_PER_FOOT) {
    feet += 1;
    inches = 0;
  }
  return { feet: String(feet), inches: String(inches) };
}

export function bodyHeightMetricInputToCm(raw: string): { value: number | null; error?: string } {
  const parsed = parseBoundedDecimal(raw, 1);
  if (parsed.kind === 'empty') {
    return { value: null };
  }
  if (parsed.kind === 'precision') {
    return { value: null, error: 'Enter height in cm with at most 1 decimal place.' };
  }
  if (parsed.kind === 'invalid' || parsed.value < MIN_HEIGHT_CM || parsed.value > MAX_HEIGHT_CM) {
    return { value: null, error: 'Enter height between 100.0 and 250.0 cm.' };
  }
  return { value: roundTo(parsed.value, 1) };
}

export function bodyHeightImperialInputsToCm(
  feetRaw: string,
  inchesRaw: string,
): { value: number | null; error?: string } {
  const feetTrimmed = feetRaw.trim();
  const inchesTrimmed = inchesRaw.trim();
  if (!feetTrimmed && !inchesTrimmed) {
    return { value: null };
  }

  let feet = 0;
  if (feetTrimmed) {
    if (!/^\d+$/.test(feetTrimmed)) {
      return { value: null, error: 'Enter height between 3 ft 3.4 in and 8 ft 2.4 in.' };
    }
    feet = Number.parseInt(feetTrimmed, 10);
  }

  let inches = 0;
  if (inchesTrimmed) {
    const parsedInches = parseBoundedDecimal(inchesTrimmed, 1);
    if (parsedInches.kind === 'precision') {
      return { value: null, error: 'Enter inches with at most 1 decimal place.' };
    }
    if (
      parsedInches.kind === 'invalid' ||
      parsedInches.kind === 'empty' ||
      parsedInches.value < 0 ||
      parsedInches.value >= INCHES_PER_FOOT
    ) {
      return { value: null, error: 'Enter inches from 0 to 11.9.' };
    }
    inches = parsedInches.value;
  }

  const totalInches = roundTo(feet * INCHES_PER_FOOT + inches, 1);
  if (totalInches < MIN_HEIGHT_INCHES || totalInches > MAX_HEIGHT_INCHES) {
    return { value: null, error: 'Enter height between 3 ft 3.4 in and 8 ft 2.4 in.' };
  }

  const cm = roundTo(totalInches * CM_PER_INCH, 1);
  if (cm < MIN_HEIGHT_CM || cm > MAX_HEIGHT_CM) {
    return { value: null, error: 'Enter height between 3 ft 3.4 in and 8 ft 2.4 in.' };
  }
  return { value: cm };
}

export function birthYearInputToInt(
  raw: string,
  maxYear: number,
): { value: number | null; error?: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { value: null };
  }
  if (!/^\d+$/.test(trimmed)) {
    return { value: null, error: `Enter a whole year from ${MIN_BIRTH_YEAR} to ${maxYear}.` };
  }
  const year = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(year) || year < MIN_BIRTH_YEAR || year > maxYear) {
    return { value: null, error: `Enter a whole year from ${MIN_BIRTH_YEAR} to ${maxYear}.` };
  }
  return { value: year };
}

export function bodyDataToFormValues(
  data: BodyDataResponse | null,
  unitSystem: UnitSystem,
): BodyFormValues {
  const imperialHeight = cmToBodyHeightImperialInputs(data?.height_cm ?? null);
  return {
    weight: kgToBodyWeightInput(data?.weight_kg ?? null, unitSystem),
    heightMetric: cmToBodyHeightMetricInput(data?.height_cm ?? null),
    heightFeet: imperialHeight.feet,
    heightInches: imperialHeight.inches,
    birthYear: data?.birth_year != null ? String(data.birth_year) : '',
    sex: data?.sex ?? null,
    activityLevel: data?.activity_level ?? null,
    goal: data?.goal ?? null,
  };
}

/** Errors by API field name; empty when the form can be saved. */
export function validateBodyForm(
  values: BodyFormValues,
  unitSystem: UnitSystem,
  options?: BodyValidationOptions,
): Record<string, string> {
  const errors: Record<string, string> = {};
  const maxYear = options?.currentYear ?? getCurrentYearInTimezone(options?.timezone);

  const weight = bodyWeightInputToKg(values.weight, unitSystem);
  if (weight.error) {
    errors.weight_kg = weight.error;
  }

  const height =
    unitSystem === 'imperial'
      ? bodyHeightImperialInputsToCm(values.heightFeet, values.heightInches)
      : bodyHeightMetricInputToCm(values.heightMetric);
  if (height.error) {
    errors.height_cm = height.error;
  }

  const birthYear = birthYearInputToInt(values.birthYear, maxYear);
  if (birthYear.error) {
    errors.birth_year = birthYear.error;
  }

  return errors;
}

/**
 * Full-replacement PUT payload for validated form values.
 * Unedited weight/height inputs keep the exact saved canonical kg/cm values to prevent
 * display-rounding drift when saving changes to other fields.
 */
export function buildBodyDataRequest(
  values: BodyFormValues,
  unitSystem: UnitSystem,
  savedBody: BodyDataResponse | null = null,
  options?: BodyValidationOptions,
): BodyDataWriteRequest {
  const maxYear = options?.currentYear ?? getCurrentYearInTimezone(options?.timezone);

  let weightKg = bodyWeightInputToKg(values.weight, unitSystem).value;
  if (
    savedBody?.weight_kg != null &&
    values.weight.trim() !== '' &&
    values.weight.trim() === kgToBodyWeightInput(savedBody.weight_kg, unitSystem)
  ) {
    weightKg = savedBody.weight_kg;
  }

  let heightCm =
    unitSystem === 'imperial'
      ? bodyHeightImperialInputsToCm(values.heightFeet, values.heightInches).value
      : bodyHeightMetricInputToCm(values.heightMetric).value;
  if (savedBody?.height_cm != null) {
    if (unitSystem === 'imperial') {
      const savedImperial = cmToBodyHeightImperialInputs(savedBody.height_cm);
      if (
        values.heightFeet.trim() === savedImperial.feet &&
        values.heightInches.trim() === savedImperial.inches
      ) {
        heightCm = savedBody.height_cm;
      }
    } else if (
      values.heightMetric.trim() !== '' &&
      values.heightMetric.trim() === cmToBodyHeightMetricInput(savedBody.height_cm)
    ) {
      heightCm = savedBody.height_cm;
    }
  }

  return {
    weight_kg: weightKg,
    height_cm: heightCm,
    birth_year: birthYearInputToInt(values.birthYear, maxYear).value,
    sex: values.sex,
    activity_level: values.activityLevel,
    goal: values.goal,
  };
}
