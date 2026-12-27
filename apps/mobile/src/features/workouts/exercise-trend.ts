// Rules of the exercise trend: US-0008 AC-1 to AC-4, AC-6, AC-8, and AC-10.
import type {
  ExerciseHistoryEntry,
  ExerciseHistorySet,
  WorkoutSessionSummaryResponse,
} from '@elumia/api-client';

import { monthDayText } from '@/features/observatory/week-text';
import { formatShortDate } from '@/features/workouts/ExerciseHistorySection';
import {
  formatDistance,
  formatDuration,
  formatWeight,
  type UnitSystem,
} from '@/features/workouts/units';
import type { TrendPoint } from '@/ui/celestial/ExerciseTrend';

/** Sessions of one exercise read for its trend. */
export const TREND_SESSIONS = 8;
/** Sessions read to choose the exercise for `Home`. */
export const HOME_SESSIONS = 20;

type Modality = 'strength' | 'cardio';
type Measure = 'weight' | 'reps' | 'distance' | 'duration';

const MEASURES: Record<Measure, { name: string; margin: number; leftOut: string }> = {
  weight: { name: 'Weight', margin: 2, leftOut: 'without a weight' },
  reps: { name: 'Repetitions', margin: 2, leftOut: 'with a weight' },
  distance: { name: 'Distance', margin: 0.2, leftOut: 'without a distance' },
  duration: { name: 'Duration', margin: 60, leftOut: 'with a distance' },
};

/** A weight or distance of `0` counts as missing. */
function measureOf(set: ExerciseHistorySet, modality: Modality): Measure | null {
  if (modality === 'strength') {
    if (set.weight_kg != null && set.weight_kg > 0) return 'weight';
    return set.reps == null ? null : 'reps';
  }
  if (set.distance_km != null && set.distance_km > 0) return 'distance';
  return set.duration_seconds == null ? null : 'duration';
}

const repsUnit = (reps: number) => (reps === 1 ? 'rep' : 'reps');

/** The value of a set that has the measure, and the texts that go with it. */
function reading(set: ExerciseHistorySet, measure: Measure, unitSystem: UnitSystem) {
  if (measure === 'weight') {
    const [text, unit] = formatWeight(set.weight_kg, unitSystem).split(' ');
    const detail = set.reps == null ? undefined : `${set.reps} ${repsUnit(set.reps)}`;
    return { value: set.weight_kg!, text, unit, detail };
  }
  if (measure === 'reps') {
    return { value: set.reps!, text: String(set.reps), unit: repsUnit(set.reps!) };
  }
  if (measure === 'distance') {
    const [text, unit] = formatDistance(set.distance_km!, unitSystem).split(' ');
    const detail =
      set.duration_seconds == null ? undefined : formatDuration(set.duration_seconds);
    return { value: set.distance_km!, text, unit, detail };
  }
  return { value: set.duration_seconds!, text: formatDuration(set.duration_seconds!), unit: '' };
}

/** Such as "18 December", with the year when it is not the one of `today`. */
function dateText(performedAt: string, today: Date) {
  const day = formatShortDate(performedAt);
  const year = Number(day.slice(0, 4));
  return year === today.getFullYear() ? monthDayText(day) : `${monthDayText(day)} ${year}`;
}

/** `entries` are newest first, as the history returns them. */
export function buildExerciseTrend(
  entries: readonly ExerciseHistoryEntry[],
  exercise: { name: string; modality: Modality; unitSystem: UnitSystem },
  today: Date = new Date(),
) {
  const read = entries.slice(0, TREND_SESSIONS).map((entry) => {
    const set = entry.sets.find((item) => item.is_best);
    return { entry, set, measure: set ? measureOf(set, exercise.modality) : null };
  });
  const [first, second]: [Measure, Measure] =
    exercise.modality === 'strength' ? ['weight', 'reps'] : ['distance', 'duration'];
  const count = (measure: Measure) => read.filter((item) => item.measure === measure).length;
  // A tie goes to the weight or the distance.
  const measure = count(second) > count(first) ? second : first;
  const { name, margin, leftOut } = MEASURES[measure];

  const points: TrendPoint[] = read
    .filter((item) => item.measure === measure)
    .reverse()
    .map(({ entry, set }) => ({
      id: entry.session_id,
      ...reading(set!, measure, exercise.unitSystem),
      date: dateText(entry.performed_at, today),
      record: entry.is_record_event,
    }));

  const sessions = read.length === 1 ? '1 session' : `last ${read.length} sessions`;
  const left = read.length - points.length;
  const leftSessions = left === 1 ? '1 session' : `${left} sessions`;

  return {
    points,
    margin,
    chartLabel: `${exercise.name}, ${name.toLowerCase()} of the best set`,
    summary: read.length ? `${name} of the best set, ${sessions}` : undefined,
    leftOutText: left
      ? `${leftSessions} ${leftOut} ${left === 1 ? 'is' : 'are'} left out`
      : undefined,
  };
}

/**
 * The exercise found in the most sessions, then in the most recent one, then first in it.
 * `sessions` are newest first, as the list returns them.
 */
export function pickHomeExercise(sessions: readonly WorkoutSessionSummaryResponse[]) {
  // Keys keep the order of insertion: the most recent session first, then `entry_order`.
  const found = new Map<
    string,
    { exerciseId: string; name: string; modality: Modality; count: number }
  >();
  for (const session of sessions.slice(0, HOME_SESSIONS)) {
    const counted = new Set<string>();
    for (const item of [...session.exercises].sort((a, b) => a.entry_order - b.entry_order)) {
      if (counted.has(item.exercise_id)) continue;
      counted.add(item.exercise_id);
      const known = found.get(item.exercise_id);
      if (known) {
        known.count += 1;
      } else {
        found.set(item.exercise_id, {
          exerciseId: item.exercise_id,
          name: item.exercise_name,
          modality: item.modality,
          count: 1,
        });
      }
    }
  }

  let best: { exerciseId: string; name: string; modality: Modality; count: number } | undefined;
  for (const candidate of found.values()) {
    if (!best || candidate.count > best.count) best = candidate;
  }
  return best ? { exerciseId: best.exerciseId, name: best.name, modality: best.modality } : null;
}
