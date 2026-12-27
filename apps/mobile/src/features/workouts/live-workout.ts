/**
 * The live workout as pure functions. Times are instants in epoch milliseconds and the
 * current time is always passed in, so elapsed time and rest survive a closed app.
 */
import type { WorkoutTemplateDetailResponse } from '@elumia/api-client';

import type { UnitSystem } from './units';
import {
  type EditableExerciseBlock,
  type EditableSetRow,
  hydrateBlocksFromTemplate,
  nextLocalId,
  validateWorkout,
  type WorkoutValidation,
} from './workout-form';

export const REST_SECONDS = 90;
export const REST_EXTENSION_SECONDS = 15;
const MAX_DURATION_SECONDS = 86400;
const SAVED_VERSION = 1;

export interface LiveRest {
  /** The completed set the rest runs under. */
  setId: string;
  restEndsAt: number;
  /** Full length of the countdown, for the ring. */
  totalSeconds: number;
}

export interface LiveWorkout {
  /** The unit the inputs are typed in, fixed at the start. */
  unitSystem: UnitSystem;
  templateId: string | null;
  title: string;
  notes: string;
  blocks: EditableExerciseBlock[];
  completedSetIds: string[];
  currentSetId: string | null;
  startedAt: number;
  rest: LiveRest | null;
  /** Set by `Finish`; stops the elapsed time until a set changes. */
  finishedAt: number | null;
  /** A save got no clear answer, so the retry must look for the session first. */
  saveUncertain: boolean;
}

const allSets = (blocks: readonly EditableExerciseBlock[]) => blocks.flatMap((b) => b.sets);

function firstOpenId(sets: readonly EditableSetRow[], completed: readonly string[]): string | null {
  return sets.find((row) => !completed.includes(row.localId))?.localId ?? null;
}

/** Drops what points at a missing set and keeps a current set and a rest only while one is open. */
function reconcile(workout: LiveWorkout): LiveWorkout {
  const sets = allSets(workout.blocks);
  const ids = new Set(sets.map((row) => row.localId));
  const completedSetIds = workout.completedSetIds.filter((id) => ids.has(id));
  const { currentSetId, rest } = workout;
  const keepsCurrent =
    currentSetId !== null && ids.has(currentSetId) && !completedSetIds.includes(currentSetId);
  const firstOpen = firstOpenId(sets, completedSetIds);
  return {
    ...workout,
    completedSetIds,
    currentSetId: keepsCurrent ? currentSetId : firstOpen,
    rest: rest && firstOpen !== null && completedSetIds.includes(rest.setId) ? rest : null,
  };
}

/** Starts from a loaded template, or empty. */
export function startLiveWorkout(
  {
    unitSystem,
    template,
  }: { unitSystem: UnitSystem; template?: WorkoutTemplateDetailResponse },
  now: number,
): LiveWorkout {
  return reconcile({
    unitSystem,
    templateId: template?.id ?? null,
    title: template?.name ?? 'Workout',
    notes: '',
    blocks: template ? hydrateBlocksFromTemplate(template, unitSystem) : [],
    completedSetIds: [],
    currentSetId: null,
    startedAt: now,
    rest: null,
    finishedAt: null,
    saveUncertain: false,
  });
}

/** The error that keeps this one set from being saved, from the form's own checks. */
export function getSetError(workout: LiveWorkout, setId: string): string | null {
  const block = workout.blocks.find((b) => b.sets.some((row) => row.localId === setId));
  if (!block) {
    return null;
  }
  const { setErrors } = validateWorkout(
    {
      title: 'Workout',
      dateInput: '',
      timeInput: '',
      performedAtTouched: false,
      durationMinutesInput: '',
      notes: '',
      blocks: [{ ...block, sets: block.sets.filter((row) => row.localId === setId) }],
    },
    workout.unitSystem,
  );
  return setErrors[setId] ?? null;
}

/** An unknown, completed, or invalid set changes nothing; `getSetError` says what is missing. */
export function completeSet(workout: LiveWorkout, setId: string, now: number): LiveWorkout {
  const sets = allSets(workout.blocks);
  const index = sets.findIndex((row) => row.localId === setId);
  if (index < 0 || workout.completedSetIds.includes(setId) || getSetError(workout, setId)) {
    return workout;
  }
  const completedSetIds = [...workout.completedSetIds, setId];
  return reconcile({
    ...workout,
    completedSetIds,
    currentSetId: firstOpenId(sets.slice(index + 1), completedSetIds),
    rest: { setId, restEndsAt: now + REST_SECONDS * 1000, totalSeconds: REST_SECONDS },
    finishedAt: null,
  });
}

export function undoSet(workout: LiveWorkout, setId: string): LiveWorkout {
  if (!workout.completedSetIds.includes(setId)) {
    return workout;
  }
  return {
    ...workout,
    completedSetIds: workout.completedSetIds.filter((id) => id !== setId),
    currentSetId: setId,
    rest: null,
    finishedAt: null,
  };
}

/**
 * Applies any block operation of `workout-form` (values, sets, exercises, order).
 * A changed, added, or removed set lets the elapsed time run again.
 */
export function updateLiveBlocks(
  workout: LiveWorkout,
  update: (blocks: readonly EditableExerciseBlock[]) => EditableExerciseBlock[],
): LiveWorkout {
  const blocks = update(workout.blocks);
  const before = new Set(allSets(workout.blocks));
  const after = allSets(blocks);
  const setsChanged = after.length !== before.size || after.some((row) => !before.has(row));
  return reconcile({ ...workout, blocks, finishedAt: setsChanged ? null : workout.finishedAt });
}

export function getRestRemainingSeconds(workout: LiveWorkout, now: number): number {
  return workout.rest ? Math.max(0, Math.ceil((workout.rest.restEndsAt - now) / 1000)) : 0;
}

/** `+15 s`; a rest that has ended stays ended. */
export function extendRest(workout: LiveWorkout, now: number): LiveWorkout {
  const { rest } = workout;
  if (!rest || getRestRemainingSeconds(workout, now) === 0) {
    return workout;
  }
  const extended = { ...rest, restEndsAt: rest.restEndsAt + REST_EXTENSION_SECONDS * 1000 };
  const remaining = getRestRemainingSeconds({ ...workout, rest: extended }, now);
  extended.totalSeconds = Math.max(rest.totalSeconds, remaining);
  return { ...workout, rest: extended };
}

export function skipRest(workout: LiveWorkout): LiveWorkout {
  return { ...workout, rest: null };
}

export function getElapsedSeconds(workout: LiveWorkout, now: number): number {
  return Math.max(0, Math.floor(((workout.finishedAt ?? now) - workout.startedAt) / 1000));
}

/** `Finish`: the first one stops the elapsed time. */
export function finishWorkout(workout: LiveWorkout, now: number): LiveWorkout {
  return { ...workout, finishedAt: workout.finishedAt ?? now };
}

export function markSaveUncertain(workout: LiveWorkout): LiveWorkout {
  return { ...workout, saveUncertain: true };
}

export function getSetCounts(workout: LiveWorkout): { completed: number; total: number } {
  return { completed: workout.completedSetIds.length, total: allSets(workout.blocks).length };
}

/**
 * The request for the completed sets only; `payload` is `null` while there is an error.
 * `Finish` stays disabled without a completed set.
 */
export function buildSaveRequest(workout: LiveWorkout, now: number): WorkoutValidation {
  const completed = new Set(workout.completedSetIds);
  const blocks = workout.blocks
    .map((block) => ({ ...block, sets: block.sets.filter((row) => completed.has(row.localId)) }))
    .filter((block) => block.sets.length > 0);
  const result = validateWorkout(
    {
      title: workout.title,
      dateInput: '',
      timeInput: '',
      performedAtTouched: false,
      durationMinutesInput: '',
      notes: workout.notes,
      blocks,
    },
    workout.unitSystem,
    workout.templateId ?? undefined,
  );
  // The form only takes whole minutes, so the measured times are set here, to the millisecond.
  if (result.payload) {
    result.payload.performed_at = new Date(workout.startedAt).toISOString();
    result.payload.duration_seconds = Math.min(
      MAX_DURATION_SECONDS,
      getElapsedSeconds(workout, now),
    );
  }
  return result;
}

export function serializeLiveWorkout(workout: LiveWorkout, userId: string): string {
  return JSON.stringify({ version: SAVED_VERSION, userId, workout });
}

type Check = (value: unknown) => boolean;

const isString: Check = (v) => typeof v === 'string';
const isBoolean: Check = (v) => typeof v === 'boolean';
const isInstant: Check = (v) => typeof v === 'number' && !Number.isNaN(new Date(v).getTime());
const nullable = (check: Check): Check => (v) => v === null || check(v);
const optional = (check: Check): Check => (v) => v === undefined || check(v);
const oneOf = (...values: string[]): Check => (v) => values.includes(v as string);
const listOf = (check: Check): Check => (v) => Array.isArray(v) && v.every(check);
const shape = (checks: Record<string, Check>): Check => (v) =>
  typeof v === 'object' &&
  v !== null &&
  Object.entries(checks).every(([key, check]) => check((v as Record<string, unknown>)[key]));

const isSetRow = shape({
  localId: isString,
  repsInput: isString,
  weightInput: isString,
  durationInput: isString,
  distanceInput: isString,
  rpeInput: isString,
  repsHint: optional(isString),
  originalWeightKg: optional(nullable(Number.isFinite)),
  initialWeightInput: optional(isString),
  originalDistanceKm: optional(nullable(Number.isFinite)),
  initialDistanceInput: optional(isString),
});

const isWorkout = shape({
  unitSystem: oneOf('metric', 'imperial'),
  templateId: nullable(isString),
  title: isString,
  notes: isString,
  blocks: listOf(
    shape({
      localId: isString,
      exerciseId: isString,
      exerciseSlug: nullable(isString),
      exerciseName: isString,
      modality: oneOf('strength', 'cardio'),
      muscleGroup: isString,
      equipment: isString,
      showRpe: isBoolean,
      sets: listOf(isSetRow),
    }),
  ),
  completedSetIds: listOf(isString),
  currentSetId: nullable(isString),
  startedAt: isInstant,
  rest: nullable(shape({ setId: isString, restEndsAt: isInstant, totalSeconds: Number.isFinite })),
  finishedAt: nullable(isInstant),
  saveUncertain: isBoolean,
});

/**
 * `null` for text that is corrupt, of another version, or of another user: delete it.
 * Blocks and rows get new IDs, because `nextLocalId` starts over after a restart.
 */
export function deserializeLiveWorkout(text: string, userId: string): LiveWorkout | null {
  let saved: { version?: unknown; userId?: unknown; workout?: unknown } | null;
  try {
    saved = JSON.parse(text);
  } catch {
    return null;
  }
  if (saved?.version !== SAVED_VERSION || saved.userId !== userId || !isWorkout(saved.workout)) {
    return null;
  }
  const workout = saved.workout as LiveWorkout;

  const newIds = new Map<string, string>();
  const renew = (oldId: string) => {
    const id = nextLocalId();
    newIds.set(oldId, id);
    return id;
  };
  const blocks = workout.blocks.map((block) => ({
    ...block,
    localId: nextLocalId(),
    sets: block.sets.map((row) => ({ ...row, localId: renew(row.localId) })),
  }));
  const moved = (id: string) => newIds.get(id) ?? '';

  return reconcile({
    ...workout,
    blocks,
    completedSetIds: workout.completedSetIds.map(moved),
    currentSetId: workout.currentSetId === null ? null : moved(workout.currentSetId),
    rest: workout.rest && { ...workout.rest, setId: moved(workout.rest.setId) },
  });
}
