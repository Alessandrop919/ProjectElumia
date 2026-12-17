import type {
  ExerciseResponse,
  WorkoutSessionDetailResponse,
  WorkoutTemplateDetailResponse,
  WorkoutTemplateSetInput,
  WorkoutTemplateWriteRequest,
} from '@elumia/api-client';
import { type Href, Stack, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/Button';
import { ErrorBanner, parseApiError } from '@/components/ErrorBanner';
import { FormField } from '@/components/FormField';
import { ObservatoryCard } from '@/components/ObservatoryCard';
import { TelemetryTag } from '@/components/TelemetryTag';
import { useAuth } from '@/features/auth/AuthProvider';
import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES, TABULAR_NUMS } from '@/features/theme/tokens';

import { ConfirmModal } from './ConfirmModal';
import { ExerciseBlockCard } from './ExerciseBlockCard';
import { ExercisePickerModal } from './ExercisePickerModal';
import { NumericCell } from './NumericCell';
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

const EMPTY_DRAFT: TemplateDraft = { name: '', exercises: [] };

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

interface EditableSetRow {
  localId: string;
  repsMinInput: string;
  repsMaxInput: string;
  durationInput: string;
  distanceInput: string;
  originalDistanceKm?: number | null;
  initialDistanceInput?: string;
}

interface EditableExerciseBlock {
  localId: string;
  exerciseId: string;
  exerciseSlug: string | null;
  exerciseName: string;
  modality: 'strength' | 'cardio';
  muscleGroup: ExerciseResponse['muscle_group'];
  equipment: ExerciseResponse['equipment'];
  sets: EditableSetRow[];
}

type SetInputField = 'repsMinInput' | 'repsMaxInput' | 'durationInput' | 'distanceInput';

let localIdCounter = 0;

function nextLocalId(): string {
  localIdCounter += 1;
  return `tpl-${localIdCounter}`;
}

function emptySetRow(): EditableSetRow {
  return {
    localId: nextLocalId(),
    repsMinInput: '',
    repsMaxInput: '',
    durationInput: '',
    distanceInput: '',
  };
}

function hydrateBlocks(draft: TemplateDraft, unitSystem: UnitSystem): EditableExerciseBlock[] {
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

interface TemplateEditorProps {
  unitSystem: UnitSystem;
  draft: TemplateDraft;
  submitting: boolean;
  bannerError: string | null;
  onDismissBannerError: () => void;
  onSubmit: (payload: WorkoutTemplateWriteRequest) => void;
  onDirtyChange: (dirty: boolean) => void;
}

function TemplateEditor({
  unitSystem,
  draft,
  submitting,
  bannerError,
  onDismissBannerError,
  onSubmit,
  onDirtyChange,
}: TemplateEditorProps) {
  const { colors } = useTheme();

  const [name, setName] = useState(draft.name);
  const [blocks, setBlocks] = useState(() => hydrateBlocks(draft, unitSystem));
  const [pickerVisible, setPickerVisible] = useState(false);
  const [blockPendingRemoval, setBlockPendingRemoval] = useState<EditableExerciseBlock | null>(
    null,
  );

  const [nameError, setNameError] = useState<string | null>(null);
  const [blocksError, setBlocksError] = useState<string | null>(null);
  const [blockErrors, setBlockErrors] = useState<Record<string, string>>({});
  const [setErrors, setSetErrors] = useState<Record<string, string>>({});
  const [localErrorBanner, setLocalErrorBanner] = useState<string | null>(null);

  const formSnapshot = JSON.stringify([
    name,
    blocks.map((block) => [
      block.exerciseId,
      block.sets.map((row) => [
        row.repsMinInput,
        row.repsMaxInput,
        row.durationInput,
        row.distanceInput,
      ]),
    ]),
  ]);
  const [initialSnapshot] = useState(formSnapshot);
  const isDirty = formSnapshot !== initialSnapshot;

  useEffect(() => {
    onDirtyChange(isDirty);
  }, [isDirty, onDirtyChange]);

  const distanceUnitLabel = getDistanceUnitLabel(unitSystem).toUpperCase();

  const updateBlockSets = (
    blockId: string,
    update: (sets: EditableSetRow[]) => EditableSetRow[],
  ) => {
    setBlocks((prev) =>
      prev.map((block) =>
        block.localId === blockId ? { ...block, sets: update(block.sets) } : block,
      ),
    );
  };

  const clearLimitErrors = () => {
    setBlocksError(null);
    setBlockErrors({});
  };

  const clearSetError = (setId: string) => {
    setSetErrors((prev) => {
      const next = { ...prev };
      delete next[setId];
      return next;
    });
  };

  const handleSelectExercise = (exercise: ExerciseResponse) => {
    setBlocksError(null);
    setBlocks((prev) => [
      ...prev,
      {
        localId: nextLocalId(),
        exerciseId: exercise.id,
        exerciseSlug: exercise.slug,
        exerciseName: exercise.name,
        modality: exercise.modality,
        muscleGroup: exercise.muscle_group,
        equipment: exercise.equipment,
        sets: [emptySetRow()],
      },
    ]);
  };

  const handleMoveBlock = (index: number, direction: -1 | 1) => {
    setBlocks((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(index + direction, 0, moved);
      return copy;
    });
  };

  const removeBlock = (blockId: string) => {
    clearLimitErrors();
    setBlocks((prev) => prev.filter((block) => block.localId !== blockId));
  };

  const handleRemoveBlock = (block: EditableExerciseBlock) => {
    const hasValues = block.sets.some((row) =>
      [row.repsMinInput, row.repsMaxInput, row.durationInput, row.distanceInput].some(
        (value) => value.trim().length > 0,
      ),
    );
    if (hasValues) {
      setBlockPendingRemoval(block);
      return;
    }
    removeBlock(block.localId);
  };

  const handleAddSet = (blockId: string) => {
    clearLimitErrors();
    updateBlockSets(blockId, (sets) => [
      ...sets,
      { ...sets[sets.length - 1], localId: nextLocalId() },
    ]);
  };

  const handleRemoveSet = (blockId: string, setId: string) => {
    clearLimitErrors();
    clearSetError(setId);
    updateBlockSets(blockId, (sets) => sets.filter((row) => row.localId !== setId));
  };

  const updateSetField = (
    blockId: string,
    setId: string,
    field: SetInputField,
    value: string,
  ) => {
    clearSetError(setId);
    updateBlockSets(blockId, (sets) =>
      sets.map((row) => (row.localId === setId ? { ...row, [field]: value } : row)),
    );
  };

  const handleSave = () => {
    if (submitting) {
      return;
    }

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

    setNameError(nextNameError);
    setBlocksError(nextBlocksError);
    setBlockErrors(nextBlockErrors);
    setSetErrors(nextSetErrors);

    if (
      nextNameError ||
      nextBlocksError ||
      Object.keys(nextBlockErrors).length > 0 ||
      Object.keys(nextSetErrors).length > 0
    ) {
      onDismissBannerError();
      setLocalErrorBanner('Fix the highlighted fields before saving.');
      return;
    }

    setLocalErrorBanner(null);
    onSubmit({ name: trimmedName, exercises });
  };

  return (
    <KeyboardAvoidingView
      testID="template-editor"
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        <View style={styles.contentColumn}>
          <ErrorBanner
            message={localErrorBanner ?? bannerError}
            testID="template-editor-error-banner"
            onDismiss={() => {
              setLocalErrorBanner(null);
              onDismissBannerError();
            }}
          />

          <FormField
            label="Template Name"
            value={name}
            onChangeText={(nextName) => {
              setName(nextName);
              setNameError(null);
            }}
            placeholder="Push Day · Hypertrophy"
            autoCapitalize="sentences"
            maxLength={MAX_TEMPLATE_NAME_LENGTH}
            editable={!submitting}
            error={nameError}
            testID="template-name-input"
          />

          {blocksError ? (
            <Text
              accessibilityRole="alert"
              testID="template-blocks-error"
              style={[styles.errorText, { color: colors.dangerText }]}
            >
              {blocksError}
            </Text>
          ) : null}

          {blocks.length === 0 ? (
            <ObservatoryCard code="BLK.00 // NO EXERCISES" testID="template-empty-blocks-card">
              <TelemetryTag label="status" value="empty" tone="muted" />
              <Text style={[styles.copy, { color: colors.inkSecondary }]}>
                Add strength or cardio exercises to set targets for this template.
              </Text>
            </ObservatoryCard>
          ) : (
            blocks.map((block, blockIndex) => {
              const isStrength = block.modality === 'strength';
              const columns: {
                field: SetInputField;
                id: string;
                header: string;
                label: string;
                unit: string;
                placeholder: string;
                keyboardType: 'number-pad' | 'decimal-pad' | 'numbers-and-punctuation';
              }[] = isStrength
                ? [
                    {
                      field: 'repsMinInput',
                      id: 'reps',
                      header: 'REPS',
                      label: 'reps',
                      unit: 'REPS',
                      placeholder: '8',
                      keyboardType: 'number-pad',
                    },
                    {
                      field: 'repsMaxInput',
                      id: 'reps-max',
                      header: 'MAX',
                      label: 'maximum reps, optional',
                      unit: 'REPS',
                      placeholder: '—',
                      keyboardType: 'number-pad',
                    },
                  ]
                : [
                    {
                      field: 'durationInput',
                      id: 'duration',
                      header: 'MIN:SEC',
                      label: 'duration',
                      unit: 'M:S',
                      placeholder: '25:00',
                      keyboardType: 'numbers-and-punctuation',
                    },
                    {
                      field: 'distanceInput',
                      id: 'distance',
                      header: distanceUnitLabel,
                      label: 'distance',
                      unit: distanceUnitLabel,
                      placeholder: '0',
                      keyboardType: 'decimal-pad',
                    },
                  ];

              return (
                <ExerciseBlockCard
                  key={block.localId}
                  block={block}
                  index={blockIndex}
                  blockCount={blocks.length}
                  disabled={submitting}
                  onMove={(direction) => handleMoveBlock(blockIndex, direction)}
                  onRemove={() => handleRemoveBlock(block)}
                >
                  <View style={[styles.setRow, styles.tableHeader, { borderBottomColor: colors.hairline }]}>
                    <Text style={[styles.colIndex, styles.headerText, { color: colors.inkMuted }]}>
                      #
                    </Text>
                    {columns.map((column) => (
                      <Text
                        key={column.id}
                        style={[styles.colValue, styles.headerText, { color: colors.inkMuted }]}
                      >
                        {column.header}
                      </Text>
                    ))}
                    <Text style={[styles.colRemove, styles.headerText, { color: colors.inkMuted }]}>
                      ×
                    </Text>
                  </View>

                  {block.sets.map((row, setIndex) => {
                    const rowError = setErrors[row.localId];
                    const canRemove = block.sets.length > 1 && !submitting;
                    const testIDPrefix = `block-${blockIndex}-set-${setIndex}`;

                    return (
                      <View key={row.localId} style={styles.setRowWrapper}>
                        <View style={styles.setRow}>
                          <Text
                            style={[
                              styles.colIndex,
                              styles.setNumberText,
                              { color: colors.inkSecondary },
                            ]}
                          >
                            {setIndex + 1}
                          </Text>

                          {columns.map((column) => (
                            <NumericCell
                              key={column.id}
                              testID={`${testIDPrefix}-${column.id}`}
                              accessibilityLabel={`${block.exerciseName} set ${setIndex + 1} ${column.label}`}
                              value={row[column.field]}
                              onChangeText={(text) =>
                                updateSetField(block.localId, row.localId, column.field, text)
                              }
                              keyboardType={column.keyboardType}
                              placeholder={column.placeholder}
                              editable={!submitting}
                              unit={column.unit}
                              invalid={Boolean(rowError)}
                              style={styles.colValue}
                            />
                          ))}

                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`Remove set ${setIndex + 1} from ${block.exerciseName}`}
                            accessibilityState={{ disabled: !canRemove }}
                            disabled={!canRemove}
                            testID={`${testIDPrefix}-remove`}
                            onPress={() => handleRemoveSet(block.localId, row.localId)}
                            style={[
                              styles.colRemove,
                              styles.removeSetButton,
                              { borderColor: colors.hairline, backgroundColor: colors.surface },
                              !canRemove && styles.disabledControl,
                            ]}
                          >
                            <Text style={[styles.removeSetText, { color: colors.inkSecondary }]}>
                              ×
                            </Text>
                          </Pressable>
                        </View>

                        {rowError ? (
                          <Text
                            accessibilityRole="alert"
                            testID={`${testIDPrefix}-error`}
                            style={[styles.errorText, { color: colors.dangerText }]}
                          >
                            {rowError}
                          </Text>
                        ) : null}
                      </View>
                    );
                  })}

                  {blockErrors[block.localId] ? (
                    <Text
                      accessibilityRole="alert"
                      testID={`block-${blockIndex}-error`}
                      style={[styles.errorText, { color: colors.dangerText }]}
                    >
                      {blockErrors[block.localId]}
                    </Text>
                  ) : null}

                  <Button
                    label="+ Add Set"
                    variant="ghost"
                    size="sm"
                    disabled={submitting}
                    testID={`block-${blockIndex}-add-set`}
                    onPress={() => handleAddSet(block.localId)}
                  />
                </ExerciseBlockCard>
              );
            })
          )}
        </View>
      </ScrollView>

      <View
        style={[
          styles.stickyFooter,
          { backgroundColor: colors.surface, borderTopColor: colors.hairline },
        ]}
      >
        <View style={styles.footerColumn}>
          <Button
            label="+ Exercise"
            variant="secondary"
            disabled={submitting}
            testID="template-add-exercise-button"
            onPress={() => setPickerVisible(true)}
            style={styles.footerButton}
          />
          <Button
            label="Save"
            variant="primary"
            loading={submitting}
            disabled={submitting}
            testID="template-save-button"
            onPress={handleSave}
            style={styles.footerButton}
          />
        </View>
      </View>

      <ExercisePickerModal
        visible={pickerVisible}
        onClose={() => setPickerVisible(false)}
        onSelectExercise={handleSelectExercise}
      />

      <ConfirmModal
        visible={blockPendingRemoval !== null}
        code="CONFIRM // REMOVE"
        title="Remove exercise?"
        body={`${blockPendingRemoval?.exerciseName ?? 'This exercise'} and its sets will be removed from this template.`}
        cancelLabel="Keep"
        confirmLabel="Remove"
        testIDPrefix="template-remove-exercise"
        onCancel={() => setBlockPendingRemoval(null)}
        onConfirm={() => {
          if (blockPendingRemoval) {
            removeBlock(blockPendingRemoval.localId);
          }
          setBlockPendingRemoval(null);
        }}
      />
    </KeyboardAvoidingView>
  );
}

export interface TemplateEditorScreenProps {
  testID: string;
  kicker: string;
  title: string;
  discardTitle: string;
  discardBody: string;
  /** Builds the starting values; omitted for an empty form. Must be referentially stable. */
  loadDraft?: () => Promise<TemplateDraft>;
  save: (payload: WorkoutTemplateWriteRequest) => Promise<{
    data?: WorkoutTemplateDetailResponse;
    error?: unknown;
    response?: Response;
  }>;
  onSaved: (templateId: string) => void;
  /** Where Back goes when there is no screen below (direct URL). */
  fallbackHref: string;
}

const SAVE_ERROR = 'Unable to save template. Check your connection and try again.';
const LOAD_ERROR = 'Unable to load template. Check your connection and try again.';

/** Editor route shell: header, loading, saving, and the unsaved-changes guard. */
export function TemplateEditorScreen({
  testID,
  kicker,
  title,
  discardTitle,
  discardBody,
  loadDraft,
  save,
  onSaved,
  fallbackHref,
}: TemplateEditorScreenProps) {
  const router = useRouter();
  const { me } = useAuth();
  const { colors } = useTheme();
  const unitSystem = me?.profile?.unit_system ?? 'metric';

  const [draft, setDraft] = useState<TemplateDraft | null>(loadDraft ? null : EMPTY_DRAFT);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [discardVisible, setDiscardVisible] = useState(false);
  const inFlightRef = useRef(false);
  const navigatingRef = useRef(false);

  const fetchDraft = useCallback(
    async (isCancelled: () => boolean = () => false) => {
      if (!loadDraft) {
        return;
      }
      try {
        const loaded = await loadDraft();
        if (!isCancelled()) {
          setDraft(loaded);
        }
      } catch (err) {
        if (isCancelled()) {
          return;
        }
        if (err instanceof DraftNotFoundError) {
          setNotFound(err.message);
        } else {
          setLoadError(parseApiError(err, LOAD_ERROR).message);
        }
      }
    },
    [loadDraft],
  );

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => fetchDraft(() => cancelled));
    return () => {
      cancelled = true;
    };
  }, [fetchDraft]);

  useFocusEffect(
    useCallback(() => {
      // react-native-web has no BackHandler and logs an error when it is used.
      if (Platform.OS === 'web') {
        return;
      }
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        // A save in flight: swallow Back, there is nothing safe to offer yet.
        if (inFlightRef.current) {
          return true;
        }
        if (!dirty || navigatingRef.current) {
          return false;
        }
        setDiscardVisible(true);
        return true;
      });
      return () => subscription.remove();
    }, [dirty]),
  );

  const handleSubmit = async (payload: WorkoutTemplateWriteRequest) => {
    if (inFlightRef.current || navigatingRef.current) {
      return;
    }

    inFlightRef.current = true;
    setSubmitting(true);
    setBannerError(null);

    try {
      const result = await save(payload);
      if (result.data) {
        navigatingRef.current = true;
        onSaved(result.data.id);
        return;
      }
      if (result.response?.status !== 401) {
        setBannerError(parseApiError(result.error, SAVE_ERROR).message);
      }
    } catch (err) {
      setBannerError(parseApiError(err, SAVE_ERROR).message);
    } finally {
      if (!navigatingRef.current) {
        inFlightRef.current = false;
        setSubmitting(false);
      }
    }
  };

  const leave = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace(fallbackHref as Href);
    }
  };

  return (
    <SafeAreaView testID={testID} style={[styles.root, { backgroundColor: colors.void }]}>
      <Stack.Screen options={{ gestureEnabled: !dirty && !submitting }} />
      <View style={[styles.topBar, { borderBottomColor: colors.hairline }]}>
        <View style={styles.topBarInner}>
          <Button
            label="← Back"
            variant="ghost"
            size="sm"
            disabled={submitting}
            testID="template-editor-back-button"
            onPress={() => {
              if (dirty) {
                setDiscardVisible(true);
                return;
              }
              leave();
            }}
          />
          <View style={styles.titleBlock}>
            <Text style={[styles.kicker, { color: colors.inkMuted }]}>{kicker}</Text>
            <Text accessibilityRole="header" style={[styles.title, { color: colors.inkPrimary }]}>
              {title}
            </Text>
          </View>
        </View>
      </View>

      {draft ? (
        <TemplateEditor
          unitSystem={unitSystem}
          draft={draft}
          submitting={submitting}
          bannerError={bannerError}
          onDismissBannerError={() => setBannerError(null)}
          onSubmit={(payload) => void handleSubmit(payload)}
          onDirtyChange={setDirty}
        />
      ) : notFound ? (
        <View style={styles.errorState}>
          <ErrorBanner message={notFound} testID="template-editor-not-found" />
        </View>
      ) : loadError ? (
        <View style={styles.errorState}>
          <ErrorBanner
            message={loadError}
            testID="template-editor-load-error"
            onRetry={() => {
              setLoadError(null);
              void fetchDraft();
            }}
          />
        </View>
      ) : (
        <View style={styles.centerState} testID="template-editor-loading">
          <ActivityIndicator size="small" color={colors.brandAmber} />
        </View>
      )}

      <ConfirmModal
        visible={discardVisible}
        code="GUARD // UNSAVED INPUT"
        title={discardTitle}
        body={discardBody}
        cancelLabel="Keep editing"
        confirmLabel="Discard"
        testIDPrefix="template-discard-changes"
        onCancel={() => setDiscardVisible(false)}
        onConfirm={() => {
          setDiscardVisible(false);
          leave();
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  topBar: {
    borderBottomWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  topBarInner: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  titleBlock: {
    flex: 1,
    gap: 2,
  },
  kicker: {
    fontFamily: FONT_FAMILIES.monoMedium,
    fontSize: 10,
    lineHeight: 14,
    letterSpacing: 0.7,
    ...TABULAR_NUMS,
  },
  title: {
    fontFamily: FONT_FAMILIES.sansSemiBold,
    fontSize: 18,
    lineHeight: 24,
  },
  errorState: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    padding: 16,
  },
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 24,
  },
  contentColumn: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    gap: 14,
  },
  copy: {
    fontFamily: FONT_FAMILIES.sansRegular,
    fontSize: 13,
    lineHeight: 18,
  },
  errorText: {
    fontFamily: FONT_FAMILIES.sansMedium,
    fontSize: 12,
    lineHeight: 17,
  },
  tableHeader: {
    borderBottomWidth: 1,
    paddingBottom: 5,
  },
  headerText: {
    fontFamily: FONT_FAMILIES.monoMedium,
    fontSize: 10,
    lineHeight: 14,
    letterSpacing: 0.5,
    textAlign: 'center',
    ...TABULAR_NUMS,
  },
  setRowWrapper: {
    gap: 4,
  },
  setRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  colIndex: {
    width: 22,
    textAlign: 'center',
  },
  colValue: {
    flex: 1,
  },
  colRemove: {
    width: 30,
  },
  setNumberText: {
    fontFamily: FONT_FAMILIES.monoSemiBold,
    fontSize: 12,
    lineHeight: 16,
    ...TABULAR_NUMS,
  },
  removeSetButton: {
    minHeight: 38,
    borderWidth: 1,
    borderRadius: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  removeSetText: {
    fontFamily: FONT_FAMILIES.monoSemiBold,
    fontSize: 14,
    lineHeight: 18,
  },
  disabledControl: {
    opacity: 0.4,
  },
  stickyFooter: {
    borderTopWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  footerColumn: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    flexDirection: 'row',
    gap: 10,
  },
  footerButton: {
    flex: 1,
  },
});
