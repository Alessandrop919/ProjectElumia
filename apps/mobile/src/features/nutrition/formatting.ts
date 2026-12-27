import type { NutritionMealSlotResponse, NutritionTotalsResponse } from '@elumia/api-client';

import { parseDecimalInput } from '@/features/workouts/units';

export { parseDecimalInput };

export type MealSlot = NutritionMealSlotResponse['meal_slot'];

export interface MealSlotMeta {
  id: MealSlot;
  label: string;
  code: string;
}

export const MEAL_SLOTS: readonly MealSlotMeta[] = [
  { id: 'breakfast', label: 'Breakfast', code: 'SLT.01 // BREAKFAST' },
  { id: 'lunch', label: 'Lunch', code: 'SLT.02 // LUNCH' },
  { id: 'dinner', label: 'Dinner', code: 'SLT.03 // DINNER' },
  { id: 'snacks', label: 'Snacks', code: 'SLT.04 // SNACKS' },
] as const;

export const MEAL_SLOT_LABELS: Record<MealSlot, string> = {
  breakfast: 'Breakfast',
  lunch: 'Lunch',
  dinner: 'Dinner',
  snacks: 'Snacks',
};

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MIN_ENTRY_GRAMS = 0.1;
const MAX_ENTRY_GRAMS = 5000;

export function isMealSlot(value: unknown): value is MealSlot {
  return value === 'breakfast' || value === 'lunch' || value === 'dinner' || value === 'snacks';
}

/** Extracts the first scalar value from an Expo Router search param. */
export function firstRouteParam(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? '';
}

export function getMealSlotMeta(slot: MealSlot): MealSlotMeta {
  return MEAL_SLOTS.find((item) => item.id === slot) ?? MEAL_SLOTS[0];
}

export function roundNutritionValue(value: number, decimals = 1): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  const factor = 10 ** decimals;
  const rounded = Math.round((value + Number.EPSILON) * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Parses a localized decimal input (`,` -> `.`), validates inclusive `[min, max]` bounds,
 * and rounds to `decimals` places.
 */
export function parseBoundedDecimal(
  raw: string,
  min: number,
  max: number,
  decimals = 2,
): number | null {
  const parsed = parseDecimalInput(raw);
  if (parsed == null) {
    return null;
  }
  const rounded = roundNutritionValue(parsed, decimals);
  if (rounded < min || rounded > max) {
    return null;
  }
  return rounded;
}

export function parseQuantityGrams(raw: string): number | null {
  return parseBoundedDecimal(raw, MIN_ENTRY_GRAMS, MAX_ENTRY_GRAMS, 2);
}

export function formatKcalValue(kcal: number): string {
  const safe = Number.isFinite(kcal) ? Math.max(0, kcal) : 0;
  return String(Math.round(safe));
}

export function formatKcal(kcal: number): string {
  return `${formatKcalValue(kcal)} kcal`;
}

export function formatMacroValue(grams: number): string {
  const safe = Number.isFinite(grams) ? Math.max(0, grams) : 0;
  return String(roundNutritionValue(safe, 1));
}

export function formatMacroGrams(grams: number): string {
  return `${formatMacroValue(grams)}g`;
}

export function formatQuantityGrams(grams: number): string {
  const safe = Number.isFinite(grams) ? Math.max(0, grams) : 0;
  return `${roundNutritionValue(safe, 2)}g`;
}

export function formatMacroSummary(
  totals: Pick<NutritionTotalsResponse, 'calories_kcal' | 'protein_g' | 'carbs_g' | 'fat_g'>,
): string {
  return `${formatKcal(totals.calories_kcal)} · P ${formatMacroGrams(
    totals.protein_g,
  )} · C ${formatMacroGrams(totals.carbs_g)} · F ${formatMacroGrams(totals.fat_g)}`;
}

export function computeScaledTotals(
  per100g: {
    calories_kcal_100g: number;
    protein_g_100g: number;
    carbs_g_100g: number;
    fat_g_100g: number;
  },
  quantityGrams: number,
): NutritionTotalsResponse {
  const safeGrams = Number.isFinite(quantityGrams) ? Math.max(0, quantityGrams) : 0;
  const scale = safeGrams / 100;
  return {
    calories_kcal: roundNutritionValue(Math.max(0, per100g.calories_kcal_100g) * scale, 1),
    protein_g: roundNutritionValue(Math.max(0, per100g.protein_g_100g) * scale, 1),
    carbs_g: roundNutritionValue(Math.max(0, per100g.carbs_g_100g) * scale, 1),
    fat_g: roundNutritionValue(Math.max(0, per100g.fat_g_100g) * scale, 1),
  };
}

function parseUtcCalendarParts(value: string): { year: number; month: number; day: number } | null {
  const match = ISO_DATE_RE.exec(value.trim());
  if (!match) {
    return null;
  }
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);
  const utc = new Date(Date.UTC(year, month - 1, day));
  if (
    utc.getUTCFullYear() !== year ||
    utc.getUTCMonth() !== month - 1 ||
    utc.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

export function isValidIsoDate(value: string): boolean {
  return parseUtcCalendarParts(value) !== null;
}

function formatUtcIsoDate(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

/**
 * Steps a `YYYY-MM-DD` calendar date by `deltaDays` in UTC so local DST transitions
 * never skip or duplicate a day. Returns `isoDate` unchanged if invalid.
 */
export function stepIsoDate(isoDate: string, deltaDays: number): string {
  if (!Number.isInteger(deltaDays)) {
    return isoDate;
  }
  const parts = parseUtcCalendarParts(isoDate);
  if (!parts) {
    return isoDate;
  }
  const stepped = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + deltaDays));
  return formatUtcIsoDate(stepped);
}

export function getLocalIsoDate(date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
