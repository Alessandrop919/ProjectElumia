import type { ProfileResponse } from '@elumia/api-client';

export type UnitSystem = ProfileResponse['unit_system'];

export const KG_TO_LB = 2.2046226218;
export const KM_TO_MI = 0.6213711922;

const MAX_DURATION_SECONDS = 86400;
const MAX_SESSION_MINUTES = 1440;
const DECIMAL_INPUT_RE = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  const rounded = Math.round((value + Number.EPSILON) * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function getWeightUnitLabel(unitSystem: UnitSystem): 'kg' | 'lb' {
  return unitSystem === 'imperial' ? 'lb' : 'kg';
}

export function getDistanceUnitLabel(unitSystem: UnitSystem): 'km' | 'mi' {
  return unitSystem === 'imperial' ? 'mi' : 'km';
}

/**
 * Trims whitespace and normalizes localized decimal commas (`,` -> `.`)
 * before numeric parsing for cross-platform `decimal-pad` keyboards.
 */
export function parseDecimalInput(raw: string): number | null {
  const normalized = raw.trim().replace(/,/g, '.');
  if (!normalized || !DECIMAL_INPUT_RE.test(normalized)) {
    return null;
  }

  const parsed = Number(normalized);
  if (!Number.isFinite(parsed)) {
    return null;
  }
  return parsed;
}

/**
 * Parses `MM:SS` (including `MM > 59`, e.g. `65:30`) and `H:MM:SS` strings,
 * enforcing `SS` (and `MM` in `H:MM:SS`) within `00..59` and total seconds within `1..86400`.
 */
export function parseDurationInput(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }

  const parts = trimmed.split(':');
  let totalSeconds = 0;

  if (parts.length === 2) {
    const [minutesPart, secondsPart] = parts;
    if (!/^\d+$/.test(minutesPart) || !/^\d{2}$/.test(secondsPart)) {
      return null;
    }
    const minutes = Number.parseInt(minutesPart, 10);
    const seconds = Number.parseInt(secondsPart, 10);
    if (seconds < 0 || seconds > 59) {
      return null;
    }
    totalSeconds = minutes * 60 + seconds;
  } else if (parts.length === 3) {
    const [hoursPart, minutesPart, secondsPart] = parts;
    if (!/^\d+$/.test(hoursPart) || !/^\d{2}$/.test(minutesPart) || !/^\d{2}$/.test(secondsPart)) {
      return null;
    }
    const hours = Number.parseInt(hoursPart, 10);
    const minutes = Number.parseInt(minutesPart, 10);
    const seconds = Number.parseInt(secondsPart, 10);
    if (minutes < 0 || minutes > 59 || seconds < 0 || seconds > 59) {
      return null;
    }
    totalSeconds = hours * 3600 + minutes * 60 + seconds;
  } else {
    return null;
  }

  if (!Number.isFinite(totalSeconds) || totalSeconds < 1 || totalSeconds > MAX_DURATION_SECONDS) {
    return null;
  }

  return totalSeconds;
}

/**
 * Converts optional integer session duration in minutes (`0..1440`) to seconds.
 * Returns `null` when empty or invalid.
 */
export function minutesInputToSeconds(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed || !/^\d+$/.test(trimmed)) {
    return null;
  }

  const minutes = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(minutes) || minutes < 0 || minutes > MAX_SESSION_MINUTES) {
    return null;
  }
  return minutes * 60;
}

export function secondsToMinutesInput(seconds: number | null): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) {
    return '';
  }
  return String(Math.round(seconds / 60));
}

export function formatDuration(seconds: number): string {
  const safeSeconds = Number.isFinite(seconds) ? Math.max(0, Math.round(seconds)) : 0;
  if (safeSeconds >= 3600) {
    const hours = Math.floor(safeSeconds / 3600);
    const minutes = Math.floor((safeSeconds % 3600) / 60);
    const secs = safeSeconds % 60;
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  const minutes = Math.floor(safeSeconds / 60);
  const secs = safeSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function weightInputToKg(value: number | null, unitSystem: UnitSystem): number | null {
  if (value == null || !Number.isFinite(value) || value <= 0) {
    return null;
  }
  const kg = unitSystem === 'imperial' ? roundTo(value / KG_TO_LB, 2) : roundTo(value, 2);
  return kg <= 0 ? null : kg;
}

export function kgToWeightInput(weightKg: number | null, unitSystem: UnitSystem): string {
  if (weightKg == null || !Number.isFinite(weightKg) || weightKg <= 0) {
    return '';
  }
  if (unitSystem === 'imperial') {
    return String(roundTo(weightKg * KG_TO_LB, 1));
  }
  return String(roundTo(weightKg, 2));
}

export function distanceInputToKm(value: number | null, unitSystem: UnitSystem): number | null {
  if (value == null || !Number.isFinite(value) || value <= 0) {
    return null;
  }
  const km = unitSystem === 'imperial' ? roundTo(value / KM_TO_MI, 3) : roundTo(value, 3);
  return km <= 0 ? null : km;
}

export function kmToDistanceInput(distanceKm: number | null, unitSystem: UnitSystem): string {
  if (distanceKm == null || !Number.isFinite(distanceKm) || distanceKm <= 0) {
    return '';
  }
  if (unitSystem === 'imperial') {
    return String(roundTo(distanceKm * KM_TO_MI, 2));
  }
  return String(roundTo(distanceKm, 3));
}

export function formatWeight(weightKg: number | null, unitSystem: UnitSystem): string {
  if (weightKg == null || !Number.isFinite(weightKg) || weightKg <= 0) {
    return 'BW';
  }
  if (unitSystem === 'imperial') {
    return `${roundTo(weightKg * KG_TO_LB, 1)} lb`;
  }
  return `${roundTo(weightKg, 2)} kg`;
}

export function formatVolume(volumeKg: number, unitSystem: UnitSystem): string {
  const safeVolume = Number.isFinite(volumeKg) ? Math.max(0, volumeKg) : 0;
  if (unitSystem === 'imperial') {
    const lb = Math.round(safeVolume * KG_TO_LB);
    return `${lb.toLocaleString('en-US')} lb`;
  }
  const kg = Math.round(safeVolume);
  return `${kg.toLocaleString('en-US')} kg`;
}

export function formatDistance(distanceKm: number, unitSystem: UnitSystem): string {
  const safeDistance = Number.isFinite(distanceKm) ? Math.max(0, distanceKm) : 0;
  if (unitSystem === 'imperial') {
    const miles = roundTo(safeDistance * KM_TO_MI, 2);
    return `${miles.toFixed(2)} mi`;
  }
  const km = roundTo(safeDistance, 2);
  return `${km.toFixed(2)} km`;
}

export function formatPace(secondsPerKm: number, unitSystem: UnitSystem): string {
  const safeSeconds = Number.isFinite(secondsPerKm) ? Math.max(0, secondsPerKm) : 0;
  const perUnitSeconds = unitSystem === 'imperial' ? safeSeconds / KM_TO_MI : safeSeconds;
  const totalSeconds = Math.round(perUnitSeconds);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  const unit = unitSystem === 'imperial' ? '/mi' : '/km';
  return `${minutes}:${String(seconds).padStart(2, '0')} ${unit}`;
}
