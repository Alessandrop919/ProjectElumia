import type {
  ExerciseResponse,
  WorkoutSessionDetailResponse,
  WorkoutSessionWriteRequest,
  WorkoutSetInput,
} from '@elumia/api-client';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { Button } from '@/components/Button';
import { ErrorBanner } from '@/components/ErrorBanner';
import { FormField } from '@/components/FormField';
import { ObservatoryCard } from '@/components/ObservatoryCard';
import { TelemetryTag } from '@/components/TelemetryTag';
import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES, TABULAR_NUMS } from '@/features/theme/tokens';

import { ConfirmModal } from './ConfirmModal';
import { ExerciseArtworkThumbnail, getSeriesColor } from './exercise-artwork';
import { ExercisePickerModal } from './ExercisePickerModal';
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
  secondsToMinutesInput,
  type UnitSystem,
  weightInputToKg,
} from './units';

export interface WorkoutEditorProps {
  mode: 'create' | 'edit';
  unitSystem: UnitSystem;
  initialSession?: WorkoutSessionDetailResponse;
  submitting?: boolean;
  bannerError?: string | null;
  onDismissBannerError?: () => void;
  onSubmit: (payload: WorkoutSessionWriteRequest) => Promise<void>;
  /** Reports whether the form differs from what it was first rendered with. */
  onDirtyChange?: (dirty: boolean) => void;
  topSlot?: React.ReactNode;
  testID?: string;
}

interface EditableSetRow {
  localId: string;
  repsInput: string;
  weightInput: string;
  durationInput: string;
  distanceInput: string;
  rpeInput: string;
  originalWeightKg?: number | null;
  initialWeightInput?: string;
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
  showRpe: boolean;
  sets: EditableSetRow[];
}

const MAX_TITLE_LENGTH = 120;
const MAX_NOTES_LENGTH = 2000;
const MAX_SETS_PER_SESSION = 200;
const MAX_FUTURE_CLOCK_SKEW_MS = 5 * 60 * 1000;

function formatLocalDatePart(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatLocalTimePart(date: Date): string {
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

function nextLocalId(): string {
  localIdCounter += 1;
  return `wk-${localIdCounter}`;
}

function resolveInitialDate(performedAt: string | undefined): Date {
  if (performedAt) {
    const parsed = new Date(performedAt);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed;
    }
  }
  return new Date();
}

function hydrateBlocksFromSession(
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

export function WorkoutEditor({
  mode,
  unitSystem,
  initialSession,
  submitting = false,
  bannerError,
  onDismissBannerError,
  onSubmit,
  onDirtyChange,
  topSlot,
  testID = 'workout-editor',
}: WorkoutEditorProps) {
  const { colors, resolvedScheme } = useTheme();
  const isDark = resolvedScheme === 'dark';

  const [title, setTitle] = useState(() => initialSession?.title ?? '');
  const [dateInput, setDateInput] = useState(() =>
    formatLocalDatePart(resolveInitialDate(initialSession?.performed_at)),
  );
  const [timeInput, setTimeInput] = useState(() =>
    formatLocalTimePart(resolveInitialDate(initialSession?.performed_at)),
  );
  const [performedAtTouched, setPerformedAtTouched] = useState(false);
  const [durationMinutesInput, setDurationMinutesInput] = useState(() =>
    secondsToMinutesInput(initialSession?.duration_seconds ?? null),
  );
  const [notes, setNotes] = useState(() => initialSession?.notes ?? '');
  const [metadataExpanded, setMetadataExpanded] = useState(false);

  const [blocks, setBlocks] = useState<EditableExerciseBlock[]>(() =>
    hydrateBlocksFromSession(initialSession, unitSystem),
  );
  const [pickerVisible, setPickerVisible] = useState(false);

  const [titleError, setTitleError] = useState<string | null>(null);
  const [dateTimeError, setDateTimeError] = useState<string | null>(null);
  const [durationError, setDurationError] = useState<string | null>(null);
  const [notesError, setNotesError] = useState<string | null>(null);
  const [blocksError, setBlocksError] = useState<string | null>(null);
  const [setErrors, setSetErrors] = useState<Record<string, string>>({});
  const [localErrorBanner, setLocalErrorBanner] = useState<string | null>(null);

  const [blockPendingRemoval, setBlockPendingRemoval] = useState<EditableExerciseBlock | null>(
    null,
  );

  const submitInFlightRef = useRef(false);

  // Only what a save would send: a hidden RPE value does not count.
  const formSnapshot = JSON.stringify([
    title,
    dateInput,
    timeInput,
    durationMinutesInput,
    notes,
    blocks.map((block) => [
      block.exerciseId,
      block.sets.map((row) => [
        row.repsInput,
        row.weightInput,
        row.durationInput,
        row.distanceInput,
        block.showRpe ? row.rpeInput : '',
      ]),
    ]),
  ]);
  const [initialSnapshot] = useState(formSnapshot);
  const isDirty = formSnapshot !== initialSnapshot;

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  const weightUnitLabel = getWeightUnitLabel(unitSystem).toUpperCase();
  const distanceUnitLabel = getDistanceUnitLabel(unitSystem).toUpperCase();

  const accordionSummary = useMemo(() => {
    const todayStr = formatLocalDatePart(new Date());
    const datePart = dateInput.trim() === todayStr ? 'Today' : dateInput.trim() || 'Date —';
    const timePart = timeInput.trim() || '--:--';
    const durPart = durationMinutesInput.trim() ? `${durationMinutesInput.trim()}m` : '—';
    const notesPart = notes.trim() ? 'Added' : '—';
    return `${datePart} ${timePart} · Duration ${durPart} · Notes ${notesPart}`;
  }, [dateInput, durationMinutesInput, notes, timeInput]);

  const handleSelectExercise = (exercise: ExerciseResponse) => {
    setBlocksError(null);
    const defaultSet: EditableSetRow = {
      localId: nextLocalId(),
      repsInput: '',
      weightInput: '',
      durationInput: '',
      distanceInput: '',
      rpeInput: '',
    };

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
        showRpe: false,
        sets: [defaultSet],
      },
    ]);
  };

  const handleMoveBlock = (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= blocks.length) {
      return;
    }
    setBlocks((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(targetIndex, 0, moved);
      return copy;
    });
  };

  const removeBlock = (blockId: string) => {
    setBlocks((prev) => prev.filter((block) => block.localId !== blockId));
  };

  const handleRemoveBlock = (block: EditableExerciseBlock) => {
    const hasValues = block.sets.some((row) =>
      [row.repsInput, row.weightInput, row.durationInput, row.distanceInput, row.rpeInput].some(
        (value) => value.trim().length > 0,
      ),
    );
    if (hasValues) {
      setBlockPendingRemoval(block);
      return;
    }
    removeBlock(block.localId);
  };

  const handleToggleBlockRpe = (blockId: string) => {
    setBlocks((prev) =>
      prev.map((block) =>
        block.localId === blockId ? { ...block, showRpe: !block.showRpe } : block,
      ),
    );
  };

  const handleAddSet = (blockId: string) => {
    setBlocks((prev) =>
      prev.map((block) => {
        if (block.localId !== blockId) {
          return block;
        }
        const previous = block.sets[block.sets.length - 1];
        const clonedRow: EditableSetRow = {
          localId: nextLocalId(),
          repsInput: previous?.repsInput ?? '',
          weightInput: previous?.weightInput ?? '',
          durationInput: previous?.durationInput ?? '',
          distanceInput: previous?.distanceInput ?? '',
          rpeInput: previous?.rpeInput ?? '',
          originalWeightKg: previous?.originalWeightKg,
          initialWeightInput: previous?.initialWeightInput,
          originalDistanceKm: previous?.originalDistanceKm,
          initialDistanceInput: previous?.initialDistanceInput,
        };
        return {
          ...block,
          sets: [...block.sets, clonedRow],
        };
      }),
    );
  };

  const handleRemoveSet = (blockId: string, setLocalId: string) => {
    setBlocks((prev) =>
      prev.map((block) => {
        if (block.localId !== blockId || block.sets.length <= 1) {
          return block;
        }
        return {
          ...block,
          sets: block.sets.filter((row) => row.localId !== setLocalId),
        };
      }),
    );
    setSetErrors((prev) => {
      if (!prev[setLocalId]) {
        return prev;
      }
      const next = { ...prev };
      delete next[setLocalId];
      return next;
    });
  };

  const updateSetField = (
    blockId: string,
    setLocalId: string,
    field: 'repsInput' | 'weightInput' | 'durationInput' | 'distanceInput' | 'rpeInput',
    value: string,
  ) => {
    setBlocks((prev) =>
      prev.map((block) => {
        if (block.localId !== blockId) {
          return block;
        }
        return {
          ...block,
          sets: block.sets.map((row) =>
            row.localId === setLocalId ? { ...row, [field]: value } : row,
          ),
        };
      }),
    );
    setSetErrors((prev) => {
      if (!prev[setLocalId]) {
        return prev;
      }
      const next = { ...prev };
      delete next[setLocalId];
      return next;
    });
  };

  const handleSave = async () => {
    if (submitInFlightRef.current || submitting) {
      return;
    }

    let hasError = false;
    const nextSetErrors: Record<string, string> = {};

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setTitleError('Enter a workout title.');
      hasError = true;
    } else if (trimmedTitle.length > MAX_TITLE_LENGTH) {
      setTitleError(`Title must be ${MAX_TITLE_LENGTH} characters or fewer.`);
      hasError = true;
    } else {
      setTitleError(null);
    }

    let resolvedPerformedAt: string | undefined;
    if (performedAtTouched) {
      const parsedDate = parseLocalDateTimeInputs(dateInput, timeInput);
      if (!parsedDate) {
        setDateTimeError('Use YYYY-MM-DD and 24-hour HH:MM format.');
        setMetadataExpanded(true);
        hasError = true;
      } else if (parsedDate.getTime() > Date.now() + MAX_FUTURE_CLOCK_SKEW_MS) {
        setDateTimeError('Workout date/time cannot be more than 5 minutes in the future.');
        setMetadataExpanded(true);
        hasError = true;
      } else {
        setDateTimeError(null);
        resolvedPerformedAt = parsedDate.toISOString();
      }
    } else {
      setDateTimeError(null);
    }

    let resolvedDurationSeconds: number | null = null;
    if (durationMinutesInput.trim().length > 0) {
      const parsedMins = minutesInputToSeconds(durationMinutesInput);
      if (parsedMins === null) {
        setDurationError('Enter whole minutes between 0 and 1440.');
        setMetadataExpanded(true);
        hasError = true;
      } else {
        setDurationError(null);
        resolvedDurationSeconds = parsedMins;
      }
    } else {
      setDurationError(null);
    }

    const trimmedNotes = notes.trim();
    if (trimmedNotes.length > MAX_NOTES_LENGTH) {
      setNotesError(`Notes must be ${MAX_NOTES_LENGTH} characters or fewer.`);
      setMetadataExpanded(true);
      hasError = true;
    } else {
      setNotesError(null);
    }

    if (blocks.length === 0) {
      setBlocksError('Add at least one exercise before saving.');
      hasError = true;
    } else {
      const totalSets = blocks.reduce((acc, blk) => acc + blk.sets.length, 0);
      if (totalSets > MAX_SETS_PER_SESSION) {
        setBlocksError(`A workout cannot exceed ${MAX_SETS_PER_SESSION} total sets.`);
        hasError = true;
      } else {
        setBlocksError(null);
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
            mode === 'edit' &&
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
            mode === 'edit' &&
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

    setSetErrors(nextSetErrors);

    if (hasError) {
      onDismissBannerError?.();
      setLocalErrorBanner('Fix the highlighted fields before saving.');
      return;
    }

    setLocalErrorBanner(null);

    const payload: WorkoutSessionWriteRequest = {
      title: trimmedTitle,
      duration_seconds: resolvedDurationSeconds,
      notes: trimmedNotes ? trimmedNotes : null,
      sets: serializedSets,
    };

    if (resolvedPerformedAt) {
      payload.performed_at = resolvedPerformedAt;
    }

    submitInFlightRef.current = true;
    try {
      await onSubmit(payload);
    } finally {
      submitInFlightRef.current = false;
    }
  };

  const activeBanner = localErrorBanner || bannerError;

  return (
    <KeyboardAvoidingView
      testID={testID}
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.contentColumn}>
          {topSlot}

          {activeBanner ? (
            <ErrorBanner
              message={activeBanner}
              testID="workout-editor-error-banner"
              onDismiss={() => {
                setLocalErrorBanner(null);
                onDismissBannerError?.();
              }}
            />
          ) : null}

          <View style={styles.headerPanel}>
            <FormField
              label="Session Title"
              value={title}
              onChangeText={(nextTitle) => {
                setTitle(nextTitle);
                if (titleError) {
                  setTitleError(null);
                }
              }}
              placeholder="Push Day · Hypertrophy"
              autoCapitalize="sentences"
              maxLength={MAX_TITLE_LENGTH}
              editable={!submitting}
              error={titleError}
              testID="workout-title-input"
            />

            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: metadataExpanded }}
              testID="workout-metadata-accordion-toggle"
              onPress={() => setMetadataExpanded((prev) => !prev)}
              style={({ pressed }) => [
                styles.accordionToggle,
                {
                  borderColor: colors.hairline,
                  backgroundColor: pressed ? colors.elevated : colors.surface,
                },
              ]}
            >
              <Text
                numberOfLines={1}
                testID="workout-metadata-accordion-summary"
                style={[styles.accordionSummary, { color: colors.inkSecondary }]}
              >
                {accordionSummary}
              </Text>
              <Text style={[styles.accordionChevron, { color: colors.brandAmber }]}>
                {metadataExpanded ? '[^]' : '[▾]'}
              </Text>
            </Pressable>

            {metadataExpanded ? (
              <View
                testID="workout-metadata-accordion-body"
                style={[
                  styles.accordionBody,
                  {
                    borderColor: colors.hairline,
                    backgroundColor: colors.recessed,
                  },
                ]}
              >
                <View style={styles.dateTimeRow}>
                  <View style={styles.dateCol}>
                    <FormField
                      label="Date (YYYY-MM-DD)"
                      value={dateInput}
                      onChangeText={(nextDate) => {
                        setPerformedAtTouched(true);
                        setDateInput(nextDate);
                        if (dateTimeError) {
                          setDateTimeError(null);
                        }
                      }}
                      variant="boxed"
                      monospace
                      placeholder="2026-12-15"
                      editable={!submitting}
                      testID="workout-date-input"
                    />
                  </View>
                  <View style={styles.timeCol}>
                    <FormField
                      label="Time (HH:MM)"
                      value={timeInput}
                      onChangeText={(nextTime) => {
                        setPerformedAtTouched(true);
                        setTimeInput(nextTime);
                        if (dateTimeError) {
                          setDateTimeError(null);
                        }
                      }}
                      variant="boxed"
                      monospace
                      placeholder="14:30"
                      editable={!submitting}
                      testID="workout-time-input"
                    />
                  </View>
                </View>

                {dateTimeError ? (
                  <Text
                    accessibilityRole="alert"
                    testID="workout-datetime-error"
                    style={[styles.inlineError, { color: colors.dangerText }]}
                  >
                    {dateTimeError}
                  </Text>
                ) : null}

                <FormField
                  label="Session Duration (Optional)"
                  value={durationMinutesInput}
                  onChangeText={(nextMinutes) => {
                    setDurationMinutesInput(nextMinutes);
                    if (durationError) {
                      setDurationError(null);
                    }
                  }}
                  variant="boxed"
                  unit="MIN"
                  keyboardType="number-pad"
                  placeholder="45"
                  editable={!submitting}
                  error={durationError}
                  testID="workout-duration-input"
                />

                <View style={styles.notesField}>
                  <Text style={[styles.notesLabel, { color: colors.inkSecondary }]}>
                    Session Notes (Optional)
                  </Text>
                  <TextInput
                    testID="workout-notes-input"
                    accessibilityLabel="Session Notes"
                    value={notes}
                    onChangeText={(nextNotes) => {
                      setNotes(nextNotes);
                      if (notesError) {
                        setNotesError(null);
                      }
                    }}
                    placeholder="Tempo, energy level, cues..."
                    placeholderTextColor={colors.inkMuted}
                    multiline
                    maxLength={MAX_NOTES_LENGTH}
                    editable={!submitting}
                    style={[
                      styles.notesInput,
                      {
                        borderColor: notesError ? colors.danger : colors.borderStrong,
                        backgroundColor: submitting ? colors.elevated : colors.surface,
                        color: colors.inkPrimary,
                      },
                    ]}
                  />
                  {notesError ? (
                    <Text
                      accessibilityRole="alert"
                      testID="workout-notes-error"
                      style={[styles.inlineError, { color: colors.dangerText }]}
                    >
                      {notesError}
                    </Text>
                  ) : null}
                </View>
              </View>
            ) : null}
          </View>

          {blocksError ? (
            <Text
              accessibilityRole="alert"
              testID="workout-blocks-error"
              style={[styles.inlineError, { color: colors.dangerText }]}
            >
              {blocksError}
            </Text>
          ) : null}

          {blocks.length === 0 ? (
            <ObservatoryCard
              code="BLK.00 // NO EXERCISES"
              telemetry="AWAITING EXERCISE"
              testID="workout-empty-blocks-card"
            >
              <TelemetryTag label="status" value="empty" tone="muted" />
              <Text style={[styles.emptyCopy, { color: colors.inkSecondary }]}>
                Add strength or cardio exercises to start logging sets in this session.
              </Text>
              <Button
                label="+ Add First Exercise"
                variant="secondary"
                size="sm"
                disabled={submitting}
                testID="workout-empty-add-exercise-button"
                onPress={() => setPickerVisible(true)}
              />
            </ObservatoryCard>
          ) : (
            blocks.map((block, blockIndex) => {
              const blockNumber = String(blockIndex + 1).padStart(2, '0');
              const seriesColor = getSeriesColor(colors, blockIndex);
              const isStrength = block.modality === 'strength';

              return (
                <ObservatoryCard
                  key={block.localId}
                  code={`BLK.${blockNumber} // ${block.exerciseName}`}
                  testID={`workout-block-${blockIndex}`}
                  headerRight={
                    <View style={styles.blockHeaderActions}>
                      <Pressable
                        accessibilityRole="switch"
                        accessibilityLabel={`Toggle RPE for ${block.exerciseName}`}
                        accessibilityState={{ checked: block.showRpe, disabled: submitting }}
                        disabled={submitting}
                        testID={`block-${blockIndex}-rpe-toggle`}
                        onPress={() => handleToggleBlockRpe(block.localId)}
                        style={[
                          styles.headerChip,
                          {
                            borderColor: block.showRpe ? colors.brandAmber : colors.borderStrong,
                            backgroundColor: block.showRpe
                              ? colors.brandAmberTint
                              : colors.recessed,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.headerChipText,
                            {
                              color: block.showRpe
                                ? isDark
                                  ? colors.brandAmber
                                  : colors.inkPrimary
                                : colors.inkSecondary,
                            },
                          ]}
                        >
                          [+RPE]
                        </Text>
                      </Pressable>

                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Move ${block.exerciseName} up`}
                        accessibilityState={{ disabled: blockIndex === 0 || submitting }}
                        disabled={blockIndex === 0 || submitting}
                        testID={`block-${blockIndex}-move-up`}
                        onPress={() => handleMoveBlock(blockIndex, -1)}
                        style={[
                          styles.iconButton,
                          { borderColor: colors.hairline },
                          (blockIndex === 0 || submitting) && styles.disabledControl,
                        ]}
                      >
                        <Text style={[styles.iconButtonText, { color: colors.inkSecondary }]}>
                          ↑
                        </Text>
                      </Pressable>

                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Move ${block.exerciseName} down`}
                        accessibilityState={{
                          disabled: blockIndex === blocks.length - 1 || submitting,
                        }}
                        disabled={blockIndex === blocks.length - 1 || submitting}
                        testID={`block-${blockIndex}-move-down`}
                        onPress={() => handleMoveBlock(blockIndex, 1)}
                        style={[
                          styles.iconButton,
                          { borderColor: colors.hairline },
                          (blockIndex === blocks.length - 1 || submitting) &&
                            styles.disabledControl,
                        ]}
                      >
                        <Text style={[styles.iconButtonText, { color: colors.inkSecondary }]}>
                          ↓
                        </Text>
                      </Pressable>

                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Remove ${block.exerciseName}`}
                        accessibilityState={{ disabled: submitting }}
                        disabled={submitting}
                        testID={`block-${blockIndex}-remove`}
                        onPress={() => handleRemoveBlock(block)}
                        style={[
                          styles.iconButton,
                          { borderColor: colors.dangerBorder, backgroundColor: colors.dangerTint },
                        ]}
                      >
                        <Text style={[styles.iconButtonText, { color: colors.dangerText }]}>
                          Remove Exercise
                        </Text>
                      </Pressable>
                    </View>
                  }
                >
                  <View style={styles.blockMetaRow}>
                    <ExerciseArtworkThumbnail
                      slug={block.exerciseSlug}
                      muscleGroup={block.muscleGroup}
                      equipment={block.equipment}
                      accentColor={seriesColor}
                      size={32}
                      testID={`block-${blockIndex}-thumb`}
                    />
                    <View style={styles.blockMetaText}>
                      <Text
                        testID={`block-${blockIndex}-exercise-name`}
                        style={[styles.blockName, { color: colors.inkPrimary }]}
                      >
                        {block.exerciseName}
                      </Text>
                      <Text style={[styles.blockModalityText, { color: colors.inkMuted }]}>
                        {`${block.modality.toUpperCase()} · ${block.sets.length} ${
                          block.sets.length === 1 ? 'SET' : 'SETS'
                        }`}
                      </Text>
                    </View>
                  </View>

                  <View style={[styles.setTableHeader, { borderBottomColor: colors.hairline }]}>
                    <Text style={[styles.colIndex, styles.colHeaderText, { color: colors.inkMuted }]}>
                      #
                    </Text>
                    <Text style={[styles.colPrimary, styles.colHeaderText, { color: colors.inkMuted }]}>
                      {isStrength ? 'REPS' : 'MIN:SEC'}
                    </Text>
                    <Text style={[styles.colPrimary, styles.colHeaderText, { color: colors.inkMuted }]}>
                      {isStrength ? weightUnitLabel : distanceUnitLabel}
                    </Text>
                    {block.showRpe ? (
                      <Text style={[styles.colRpe, styles.colHeaderText, { color: colors.inkMuted }]}>
                        RPE
                      </Text>
                    ) : null}
                    <Text style={[styles.colRemove, styles.colHeaderText, { color: colors.inkMuted }]}>
                      ×
                    </Text>
                  </View>

                  {block.sets.map((row, setIndex) => {
                    const rowError = setErrors[row.localId];
                    const canRemoveSet = block.sets.length > 1 && !submitting;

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

                          {isStrength ? (
                            <>
                              <View
                                style={[
                                  styles.colPrimary,
                                  styles.cellBox,
                                  {
                                    borderColor: rowError ? colors.danger : colors.borderStrong,
                                    backgroundColor: colors.surface,
                                  },
                                ]}
                              >
                                <TextInput
                                  testID={`block-${blockIndex}-set-${setIndex}-reps`}
                                  accessibilityLabel={`${block.exerciseName} set ${setIndex + 1} reps`}
                                  value={row.repsInput}
                                  onChangeText={(text) =>
                                    updateSetField(block.localId, row.localId, 'repsInput', text)
                                  }
                                  keyboardType="number-pad"
                                  placeholder="10"
                                  placeholderTextColor={colors.inkMuted}
                                  editable={!submitting}
                                  style={[styles.cellInput, { color: colors.inkPrimary }]}
                                />
                                <View
                                  style={[
                                    styles.cellUnitTag,
                                    {
                                      borderLeftColor: colors.hairline,
                                      backgroundColor: colors.brandAmberTint,
                                    },
                                  ]}
                                >
                                  <Text style={[styles.cellUnitText, { color: colors.brandAmber }]}>
                                    REPS
                                  </Text>
                                </View>
                              </View>

                              <View
                                style={[
                                  styles.colPrimary,
                                  styles.cellBox,
                                  {
                                    borderColor: rowError ? colors.danger : colors.borderStrong,
                                    backgroundColor: colors.surface,
                                  },
                                ]}
                              >
                                <TextInput
                                  testID={`block-${blockIndex}-set-${setIndex}-weight`}
                                  accessibilityLabel={`${block.exerciseName} set ${setIndex + 1} weight`}
                                  value={row.weightInput}
                                  onChangeText={(text) =>
                                    updateSetField(block.localId, row.localId, 'weightInput', text)
                                  }
                                  keyboardType="decimal-pad"
                                  placeholder="BW"
                                  placeholderTextColor={colors.inkMuted}
                                  editable={!submitting}
                                  style={[styles.cellInput, { color: colors.inkPrimary }]}
                                />
                                <View
                                  style={[
                                    styles.cellUnitTag,
                                    {
                                      borderLeftColor: colors.hairline,
                                      backgroundColor: colors.brandAmberTint,
                                    },
                                  ]}
                                >
                                  <Text style={[styles.cellUnitText, { color: colors.brandAmber }]}>
                                    {weightUnitLabel}
                                  </Text>
                                </View>
                              </View>
                            </>
                          ) : (
                            <>
                              <View
                                style={[
                                  styles.colPrimary,
                                  styles.cellBox,
                                  {
                                    borderColor: rowError ? colors.danger : colors.borderStrong,
                                    backgroundColor: colors.surface,
                                  },
                                ]}
                              >
                                <TextInput
                                  testID={`block-${blockIndex}-set-${setIndex}-duration`}
                                  accessibilityLabel={`${block.exerciseName} set ${setIndex + 1} duration`}
                                  value={row.durationInput}
                                  onChangeText={(text) =>
                                    updateSetField(
                                      block.localId,
                                      row.localId,
                                      'durationInput',
                                      text,
                                    )
                                  }
                                  keyboardType="numbers-and-punctuation"
                                  placeholder="25:00"
                                  placeholderTextColor={colors.inkMuted}
                                  editable={!submitting}
                                  style={[styles.cellInput, { color: colors.inkPrimary }]}
                                />
                                <View
                                  style={[
                                    styles.cellUnitTag,
                                    {
                                      borderLeftColor: colors.hairline,
                                      backgroundColor: colors.brandAmberTint,
                                    },
                                  ]}
                                >
                                  <Text style={[styles.cellUnitText, { color: colors.brandAmber }]}>
                                    M:S
                                  </Text>
                                </View>
                              </View>

                              <View
                                style={[
                                  styles.colPrimary,
                                  styles.cellBox,
                                  {
                                    borderColor: rowError ? colors.danger : colors.borderStrong,
                                    backgroundColor: colors.surface,
                                  },
                                ]}
                              >
                                <TextInput
                                  testID={`block-${blockIndex}-set-${setIndex}-distance`}
                                  accessibilityLabel={`${block.exerciseName} set ${setIndex + 1} distance`}
                                  value={row.distanceInput}
                                  onChangeText={(text) =>
                                    updateSetField(
                                      block.localId,
                                      row.localId,
                                      'distanceInput',
                                      text,
                                    )
                                  }
                                  keyboardType="decimal-pad"
                                  placeholder="0"
                                  placeholderTextColor={colors.inkMuted}
                                  editable={!submitting}
                                  style={[styles.cellInput, { color: colors.inkPrimary }]}
                                />
                                <View
                                  style={[
                                    styles.cellUnitTag,
                                    {
                                      borderLeftColor: colors.hairline,
                                      backgroundColor: colors.brandAmberTint,
                                    },
                                  ]}
                                >
                                  <Text style={[styles.cellUnitText, { color: colors.brandAmber }]}>
                                    {distanceUnitLabel}
                                  </Text>
                                </View>
                              </View>
                            </>
                          )}

                          {block.showRpe ? (
                            <View
                              style={[
                                styles.colRpe,
                                styles.cellBox,
                                {
                                  borderColor: rowError ? colors.danger : colors.borderStrong,
                                  backgroundColor: colors.surface,
                                },
                              ]}
                            >
                              <TextInput
                                testID={`block-${blockIndex}-set-${setIndex}-rpe`}
                                accessibilityLabel={`${block.exerciseName} set ${setIndex + 1} RPE`}
                                value={row.rpeInput}
                                onChangeText={(text) =>
                                  updateSetField(block.localId, row.localId, 'rpeInput', text)
                                }
                                keyboardType="decimal-pad"
                                placeholder="8.5"
                                placeholderTextColor={colors.inkMuted}
                                editable={!submitting}
                                style={[styles.cellInput, { color: colors.inkPrimary }]}
                              />
                            </View>
                          ) : null}

                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`Remove set ${setIndex + 1} from ${block.exerciseName}`}
                            accessibilityState={{ disabled: !canRemoveSet }}
                            disabled={!canRemoveSet}
                            testID={`block-${blockIndex}-set-${setIndex}-remove`}
                            onPress={() => handleRemoveSet(block.localId, row.localId)}
                            style={[
                              styles.colRemove,
                              styles.removeSetBtn,
                              {
                                borderColor: colors.hairline,
                                backgroundColor: colors.surface,
                              },
                              !canRemoveSet && styles.disabledControl,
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
                            testID={`block-${blockIndex}-set-${setIndex}-error`}
                            style={[styles.setErrorText, { color: colors.dangerText }]}
                          >
                            {rowError}
                          </Text>
                        ) : null}
                      </View>
                    );
                  })}

                  <Button
                    label="+ Add Set"
                    variant="ghost"
                    size="sm"
                    disabled={submitting}
                    testID={`block-${blockIndex}-add-set`}
                    onPress={() => handleAddSet(block.localId)}
                  />
                </ObservatoryCard>
              );
            })
          )}

          {blocks.length > 0 ? (
            <Button
              label="+ Add Exercise"
              variant="secondary"
              disabled={submitting}
              testID="workout-inline-add-exercise-button"
              onPress={() => setPickerVisible(true)}
            />
          ) : null}
        </View>
      </ScrollView>

      <View
        testID="workout-editor-sticky-footer"
        style={[
          styles.stickyFooter,
          {
            backgroundColor: colors.surface,
            borderTopColor: colors.hairline,
          },
        ]}
      >
        <View style={styles.footerColumn}>
          <Button
            label="+ Exercise"
            variant="secondary"
            disabled={submitting}
            testID="workout-add-exercise-button"
            onPress={() => setPickerVisible(true)}
            style={styles.footerBtn}
          />
          <Button
            label="Save"
            variant="primary"
            loading={submitting}
            disabled={submitting}
            testID="workout-save-button"
            onPress={() => void handleSave()}
            style={styles.footerBtn}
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
        body={`${blockPendingRemoval?.exerciseName ?? 'This exercise'} and its sets will be removed from this workout.`}
        cancelLabel="Keep"
        confirmLabel="Remove"
        testIDPrefix="workout-remove-exercise"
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

const styles = StyleSheet.create({
  root: {
    flex: 1,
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
  headerPanel: {
    gap: 10,
  },
  accordionToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    borderWidth: 1,
    borderRadius: 2,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  accordionSummary: {
    flex: 1,
    fontFamily: FONT_FAMILIES.monoRegular,
    fontSize: 12,
    lineHeight: 16,
    ...TABULAR_NUMS,
  },
  accordionChevron: {
    fontFamily: FONT_FAMILIES.monoSemiBold,
    fontSize: 12,
    lineHeight: 16,
    ...TABULAR_NUMS,
  },
  accordionBody: {
    borderWidth: 1,
    borderRadius: 2,
    padding: 12,
    gap: 12,
  },
  dateTimeRow: {
    flexDirection: 'row',
    gap: 10,
  },
  dateCol: {
    flex: 3,
  },
  timeCol: {
    flex: 2,
  },
  notesField: {
    gap: 6,
  },
  notesLabel: {
    fontFamily: FONT_FAMILIES.sansMedium,
    fontSize: 13,
    lineHeight: 18,
  },
  notesInput: {
    borderWidth: 1,
    borderRadius: 2,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 74,
    textAlignVertical: 'top',
    fontFamily: FONT_FAMILIES.sansRegular,
    fontSize: 14,
    lineHeight: 20,
  },
  inlineError: {
    fontFamily: FONT_FAMILIES.sansMedium,
    fontSize: 12,
    lineHeight: 17,
  },
  emptyCopy: {
    fontFamily: FONT_FAMILIES.sansRegular,
    fontSize: 13,
    lineHeight: 18,
  },
  blockHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexWrap: 'wrap',
  },
  headerChip: {
    borderWidth: 1,
    borderRadius: 2,
    paddingHorizontal: 6,
    paddingVertical: 3,
  },
  headerChipText: {
    fontFamily: FONT_FAMILIES.monoSemiBold,
    fontSize: 10,
    lineHeight: 14,
    ...TABULAR_NUMS,
  },
  iconButton: {
    borderWidth: 1,
    borderRadius: 2,
    paddingHorizontal: 6,
    paddingVertical: 3,
  },
  iconButtonText: {
    fontFamily: FONT_FAMILIES.monoMedium,
    fontSize: 10,
    lineHeight: 14,
    ...TABULAR_NUMS,
  },
  disabledControl: {
    opacity: 0.4,
  },
  blockMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  blockMetaText: {
    flex: 1,
    gap: 2,
  },
  blockName: {
    fontFamily: FONT_FAMILIES.sansSemiBold,
    fontSize: 15,
    lineHeight: 20,
  },
  blockModalityText: {
    fontFamily: FONT_FAMILIES.monoRegular,
    fontSize: 11,
    lineHeight: 15,
    ...TABULAR_NUMS,
  },
  setTableHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderBottomWidth: 1,
    paddingBottom: 5,
  },
  colHeaderText: {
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
  colPrimary: {
    flex: 1,
  },
  colRpe: {
    width: 50,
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
  cellBox: {
    flexDirection: 'row',
    alignItems: 'stretch',
    borderWidth: 1,
    borderRadius: 2,
    overflow: 'hidden',
    minHeight: 38,
  },
  cellInput: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: 6,
    paddingVertical: 7,
    fontFamily: FONT_FAMILIES.monoRegular,
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
    ...TABULAR_NUMS,
  },
  cellUnitTag: {
    borderLeftWidth: 1,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cellUnitText: {
    fontFamily: FONT_FAMILIES.monoSemiBold,
    fontSize: 9,
    lineHeight: 12,
    ...TABULAR_NUMS,
  },
  removeSetBtn: {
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
  setErrorText: {
    fontFamily: FONT_FAMILIES.sansMedium,
    fontSize: 12,
    lineHeight: 16,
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
  footerBtn: {
    flex: 1,
  },
});
