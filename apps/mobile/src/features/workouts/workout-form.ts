import type {
  ExerciseResponse,
  WorkoutSessionDetailResponse,
  WorkoutSessionCreateRequest,
  WorkoutSetInput,
  WorkoutTemplateDetailResponse,
} from '@elumia/api-client';

import {
  distanceInputToKm,
  formatDuration,
  getDistanceUnitLabel,
  getWeightUnitLabel,
  kgToWeightInput,
  kmToDistanceInput,
  minutesInputToSeconds,
  parseDecimalInput,
  parseDurationInput,
  type UnitSystem,
  weightInputToKg,
} from './units';
import type { WorkoutSetField } from './WorkoutExerciseBlock';

export interface EditableSetRow {
  localId: string;
  repsInput: string;
  weightInput: string;
  durationInput: string;
  distanceInput: string;
  rpeInput: string;
  /** Template target shown as the reps placeholder, e.g. `5` or `8-12`. */
  repsHint?: string;
  originalWeightKg?: number | null;
  initialWeightInput?: string;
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
  showRpe: boolean;
  sets: EditableSetRow[];
}

export const MAX_TITLE_LENGTH = 120;
export const MAX_NOTES_LENGTH = 2000;
const MAX_SETS_PER_SESSION = 200;
const MAX_FUTURE_CLOCK_SKEW_MS = 5 * 60 * 1000;

export function formatLocalDatePart(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatLocalTimePart(date: Date): string {
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

function parseLocalDateTimeInputs(dateStr: string, timeStr: string): Date | null {
  const dateMatch = dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const timeMatch = timeStr.trim().match(/^(\d{2}):(\d{2})$/);
  if (!dateMatch || !timeMatch) {
    return null;
  }

  const year = Number.parseInt(dateMatch[1], 10);
  const month = Number.parseInt(dateMatch[2], 10);
  const day = Number.parseInt(dateMatch[3], 10);
  const hours = Number.parseInt(timeMatch[1], 10);
  const minutes = Number.parseInt(timeMatch[2], 10);

  if (month < 1 || month > 12 || day < 1 || day > 31 || hours > 23 || minutes > 59) {
    return null;
  }

  const parsed = new Date(year, month - 1, day, hours, minutes, 0, 0);
  if (
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month - 1 ||
    parsed.getDate() !== day ||
    parsed.getHours() !== hours ||
    parsed.getMinutes() !== minutes
  ) {
    return null;
  }
  return parsed;
}

let localIdCounter = 0;

export function nextLocalId(): string {
  localIdCounter += 1;
  return `wk-${localIdCounter}`;
}

export function resolveInitialDate(performedAt: string | undefined): Date {
  if (performedAt) {
    const parsed = new Date(performedAt);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed;
    }
  }
  return new Date();
}

export function hydrateBlocksFromSession(
  session: WorkoutSessionDetailResponse | undefined,
  unitSystem: UnitSystem,
): EditableExerciseBlock[] {
  if (!session || session.sets.length === 0) {
    return [];
  }

  const sorted = [...session.sets].sort((a, b) =>
    a.entry_order !== b.entry_order
      ? a.entry_order - b.entry_order
      : a.set_number - b.set_number,
  );

  const grouped = new Map<string, EditableExerciseBlock>();
  for (const row of sorted) {
    const key = `${row.entry_order}:${row.exercise_id}`;
    let block = grouped.get(key);
    if (!block) {
      block = {
        localId: nextLocalId(),
        exerciseId: row.exercise_id,
        exerciseSlug: row.exercise_slug,
        exerciseName: row.exercise_name,
        modality: row.modality,
        muscleGroup: row.muscle_group,
        equipment: row.equipment,
        showRpe: false,
        sets: [],
      };
      grouped.set(key, block);
    }

    if (row.rpe != null) {
      block.showRpe = true;
    }

    const initialWeightInput = kgToWeightInput(row.weight_kg, unitSystem);
    const initialDistanceInput = kmToDistanceInput(row.distance_km, unitSystem);

    block.sets.push({
      localId: nextLocalId(),
      repsInput: row.reps != null ? String(row.reps) : '',
      weightInput: initialWeightInput,
      durationInput: row.duration_seconds != null ? formatDuration(row.duration_seconds) : '',
      distanceInput: initialDistanceInput,
      rpeInput: row.rpe != null ? String(row.rpe) : '',
      originalWeightKg: row.weight_kg,
      initialWeightInput,
      originalDistanceKm: row.distance_km,
      initialDistanceInput,
    });
  }

  return Array.from(grouped.values());
}

export function hydrateBlocksFromTemplate(
  template: WorkoutTemplateDetailResponse,
  unitSystem: UnitSystem,
): EditableExerciseBlock[] {
  return template.exercises.map((exercise) => ({
    localId: nextLocalId(),
    exerciseId: exercise.exercise_id,
    exerciseSlug: exercise.exercise_slug,
    exerciseName: exercise.exercise_name,
    modality: exercise.modality,
    muscleGroup: exercise.muscle_group,
    equipment: exercise.equipment,
    showRpe: false,
    sets: exercise.sets.map((target) => {
      const initialWeightInput = kgToWeightInput(target.suggested_weight_kg, unitSystem);
      const initialDistanceInput = kmToDistanceInput(target.target_distance_km, unitSystem);
      const { target_reps_min: min, target_reps_max: max } = target;
      return {
        localId: nextLocalId(),
        // Reps are logged, not copied: the target is only a hint.
        repsInput: '',
        repsHint: min == null ? undefined : max != null && max !== min ? `${min}-${max}` : `${min}`,
        weightInput: initialWeightInput,
        durationInput:
          target.target_duration_seconds != null
            ? formatDuration(target.target_duration_seconds)
            : '',
        distanceInput: initialDistanceInput,
        rpeInput: '',
        originalWeightKg: target.suggested_weight_kg,
        initialWeightInput,
        originalDistanceKm: target.target_distance_km,
        initialDistanceInput,
      };
    }),
  }));
}

// Block operations: each returns a new list and leaves the one it is given untouched.

/** Appends the exercise with one empty set. */
export function addExerciseBlock(
  blocks: readonly EditableExerciseBlock[],
  exercise: ExerciseResponse,
): EditableExerciseBlock[] {
  const emptyRow: EditableSetRow = {
    localId: nextLocalId(),
    repsInput: '',
    weightInput: '',
    durationInput: '',
    distanceInput: '',
    rpeInput: '',
  };
  return [
    ...blocks,
    {
      localId: nextLocalId(),
      exerciseId: exercise.id,
      exerciseSlug: exercise.slug,
      exerciseName: exercise.name,
      modality: exercise.modality,
      muscleGroup: exercise.muscle_group,
      equipment: exercise.equipment,
      showRpe: false,
      sets: [emptyRow],
    },
  ];
}

/** Moves a block one place; a move past either end changes nothing. */
export function moveBlock(
  blocks: readonly EditableExerciseBlock[],
  index: number,
  direction: -1 | 1,
): EditableExerciseBlock[] {
  const next = [...blocks];
  const target = index + direction;
  if (index < 0 || index >= next.length || target < 0 || target >= next.length) {
    return next;
  }
  const [moved] = next.splice(index, 1);
  next.splice(target, 0, moved);
  return next;
}

export function updateBlock(
  blocks: readonly EditableExerciseBlock[],
  blockId: string,
  update: (block: EditableExerciseBlock) => EditableExerciseBlock,
): EditableExerciseBlock[] {
  return blocks.map((block) => (block.localId === blockId ? update(block) : block));
}

/** A new set starts as a copy of the last one. */
export function addSet(
  blocks: readonly EditableExerciseBlock[],
  blockId: string,
): EditableExerciseBlock[] {
  return updateBlock(blocks, blockId, (block) => ({
    ...block,
    sets: [...block.sets, { ...block.sets[block.sets.length - 1], localId: nextLocalId() }],
  }));
}

/** A block keeps its only set: it is removed as a whole instead. */
export function removeSet(
  blocks: readonly EditableExerciseBlock[],
  blockId: string,
  setId: string,
): EditableExerciseBlock[] {
  return updateBlock(blocks, blockId, (block) =>
    block.sets.length > 1
      ? { ...block, sets: block.sets.filter((row) => row.localId !== setId) }
      : block,
  );
}

export function changeSet(
  blocks: readonly EditableExerciseBlock[],
  blockId: string,
  setId: string,
  field: WorkoutSetField,
  value: string,
): EditableExerciseBlock[] {
  return updateBlock(blocks, blockId, (block) => ({
    ...block,
    sets: block.sets.map((row) => (row.localId === setId ? { ...row, [field]: value } : row)),
  }));
}

export function isWeightMissing(weightInput: string): boolean {
  const trimmed = weightInput.trim();
  return trimmed.length === 0 || parseDecimalInput(trimmed) === 0;
}

/** `8`, or `6-8` when the values differ. Empty, unreadable, and zero values are left out. */
function summarizeRange(
  values: readonly (number | null)[],
  format: (value: number) => string = String,
): string {
  const filled = values.filter((value): value is number => value !== null && value > 0);
  if (filled.length === 0) {
    return '';
  }
  const min = format(Math.min(...filled));
  const max = format(Math.max(...filled));
  return min === max ? min : `${min}-${max}`;
}

/**
 * One line for a collapsed exercise, such as `4 × 8 · 80 kg` or `25:00 · 5 km`; empty when no set
 * has a value. The inputs are already in the user's units.
 */
export function summarizeBlock(
  { modality, sets }: Pick<EditableExerciseBlock, 'modality' | 'sets'>,
  unitSystem: UnitSystem,
): string {
  let parts: string[];
  if (modality === 'strength') {
    const reps = summarizeRange(sets.map((set) => parseDecimalInput(set.repsInput)));
    const weight = summarizeRange(sets.map((set) => parseDecimalInput(set.weightInput)));
    parts = [
      reps && `${sets.length} × ${reps}`,
      weight && `${weight} ${getWeightUnitLabel(unitSystem)}`,
    ];
  } else {
    const duration = summarizeRange(
      sets.map((set) => parseDurationInput(set.durationInput)),
      formatDuration,
    );
    const distance = summarizeRange(sets.map((set) => parseDecimalInput(set.distanceInput)));
    parts = [duration, distance && `${distance} ${getDistanceUnitLabel(unitSystem)}`];
  }
  return parts.filter(Boolean).join(' · ');
}

export interface WorkoutFormValues {
  title: string;
  dateInput: string;
  timeInput: string;
  /** An untouched date and time are not sent. */
  performedAtTouched: boolean;
  durationMinutesInput: string;
  notes: string;
  blocks: readonly EditableExerciseBlock[];
}

export interface WorkoutValidation {
  titleError: string | null;
  dateTimeError: string | null;
  durationError: string | null;
  notesError: string | null;
  blocksError: string | null;
  setErrors: Record<string, string>;
  /** `null` when any error is set. */
  payload: WorkoutSessionCreateRequest | null;
}

/** Checks the form and builds the request body; set errors are keyed by set `localId`. */
export function validateWorkout(
  {
    title,
    dateInput,
    timeInput,
    performedAtTouched,
    durationMinutesInput,
    notes,
    blocks,
  }: WorkoutFormValues,
  unitSystem: UnitSystem,
  templateId?: string,
): WorkoutValidation {
  const weightUnitLabel = getWeightUnitLabel(unitSystem).toUpperCase();
  const distanceUnitLabel = getDistanceUnitLabel(unitSystem).toUpperCase();

  let hasError = false;
  const nextSetErrors: Record<string, string> = {};

  const trimmedTitle = title.trim();
  let titleError: string | null = null;
  if (!trimmedTitle) {
    titleError = 'Enter a workout title.';
    hasError = true;
  } else if (trimmedTitle.length > MAX_TITLE_LENGTH) {
    titleError = `Title must be ${MAX_TITLE_LENGTH} characters or fewer.`;
    hasError = true;
  }

  let resolvedPerformedAt: string | undefined;
  let dateTimeError: string | null = null;
  if (performedAtTouched) {
    const parsedDate = parseLocalDateTimeInputs(dateInput, timeInput);
    if (!parsedDate) {
      dateTimeError = 'Use YYYY-MM-DD and 24-hour HH:MM format.';
      hasError = true;
    } else if (parsedDate.getTime() > Date.now() + MAX_FUTURE_CLOCK_SKEW_MS) {
      dateTimeError = 'Workout date/time cannot be more than 5 minutes in the future.';
      hasError = true;
    } else {
      resolvedPerformedAt = parsedDate.toISOString();
    }
  }

  let resolvedDurationSeconds: number | null = null;
  let durationError: string | null = null;
  if (durationMinutesInput.trim().length > 0) {
    const parsedMins = minutesInputToSeconds(durationMinutesInput);
    if (parsedMins === null) {
      durationError = 'Enter whole minutes between 0 and 1440.';
      hasError = true;
    } else {
      resolvedDurationSeconds = parsedMins;
    }
  }

  const trimmedNotes = notes.trim();
  let notesError: string | null = null;
  if (trimmedNotes.length > MAX_NOTES_LENGTH) {
    notesError = `Notes must be ${MAX_NOTES_LENGTH} characters or fewer.`;
    hasError = true;
  }

  let blocksError: string | null = null;
  if (blocks.length === 0) {
    blocksError = 'Add at least one exercise before saving.';
    hasError = true;
  } else {
    const totalSets = blocks.reduce((acc, blk) => acc + blk.sets.length, 0);
    if (totalSets > MAX_SETS_PER_SESSION) {
      blocksError = `A workout cannot exceed ${MAX_SETS_PER_SESSION} total sets.`;
      hasError = true;
    }
  }

  const serializedSets: WorkoutSetInput[] = [];

  blocks.forEach((block, blockIndex) => {
    block.sets.forEach((row, setIndex) => {
      let rpeValue: number | null = null;
      if (block.showRpe && row.rpeInput.trim().length > 0) {
        const parsedRpe = parseDecimalInput(row.rpeInput);
        if (
          parsedRpe === null ||
          parsedRpe < 1 ||
          parsedRpe > 10 ||
          Math.round(parsedRpe * 2) !== parsedRpe * 2
        ) {
          nextSetErrors[row.localId] = 'RPE must be between 1.0 and 10.0 in 0.5 steps.';
          hasError = true;
        } else {
          rpeValue = Math.round(parsedRpe * 10) / 10;
        }
      }

      if (block.modality === 'strength') {
        const repsTrimmed = row.repsInput.trim();
        const repsValidInt = /^\d+$/.test(repsTrimmed);
        const repsNum = repsValidInt ? Number.parseInt(repsTrimmed, 10) : Number.NaN;
        if (!repsValidInt || !Number.isSafeInteger(repsNum) || repsNum < 1 || repsNum > 1000) {
          nextSetErrors[row.localId] =
            nextSetErrors[row.localId] ?? 'Reps must be a whole number from 1 to 1000.';
          hasError = true;
        }

        let weightKg: number | null = null;
        const weightTrimmed = row.weightInput.trim();
        if (
          row.originalWeightKg !== undefined &&
          weightTrimmed === (row.initialWeightInput ?? '').trim()
        ) {
          weightKg = row.originalWeightKg;
        } else if (weightTrimmed.length > 0) {
          const parsedWeight = parseDecimalInput(weightTrimmed);
          if (parsedWeight === null || parsedWeight < 0) {
            nextSetErrors[row.localId] =
              nextSetErrors[row.localId] ??
              `Enter a valid ${weightUnitLabel} value (0 or blank for BW).`;
            hasError = true;
          } else {
            const convertedKg = weightInputToKg(parsedWeight, unitSystem);
            if (convertedKg !== null && convertedKg > 2000) {
              nextSetErrors[row.localId] =
                nextSetErrors[row.localId] ?? 'Weight cannot exceed 2000 kg.';
              hasError = true;
            } else {
              weightKg = convertedKg;
            }
          }
        }

        if (!nextSetErrors[row.localId]) {
          serializedSets.push({
            exercise_id: block.exerciseId,
            entry_order: blockIndex,
            set_number: setIndex + 1,
            reps: repsNum,
            weight_kg: weightKg,
            rpe: rpeValue,
          });
        }
      } else {
        const durationSeconds = parseDurationInput(row.durationInput);
        if (durationSeconds === null) {
          nextSetErrors[row.localId] =
            nextSetErrors[row.localId] ?? 'Duration must use MM:SS or H:MM:SS (1s..24h).';
          hasError = true;
        }

        let distanceKm: number | null = null;
        const distanceTrimmed = row.distanceInput.trim();
        if (
          row.originalDistanceKm !== undefined &&
          distanceTrimmed === (row.initialDistanceInput ?? '').trim()
        ) {
          distanceKm = row.originalDistanceKm;
        } else if (distanceTrimmed.length > 0) {
          const parsedDist = parseDecimalInput(distanceTrimmed);
          if (parsedDist === null || parsedDist < 0) {
            nextSetErrors[row.localId] =
              nextSetErrors[row.localId] ??
              `Enter a valid ${distanceUnitLabel} value (0 or blank for duration-only).`;
            hasError = true;
          } else {
            const convertedKm = distanceInputToKm(parsedDist, unitSystem);
            if (convertedKm !== null && convertedKm > 1000) {
              nextSetErrors[row.localId] =
                nextSetErrors[row.localId] ?? 'Distance cannot exceed 1000 km.';
              hasError = true;
            } else {
              distanceKm = convertedKm;
            }
          }
        }

        if (!nextSetErrors[row.localId] && durationSeconds !== null) {
          serializedSets.push({
            exercise_id: block.exerciseId,
            entry_order: blockIndex,
            set_number: setIndex + 1,
            duration_seconds: durationSeconds,
            distance_km: distanceKm,
            rpe: rpeValue,
          });
        }
      }
    });
  });

  const errors = {
    titleError,
    dateTimeError,
    durationError,
    notesError,
    blocksError,
    setErrors: nextSetErrors,
  };
  if (hasError) {
    return { ...errors, payload: null };
  }

  const payload: WorkoutSessionCreateRequest = {
    title: trimmedTitle,
    duration_seconds: resolvedDurationSeconds,
    notes: trimmedNotes ? trimmedNotes : null,
    sets: serializedSets,
  };

  if (resolvedPerformedAt) {
    payload.performed_at = resolvedPerformedAt;
  }

  if (templateId !== undefined) {
    payload.template_id = templateId;
  }

  return { ...errors, payload };
}
