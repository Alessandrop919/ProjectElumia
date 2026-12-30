// Overview calculations for a saved workout session: US-0043 AC-1, AC-5, AC-6.
import type { WorkoutSessionDetailResponse, WorkoutSetResponse } from '@elumia/api-client';

import { formatMuscleGroupLabel, MUSCLE_GROUP_OPTIONS } from './exercise-options';
import {
  formatDistance,
  formatDuration,
  formatVolume,
  getWeightUnitLabel,
  KG_TO_LB,
  type UnitSystem,
} from './units';

export type MuscleGroup = WorkoutSetResponse['muscle_group'];

export interface SessionOverviewMuscleGroup {
  muscleGroup: MuscleGroup;
  label: string;
  setCount: number;
}

export type SessionOverviewMetricId =
  | 'volume'
  | 'distance'
  | 'duration'
  | 'exercises'
  | 'sets'
  | 'average_rpe';

export interface SessionOverviewMetric {
  id: SessionOverviewMetricId;
  label: string;
  value: string;
  accessibilityLabel: string;
}

export type SessionOverviewCalories =
  | {
      kind: 'estimate';
      value: string;
      qualifier: string;
      accessibilityLabel: string;
    }
  | {
      kind: 'missing_weight';
    };

export interface SessionOverviewVolumeComparison {
  /** Signed delta with unit, e.g. `+120 kg`, `−45 kg`, or `0 kg`. */
  deltaText: string;
  /** Full display string, e.g. `+120 kg vs previous`. */
  text: string;
  /** Word-based screen-reader description. */
  accessibilityLabel: string;
}

export interface SessionOverviewData {
  performedAtText: string;
  performedAtLabel: string;
  /** Headline metric (volume, or distance for cardio-only, or duration, or sets). */
  mainMetric: SessionOverviewMetric | null;
  /** Same-template volume delta when both current and previous sessions have positive volume. */
  volumeComparison: SessionOverviewVolumeComparison | null;
  /** Quieter metrics; never duplicates `mainMetric` and omits zero/absent values. */
  metrics: SessionOverviewMetric[];
  /** Estimated calories burned or missing-weight prompt (`null` when duration is missing). */
  calories: SessionOverviewCalories | null;
  /** Muscle groups ordered by descending set count, then canonical display order. */
  muscleGroups: SessionOverviewMuscleGroup[];
  exerciseCount: number;
  setCount: number;
  averageRpe: number | null;
  prCount: number;
  recordsText: string | null;
  recordsLabel: string | null;
}

const MUSCLE_ORDER = new Map<MuscleGroup, number>(
  MUSCLE_GROUP_OPTIONS.map((option, index) => [option.value, index]),
);

/** Sets per muscle group, most sets first, then in the catalog order. */
export function countMuscleGroups(
  exercises: readonly { muscle_group: MuscleGroup; set_count: number }[],
): SessionOverviewMuscleGroup[] {
  const counts = new Map<MuscleGroup, number>();
  for (const { muscle_group, set_count } of exercises) {
    counts.set(muscle_group, (counts.get(muscle_group) ?? 0) + set_count);
  }

  return [...counts]
    .map(([muscleGroup, setCount]) => ({
      muscleGroup,
      label: formatMuscleGroupLabel(muscleGroup),
      setCount,
    }))
    .sort((a, b) => {
      if (b.setCount !== a.setCount) {
        return b.setCount - a.setCount;
      }
      const orderDiff =
        (MUSCLE_ORDER.get(a.muscleGroup) ?? Number.MAX_SAFE_INTEGER) -
        (MUSCLE_ORDER.get(b.muscleGroup) ?? Number.MAX_SAFE_INTEGER);
      return orderDiff !== 0 ? orderDiff : a.label.localeCompare(b.label);
    });
}

const plural = (count: number, singular: string, pluralWord = `${singular}s`) =>
  `${count} ${count === 1 ? singular : pluralWord}`;

/** Local `YYYY-MM-DD · HH:MM` timestamp matching workout history/detail formatting. */
export function formatPerformedAt(isoString: string): string {
  const trimmed = isoString.trim();
  if (!trimmed) {
    return '';
  }
  const date = new Date(trimmed);
  if (Number.isNaN(date.getTime())) {
    return trimmed;
  }
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} · ${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

function buildCaloriesOverview(
  session: WorkoutSessionDetailResponse,
): SessionOverviewCalories | null {
  const rawKcal = session.estimated_kcal;
  if (rawKcal != null && Number.isFinite(rawKcal) && rawKcal > 0) {
    const roundedKcal = Math.round(rawKcal);
    if (roundedKcal <= 0) {
      return null;
    }
    const formattedKcal = roundedKcal.toLocaleString('en-US');
    return {
      kind: 'estimate',
      value: `≈ ${formattedKcal} kcal`,
      qualifier: 'estimate',
      accessibilityLabel: `Calories burned, approximately ${formattedKcal} kcal, estimate`,
    };
  }
  if (session.calories_missing_weight_only === true && rawKcal == null) {
    return { kind: 'missing_weight' };
  }
  return null;
}

function buildVolumeComparison(
  session: WorkoutSessionDetailResponse,
  unitSystem: UnitSystem,
): SessionOverviewVolumeComparison | null {
  const currentKg = session.total_volume_kg;
  const previousKg = session.previous_template_volume_kg;
  if (
    !Number.isFinite(currentKg) ||
    currentKg <= 0 ||
    previousKg == null ||
    !Number.isFinite(previousKg) ||
    previousKg <= 0
  ) {
    return null;
  }

  const deltaKg = currentKg - previousKg;
  const unit = getWeightUnitLabel(unitSystem);
  const factor = unitSystem === 'imperial' ? KG_TO_LB : 1;
  const roundedMagnitude = Math.round(Math.abs(deltaKg) * factor);
  const magnitudeText = `${roundedMagnitude.toLocaleString('en-US')} ${unit}`;

  if (roundedMagnitude === 0) {
    const deltaText = `0 ${unit}`;
    return {
      deltaText,
      text: `${deltaText} vs previous`,
      accessibilityLabel: `Equal volume to previous session, ${deltaText}`,
    };
  }

  const isMore = deltaKg > 0;
  const deltaText = `${isMore ? '+' : '−'}${magnitudeText}`;
  return {
    deltaText,
    text: `${deltaText} vs previous`,
    accessibilityLabel: isMore
      ? `${magnitudeText} more volume than previous session`
      : `${magnitudeText} less volume than previous session`,
  };
}

/**
 * Aggregates muscle groups (most sets first, deterministic tie-breaker), exercise entries,
 * set count, average RPE, volume/distance, duration, calories, volume comparison, and record count
 * for AC-1, AC-5, and AC-6 of US-0043.
 */
export function buildSessionOverview(
  session: WorkoutSessionDetailResponse,
  unitSystem: UnitSystem,
): SessionOverviewData {
  const performedAtText = formatPerformedAt(session.performed_at);
  const performedAtLabel = performedAtText ? `Performed at ${performedAtText}` : '';

  const entryKeys = new Set<string>();
  let rpeSum = 0;
  let rpeCount = 0;

  for (const set of session.sets) {
    entryKeys.add(`${set.entry_order}:${set.exercise_id}`);
    if (set.rpe != null && Number.isFinite(set.rpe) && set.rpe > 0) {
      rpeSum += set.rpe;
      rpeCount += 1;
    }
  }

  const muscleGroups = countMuscleGroups(
    session.sets.map((set) => ({ muscle_group: set.muscle_group, set_count: 1 })),
  );

  const exerciseCount = entryKeys.size;
  const setCount = session.sets.length;

  let averageRpe: number | null = null;
  if (rpeCount > 0) {
    const rounded = Math.round((rpeSum / rpeCount + Number.EPSILON) * 10) / 10;
    averageRpe = Object.is(rounded, -0) ? 0 : rounded;
  }

  const prCount =
    Number.isFinite(session.pr_count) && session.pr_count > 0 ? Math.trunc(session.pr_count) : 0;
  const recordsText = prCount > 0 ? `★ ${plural(prCount, 'record')}` : null;
  const recordsLabel = prCount > 0 ? plural(prCount, 'personal record') : null;

  const hasVolume = Number.isFinite(session.total_volume_kg) && session.total_volume_kg > 0;
  const hasDistance = Number.isFinite(session.total_distance_km) && session.total_distance_km > 0;
  const hasDuration =
    session.duration_seconds != null &&
    Number.isFinite(session.duration_seconds) &&
    session.duration_seconds > 0;

  const volumeMetric: SessionOverviewMetric | null = hasVolume
    ? (() => {
        const value = formatVolume(session.total_volume_kg, unitSystem);
        return {
          id: 'volume',
          label: 'Volume',
          value,
          accessibilityLabel: `Volume, ${value}`,
        };
      })()
    : null;

  const distanceMetric: SessionOverviewMetric | null = hasDistance
    ? (() => {
        const value = formatDistance(session.total_distance_km, unitSystem);
        return {
          id: 'distance',
          label: 'Distance',
          value,
          accessibilityLabel: `Distance, ${value}`,
        };
      })()
    : null;

  const durationMetric: SessionOverviewMetric | null = hasDuration
    ? (() => {
        const value = formatDuration(session.duration_seconds!);
        return {
          id: 'duration',
          label: 'Duration',
          value,
          accessibilityLabel: `Duration, ${value}`,
        };
      })()
    : null;

  const exercisesMetric: SessionOverviewMetric | null =
    exerciseCount > 0
      ? {
          id: 'exercises',
          label: 'Exercises',
          value: String(exerciseCount),
          accessibilityLabel: plural(exerciseCount, 'exercise'),
        }
      : null;

  const setsMetric: SessionOverviewMetric | null =
    setCount > 0
      ? {
          id: 'sets',
          label: 'Sets',
          value: String(setCount),
          accessibilityLabel: plural(setCount, 'set'),
        }
      : null;

  const rpeMetric: SessionOverviewMetric | null =
    averageRpe !== null
      ? {
          id: 'average_rpe',
          label: 'Average RPE',
          value: String(averageRpe),
          accessibilityLabel: `Average RPE, ${averageRpe}`,
        }
      : null;

  const mainMetric = volumeMetric ?? distanceMetric ?? durationMetric ?? setsMetric;
  const volumeComparison = buildVolumeComparison(session, unitSystem);
  const calories = buildCaloriesOverview(session);
  const metrics = [
    distanceMetric,
    durationMetric,
    exercisesMetric,
    setsMetric,
    rpeMetric,
  ].filter(
    (metric): metric is SessionOverviewMetric =>
      metric !== null && metric.id !== mainMetric?.id,
  );

  return {
    performedAtText,
    performedAtLabel,
    mainMetric,
    volumeComparison,
    metrics,
    calories,
    muscleGroups,
    exerciseCount,
    setCount,
    averageRpe,
    prCount,
    recordsText,
    recordsLabel,
  };
}
