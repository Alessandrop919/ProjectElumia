// Overview calculations for a saved workout session: US-0043 AC-1.
import type { WorkoutSessionDetailResponse, WorkoutSetResponse } from '@elumia/api-client';

import { formatMuscleGroupLabel, MUSCLE_GROUP_OPTIONS } from './exercise-options';
import { formatDistance, formatDuration, formatVolume, type UnitSystem } from './units';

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

export interface SessionOverviewData {
  performedAtText: string;
  performedAtLabel: string;
  /** Headline metric (volume, or distance for cardio-only, or duration, or sets). */
  mainMetric: SessionOverviewMetric | null;
  /** Quieter metrics; never duplicates `mainMetric` and omits zero/absent values. */
  metrics: SessionOverviewMetric[];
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

/**
 * Aggregates muscle groups (most sets first, deterministic tie-breaker), exercise entries,
 * set count, average RPE, volume/distance, duration, and record count for AC-1 of US-0043.
 */
export function buildSessionOverview(
  session: WorkoutSessionDetailResponse,
  unitSystem: UnitSystem,
): SessionOverviewData {
  const performedAtText = formatPerformedAt(session.performed_at);
  const performedAtLabel = performedAtText ? `Performed at ${performedAtText}` : '';

  const entryKeys = new Set<string>();
  const muscleCounts = new Map<MuscleGroup, number>();
  let rpeSum = 0;
  let rpeCount = 0;

  for (const set of session.sets) {
    entryKeys.add(`${set.entry_order}:${set.exercise_id}`);
    muscleCounts.set(set.muscle_group, (muscleCounts.get(set.muscle_group) ?? 0) + 1);
    if (set.rpe != null && Number.isFinite(set.rpe) && set.rpe > 0) {
      rpeSum += set.rpe;
      rpeCount += 1;
    }
  }

  const muscleGroups: SessionOverviewMuscleGroup[] = [...muscleCounts.entries()]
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
    metrics,
    muscleGroups,
    exerciseCount,
    setCount,
    averageRpe,
    prCount,
    recordsText,
    recordsLabel,
  };
}
