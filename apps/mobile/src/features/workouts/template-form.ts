import type {
  ExerciseResponse,
  WorkoutSessionDetailResponse,
  WorkoutTemplateDetailResponse,
  WorkoutTemplateSetInput,
  WorkoutTemplateWriteRequest,
} from '@elumia/api-client';

import {
  distanceInputToKm,
  formatDuration,
  getDistanceUnitLabel,
  kmToDistanceInput,
  parseDecimalInput,
  parseDurationInput,
  type UnitSystem,
} from './units';

export const MAX_TEMPLATE_NAME_LENGTH = 80;
const MAX_SETS_PER_EXERCISE = 100;
const MAX_SETS_PER_TEMPLATE = 200;
// The control characters the API rejects in a name.
const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f-\u009f]/;

/** What the form starts from: a stored template, a copy of one, or nothing. */
export type TemplateDraft = Pick<WorkoutTemplateDetailResponse, 'name' | 'exercises'>;

/** Thrown by `loadDraft` when the source no longer exists: retrying cannot help. */
export class DraftNotFoundError extends Error {}

export const EMPTY_DRAFT: TemplateDraft = { name: '', exercises: [] };

/**
 * First of `<name> (copy)`, `<name> (copy 2)`, ... not in `takenNames` (ignoring case and surrounding whitespace),
 * with `name` shortened so that the result fits the name limit.
 */
export function findFreeCopyName(name: string, takenNames: readonly string[]): string {
  // The database compares `lower(btrim(name))`, so ignore surrounding whitespace too.
  const taken = new Set(takenNames.map((takenName) => takenName.trim().toLowerCase()));
  // Code points, as the API counts them.
  const chars = Array.from(name);
  for (let copy = 1; ; copy += 1) {
    const suffix = copy === 1 ? ' (copy)' : ` (copy ${copy})`;
    const base = chars.slice(0, MAX_TEMPLATE_NAME_LENGTH - suffix.length).join('');
    const candidate = `${base.trimEnd()}${suffix}`;
    if (!taken.has(candidate.toLowerCase())) {
      return candidate;
    }
  }
}

/**
 * Starting values from a logged session: each performed repetition count becomes a fixed target,
 * duration and distance are copied, and weight, RPE, notes, and date are left out. Sets are grouped
 * by `entry_order`, so consecutive blocks of the same exercise stay separate.
 */
export function draftFromSession(session: WorkoutSessionDetailResponse): TemplateDraft {
  const sorted = [...session.sets].sort(
    (a, b) => a.entry_order - b.entry_order || a.set_number - b.set_number,
  );
  const exercises: TemplateDraft['exercises'] = [];
  let currentOrder: number | null = null;
  for (const row of sorted) {
    if (row.entry_order !== currentOrder) {
      currentOrder = row.entry_order;
      exercises.push({
        exercise_id: row.exercise_id,
        exercise_slug: row.exercise_slug,
        exercise_name: row.exercise_name,
        modality: row.modality,
        muscle_group: row.muscle_group,
        equipment: row.equipment,
        sets: [],
      });
    }
    exercises[exercises.length - 1].sets.push({
      target_reps_min: row.modality === 'strength' ? row.reps : null,
      target_reps_max: null,
      target_duration_seconds: row.modality === 'cardio' ? row.duration_seconds : null,
      target_distance_km: row.modality === 'cardio' ? row.distance_km : null,
      suggested_weight_kg: null,
    });
  }
  return {
    // Code points, as the API counts them.
    name: Array.from(session.title.trim())
      .slice(0, MAX_TEMPLATE_NAME_LENGTH)
      .join('')
      .trim(),
    exercises,
  };
}

export interface EditableSetRow {
  localId: string;
  repsMinInput: string;
  repsMaxInput: string;
  durationInput: string;
  distanceInput: string;
  originalDistanceKm?: number | null;
  initialDistanceInput?: string;
}

export interface EditableExerciseBlock {
  localId: string;
  exerciseId: string;
  exerciseSlug: string | null;
  exerciseName: string;
  modality: 'strength' | 'cardio';
  muscleGroup: ExerciseResponse['muscle_group'];
  equipment: ExerciseResponse['equipment'];
  sets: EditableSetRow[];
}

export type SetInputField = 'repsMinInput' | 'repsMaxInput' | 'durationInput' | 'distanceInput';

let localIdCounter = 0;

export function nextLocalId(): string {
  localIdCounter += 1;
  return `tpl-${localIdCounter}`;
}

export function emptySetRow(): EditableSetRow {
  return {
    localId: nextLocalId(),
    repsMinInput: '',
    repsMaxInput: '',
    durationInput: '',
    distanceInput: '',
  };
}

export function hydrateBlocks(draft: TemplateDraft, unitSystem: UnitSystem): EditableExerciseBlock[] {
  return draft.exercises.map((exercise) => ({
    localId: nextLocalId(),
    exerciseId: exercise.exercise_id,
    exerciseSlug: exercise.exercise_slug,
    exerciseName: exercise.exercise_name,
    modality: exercise.modality,
    muscleGroup: exercise.muscle_group,
    equipment: exercise.equipment,
    sets: exercise.sets.map((target) => {
      const distanceInput = kmToDistanceInput(target.target_distance_km, unitSystem);
      return {
        localId: nextLocalId(),
        repsMinInput: target.target_reps_min != null ? String(target.target_reps_min) : '',
        repsMaxInput: target.target_reps_max != null ? String(target.target_reps_max) : '',
        durationInput:
          target.target_duration_seconds != null
            ? formatDuration(target.target_duration_seconds)
            : '',
        distanceInput,
        originalDistanceKm: target.target_distance_km,
        initialDistanceInput: distanceInput,
      };
    }),
  }));
}

/** `null` when the text is not a whole number from 1 to 1000. */
function parseReps(raw: string): number | null {
  const trimmed = raw.trim();
  const reps = /^\d+$/.test(trimmed) ? Number.parseInt(trimmed, 10) : 0;
  return reps >= 1 && reps <= 1000 ? reps : null;
}

function parseStrengthTarget(row: EditableSetRow): WorkoutTemplateSetInput | string {
  const min = parseReps(row.repsMinInput);
  if (min === null) {
    return 'Reps must be a whole number from 1 to 1000.';
  }
  if (!row.repsMaxInput.trim()) {
    return { target_reps_min: min, target_reps_max: null };
  }
  const max = parseReps(row.repsMaxInput);
  if (max === null) {
    return 'Max reps must be a whole number from 1 to 1000, or empty.';
  }
  if (max < min) {
    return 'Max reps cannot be lower than reps.';
  }
  return { target_reps_min: min, target_reps_max: max };
}

function parseCardioTarget(
  row: EditableSetRow,
  unitSystem: UnitSystem,
): WorkoutTemplateSetInput | string {
  let durationSeconds: number | null = null;
  if (row.durationInput.trim()) {
    durationSeconds = parseDurationInput(row.durationInput);
    if (durationSeconds === null) {
      return 'Duration must use MM:SS or H:MM:SS (1s..24h).';
    }
  }

  let distanceKm: number | null = null;
  const distance = row.distanceInput.trim();
  if (
    row.originalDistanceKm !== undefined &&
    distance === (row.initialDistanceInput ?? '').trim()
  ) {
    // Untouched: send the stored value, so unit conversion cannot drift it.
    distanceKm = row.originalDistanceKm;
  } else if (distance) {
    const parsed = parseDecimalInput(distance);
    if (parsed === null || parsed < 0) {
      return `Enter a valid ${getDistanceUnitLabel(unitSystem).toUpperCase()} value.`;
    }
    distanceKm = distanceInputToKm(parsed, unitSystem);
    if (distanceKm !== null && distanceKm > 1000) {
      return 'Distance cannot exceed 1000 km.';
    }
  }

  if (durationSeconds === null && distanceKm === null) {
    return 'Enter a duration, a distance, or both.';
  }
  return { target_duration_seconds: durationSeconds, target_distance_km: distanceKm };
}

export interface TemplateValidation {
  nameError: string | null;
  blocksError: string | null;
  blockErrors: Record<string, string>;
  setErrors: Record<string, string>;
  /** `null` when any error is set. */
  payload: WorkoutTemplateWriteRequest | null;
}

/** Checks the form and builds the request body; errors are keyed by block and set `localId`. */
export function validateTemplate(
  name: string,
  blocks: readonly EditableExerciseBlock[],
  unitSystem: UnitSystem,
): TemplateValidation {
  const trimmedName = name.trim();
  let nextNameError: string | null = null;
  if (!trimmedName) {
    nextNameError = 'Enter a template name.';
  } else if (Array.from(trimmedName).length > MAX_TEMPLATE_NAME_LENGTH) {
    nextNameError = `Name must be ${MAX_TEMPLATE_NAME_LENGTH} characters or fewer.`;
  } else if (CONTROL_CHARS_RE.test(trimmedName)) {
    nextNameError = 'Name cannot contain control characters.';
  }

  const totalSets = blocks.reduce((total, block) => total + block.sets.length, 0);
  let nextBlocksError: string | null = null;
  if (blocks.length === 0) {
    nextBlocksError = 'Add at least one exercise before saving.';
  } else if (totalSets > MAX_SETS_PER_TEMPLATE) {
    nextBlocksError = `A template cannot exceed ${MAX_SETS_PER_TEMPLATE} total sets.`;
  }

  const nextBlockErrors: Record<string, string> = {};
  const nextSetErrors: Record<string, string> = {};
  const exercises = blocks.map((block) => {
    if (block.sets.length > MAX_SETS_PER_EXERCISE) {
      nextBlockErrors[block.localId] =
        `An exercise cannot exceed ${MAX_SETS_PER_EXERCISE} sets.`;
    }
    const sets: WorkoutTemplateSetInput[] = [];
    for (const row of block.sets) {
      const target =
        block.modality === 'strength'
          ? parseStrengthTarget(row)
          : parseCardioTarget(row, unitSystem);
      if (typeof target === 'string') {
        nextSetErrors[row.localId] = target;
      } else {
        sets.push(target);
      }
    }
    return { exercise_id: block.exerciseId, sets };
  });

  const invalid = Boolean(
    nextNameError ||
      nextBlocksError ||
      Object.keys(nextBlockErrors).length > 0 ||
      Object.keys(nextSetErrors).length > 0,
  );
  return {
    nameError: nextNameError,
    blocksError: nextBlocksError,
    blockErrors: nextBlockErrors,
    setErrors: nextSetErrors,
    payload: invalid ? null : { name: trimmedName, exercises },
  };
}
