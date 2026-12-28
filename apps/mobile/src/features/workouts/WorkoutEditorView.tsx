// First Light workout editor: US-0033 AC-5, AC-6, AC-12.
// Loading, saving, and the discard guards belong to the screen that renders it.
import type {
  ExerciseResponse,
  WorkoutSessionCreateRequest,
  WorkoutSessionDetailResponse,
} from '@elumia/api-client';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';

import { useTheme } from '@/features/theme/ThemeProvider';
import { Button } from '@/ui/primitives/Button';
import { Dialog } from '@/ui/primitives/Dialog';
import { EmptyState } from '@/ui/primitives/EmptyState';
import { Icon } from '@/ui/primitives/Icon';
import { IconButton } from '@/ui/primitives/IconButton';
import { focusRing, NO_OUTLINE, useFocusVisible } from '@/ui/primitives/states';
import { TextField } from '@/ui/primitives/TextField';
import { Screen } from '@/ui/shell/Screen';
import { LINE_WIDTH, MIN_TOUCH_TARGET, RADIUS, SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

import { ExercisePickerSheet, type ExercisePickerSheetProps } from './ExercisePickerSheet';
import { ReorderAnnouncement, ReorderItem, useReorder } from './ReorderItem';
import { secondsToMinutesInput, type UnitSystem } from './units';
import {
  addExerciseBlock,
  addSet,
  changeSet,
  type EditableExerciseBlock,
  formatLocalDatePart,
  formatLocalTimePart,
  hydrateBlocksFromSession,
  MAX_TITLE_LENGTH,
  moveBlock,
  removeSet,
  resolveInitialDate,
  updateBlock,
  validateWorkout,
} from './workout-form';
import { WorkoutExerciseBlock } from './WorkoutExerciseBlock';
import { WorkoutNotesField } from './WorkoutNotesField';

export interface WorkoutEditorViewProps {
  /** Of the whole screen, such as `new-workout-screen`. */
  testID?: string;
  /** Heading of the screen. */
  title: string;
  unitSystem: UnitSystem;
  /** Seeds the form once: give the view a `key` to load another. */
  initialSession?: WorkoutSessionDetailResponse;
  /** Locks the form and Back while a save runs. */
  submitting?: boolean;
  /** Why the last save failed. */
  bannerError?: string | null;
  onDismissBannerError?: () => void;
  /** Called only with a valid form, and not again until it settles. */
  onSubmit: (payload: WorkoutSessionCreateRequest) => Promise<void>;
  /** Reports whether the form differs from what it was first rendered with. */
  onDirtyChange?: (dirty: boolean) => void;
  onBack: () => void;
  backTestID?: string;
  backLabel?: string;
  /** Locks Back for an action other than saving, such as discarding a copy. */
  backDisabled?: boolean;
  /** Shown above the form. */
  topSlot?: ReactNode;
  /** Picker overrides so KitScreen can preview without network calls. */
  loadExercises?: ExercisePickerSheetProps['loadExercises'];
  createExercise?: ExercisePickerSheetProps['createExercise'];
}

export function WorkoutEditorView({
  testID = 'workout-editor-screen',
  title: heading,
  unitSystem,
  initialSession,
  submitting = false,
  bannerError,
  onDismissBannerError,
  onSubmit,
  onDirtyChange,
  onBack,
  backTestID = 'workout-editor-back-button',
  backLabel = 'Back',
  backDisabled = false,
  topSlot,
  loadExercises,
  createExercise,
}: WorkoutEditorViewProps) {
  const { palette, spectrum } = useTheme().firstLight;
  const { fontScale } = useWindowDimensions();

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
  // By `localId`, so the state stays with its exercise when the order changes.
  const [expandedIds, setExpandedIds] = useState<ReadonlySet<string>>(
    () => new Set(blocks.slice(0, 1).map((block) => block.localId)),
  );
  const reorder = useReorder(expandedIds);
  const [pickerVisible, setPickerVisible] = useState(false);
  const [pendingRemoval, setPendingRemoval] = useState<EditableExerciseBlock | null>(null);

  const [titleError, setTitleError] = useState<string | null>(null);
  const [dateTimeError, setDateTimeError] = useState<string | null>(null);
  const [durationError, setDurationError] = useState<string | null>(null);
  const [notesError, setNotesError] = useState<string | null>(null);
  const [blocksError, setBlocksError] = useState<string | null>(null);
  const [setErrors, setSetErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const submitInFlightRef = useRef(false);

  // Only what a save would send: a hidden RPE value does not count.
  const snapshot = JSON.stringify([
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
  const [initialSnapshot] = useState(snapshot);
  const dirty = snapshot !== initialSnapshot;

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  const banner = formError || bannerError;

  // iOS has no live regions, as in `LoadError`.
  useEffect(() => {
    if (banner && Platform.OS === 'ios') {
      AccessibilityInfo.announceForAccessibilityWithOptions(banner, { queue: true });
    }
  }, [banner]);

  const trimmedDate = dateInput.trim();
  const summary = [
    `${trimmedDate === formatLocalDatePart(new Date()) ? 'Today' : trimmedDate || 'Date —'} ${
      timeInput.trim() || '--:--'
    }`,
    `Duration ${durationMinutesInput.trim() ? `${durationMinutesInput.trim()}m` : '—'}`,
    `Notes ${notes.trim() ? 'Added' : '—'}`,
  ].join(' · ');

  const clearSetError = (setId: string) =>
    setSetErrors((prev) => {
      const next = { ...prev };
      delete next[setId];
      return next;
    });

  const addExercise = (exercise: ExerciseResponse) => {
    setBlocksError(null);
    const [added] = addExerciseBlock([], exercise);
    setBlocks((prev) => [...prev, added]);
    setExpandedIds((prev) => new Set(prev).add(added.localId));
  };

  const removeBlock = (blockId: string) => {
    setBlocks((prev) => prev.filter((block) => block.localId !== blockId));
    setExpandedIds((prev) => {
      const next = new Set(prev);
      next.delete(blockId);
      return next;
    });
  };

  const toggleBlock = (blockId: string) =>
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (!next.delete(blockId)) {
        next.add(blockId);
      }
      return next;
    });

  const requestRemoveBlock = (block: EditableExerciseBlock) => {
    const hasValues = block.sets.some((row) =>
      [row.repsInput, row.weightInput, row.durationInput, row.distanceInput, row.rpeInput].some(
        (value) => value.trim() !== '',
      ),
    );
    if (hasValues) {
      setPendingRemoval(block);
    } else {
      removeBlock(block.localId);
    }
  };

  const save = async () => {
    if (submitInFlightRef.current || submitting) {
      return;
    }
    const result = validateWorkout(
      { title, dateInput, timeInput, performedAtTouched, durationMinutesInput, notes, blocks },
      unitSystem,
    );
    setTitleError(result.titleError);
    setDateTimeError(result.dateTimeError);
    setDurationError(result.durationError);
    setNotesError(result.notesError);
    setBlocksError(result.blocksError);
    setSetErrors(result.setErrors);
    // An error must be in view, also in an exercise that was collapsed again.
    const failedIds = blocks
      .filter((block) => block.sets.some((row) => result.setErrors[row.localId]))
      .map((block) => block.localId);
    setExpandedIds((prev) => new Set([...prev, ...failedIds]));
    if (result.dateTimeError || result.durationError || result.notesError) {
      setMetadataExpanded(true);
    }
    if (!result.payload) {
      onDismissBannerError?.();
      setFormError('Fix the highlighted fields before saving.');
      return;
    }
    setFormError(null);
    submitInFlightRef.current = true;
    try {
      await onSubmit(result.payload);
    } finally {
      submitInFlightRef.current = false;
    }
  };

  const openPicker = () => setPickerVisible(true);
  const errorStyle = [TYPE_ROLES.caption, { color: spectrum.dangerText }];

  return (
    <Screen
      testID={testID}
      side={
        <>
          {/* Beside Save, so it is in view when Save is pressed. */}
          {banner ? (
            <View testID="workout-editor-error-banner" style={styles.banner}>
              <Text
                accessibilityRole="alert"
                testID="workout-editor-error-banner-message"
                style={[TYPE_ROLES.body, styles.fill, { color: spectrum.dangerText }]}
              >
                {banner}
              </Text>
              <IconButton
                testID="workout-editor-error-banner-dismiss"
                icon="close"
                label="Dismiss error"
                onPress={() => {
                  setFormError(null);
                  onDismissBannerError?.();
                }}
              />
            </View>
          ) : null}
          <View testID="workout-editor-sticky-footer" style={styles.actions}>
            <Button
              testID="workout-add-exercise-button"
              label="+ Exercise"
              accessibilityLabel="Add exercise"
              variant="secondary"
              disabled={submitting}
              onPress={openPicker}
              style={styles.action}
            />
            <Button
              testID="workout-save-button"
              label="Save"
              loading={submitting}
              disabled={submitting}
              onPress={() => void save()}
              style={styles.action}
            />
          </View>
        </>
      }
    >
      <View style={styles.header}>
        <IconButton
          testID={backTestID}
          icon="back"
          label={backLabel}
          disabled={submitting || backDisabled}
          onPress={onBack}
        />
        <Text
          accessibilityRole="header"
          style={[TYPE_ROLES.heading, styles.fill, { color: palette.ink }]}
        >
          {heading}
        </Text>
      </View>

      <View testID="workout-editor" style={styles.form}>
        {topSlot}

        <TextField
          testID="workout-title-input"
          label="Title"
          placeholder="Push Day · Hypertrophy"
          autoCapitalize="sentences"
          maxLength={MAX_TITLE_LENGTH}
          editable={!submitting}
          value={title}
          onChangeText={(text) => {
            setTitle(text);
            setTitleError(null);
          }}
          error={titleError}
        />

        <MetadataToggle
          summary={summary}
          expanded={metadataExpanded}
          onPress={() => setMetadataExpanded((prev) => !prev)}
        />

        {metadataExpanded ? (
          <View testID="workout-metadata-accordion-body" style={styles.form}>
            <View style={styles.dateTime}>
              <View style={[styles.date, { flexBasis: 160 * fontScale }]}>
                <TextField
                  testID="workout-date-input"
                  label="Date (YYYY-MM-DD)"
                  placeholder="2026-12-15"
                  editable={!submitting}
                  value={dateInput}
                  onChangeText={(text) => {
                    setPerformedAtTouched(true);
                    setDateInput(text);
                    setDateTimeError(null);
                  }}
                />
              </View>
              <View style={[styles.time, { flexBasis: 100 * fontScale }]}>
                <TextField
                  testID="workout-time-input"
                  label="Time (HH:MM)"
                  placeholder="14:30"
                  editable={!submitting}
                  value={timeInput}
                  onChangeText={(text) => {
                    setPerformedAtTouched(true);
                    setTimeInput(text);
                    setDateTimeError(null);
                  }}
                />
              </View>
            </View>
            {dateTimeError ? (
              <Text accessibilityRole="alert" testID="workout-datetime-error" style={errorStyle}>
                {dateTimeError}
              </Text>
            ) : null}

            <TextField
              testID="workout-duration-input"
              label="Duration in minutes (optional)"
              placeholder="45"
              keyboardType="number-pad"
              editable={!submitting}
              value={durationMinutesInput}
              onChangeText={(text) => {
                setDurationMinutesInput(text);
                setDurationError(null);
              }}
              error={durationError}
            />

            <WorkoutNotesField
              value={notes}
              editable={!submitting}
              error={notesError}
              onChangeText={(text) => {
                setNotes(text);
                setNotesError(null);
              }}
            />
          </View>
        ) : null}

        {blocksError ? (
          <Text accessibilityRole="alert" testID="workout-blocks-error" style={errorStyle}>
            {blocksError}
          </Text>
        ) : null}

        {blocks.length === 0 ? (
          <View testID="workout-empty-blocks-card" style={styles.empty}>
            <EmptyState
              title="No exercises yet"
              description="Add strength or cardio exercises to start logging sets in this session."
            />
            <Button
              testID="workout-empty-add-exercise-button"
              label="+ Add first exercise"
              variant="secondary"
              disabled={submitting}
              onPress={openPicker}
            />
          </View>
        ) : (
          <View>
            {blocks.map((block, index) => (
              <ReorderItem key={block.localId} id={block.localId} reorder={reorder}>
                <WorkoutExerciseBlock
                  block={block}
                  index={index}
                  blockCount={blocks.length}
                  unitSystem={unitSystem}
                  disabled={submitting}
                  setErrors={setErrors}
                  expanded={expandedIds.has(block.localId)}
                  onToggle={() => toggleBlock(block.localId)}
                  onMove={(direction) => {
                    reorder.recordMove(blocks, index, direction);
                    setBlocks((prev) => moveBlock(prev, index, direction));
                  }}
                  onRemove={() => requestRemoveBlock(block)}
                  onToggleRpe={() =>
                    setBlocks((prev) =>
                      updateBlock(prev, block.localId, (item) => ({
                        ...item,
                        showRpe: !item.showRpe,
                      })),
                    )
                  }
                  onAddSet={() => setBlocks((prev) => addSet(prev, block.localId))}
                  onRemoveSet={(setId) => {
                    clearSetError(setId);
                    setBlocks((prev) => removeSet(prev, block.localId, setId));
                  }}
                  onChangeSet={(setId, field, value) => {
                    clearSetError(setId);
                    setBlocks((prev) => changeSet(prev, block.localId, setId, field, value));
                  }}
                />
              </ReorderItem>
            ))}
            <ReorderAnnouncement reorder={reorder} />
          </View>
        )}
      </View>

      <ExercisePickerSheet
        visible={pickerVisible}
        onClose={() => setPickerVisible(false)}
        onSelectExercise={addExercise}
        loadExercises={loadExercises}
        createExercise={createExercise}
      />

      <Dialog
        testID="workout-remove-exercise"
        visible={pendingRemoval !== null}
        title="Remove exercise?"
        message={`${pendingRemoval?.exerciseName ?? 'This exercise'} and its sets will be removed from this workout.`}
        cancelLabel="Keep"
        confirmLabel="Remove"
        onCancel={() => setPendingRemoval(null)}
        onConfirm={() => {
          if (pendingRemoval) {
            removeBlock(pendingRemoval.localId);
          }
          setPendingRemoval(null);
        }}
      />
    </Screen>
  );
}

/** Opens date, time, duration, and notes; closed, it sums them up. */
function MetadataToggle({
  summary,
  expanded,
  onPress,
}: {
  summary: string;
  expanded: boolean;
  onPress: () => void;
}) {
  const { palette, derived } = useTheme().firstLight;
  const { focusVisible, focusProps } = useFocusVisible();

  return (
    <Pressable
      testID="workout-metadata-accordion-toggle"
      accessibilityRole="button"
      aria-expanded={expanded}
      onPress={onPress}
      {...focusProps}
      style={({ pressed }) => [
        styles.toggle,
        { borderColor: derived.line },
        pressed && { backgroundColor: derived.pressed },
        focusVisible && focusRing(palette.ink),
      ]}
    >
      <View style={styles.fill}>
        <Text style={[TYPE_ROLES.label, { color: palette.ink }]}>Date, time, duration, notes</Text>
        <Text
          testID="workout-metadata-accordion-summary"
          style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}
        >
          {summary}
        </Text>
      </View>
      {/* There is no "up" icon: the same one is turned half a circle. */}
      <View style={expanded && styles.flipped}>
        <Icon name="down" size={20} color={palette.ink} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  fill: {
    flex: 1,
  },
  form: {
    gap: SPACING.lg,
  },
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
    borderWidth: LINE_WIDTH,
    borderRadius: RADIUS.control,
    ...NO_OUTLINE,
  },
  flipped: {
    transform: [{ rotate: '180deg' }],
  },
  // Time goes under the date when both do not fit.
  dateTime: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.md,
  },
  date: {
    flexGrow: 3,
  },
  time: {
    flexGrow: 2,
  },
  empty: {
    alignItems: 'center',
    gap: SPACING.md,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.md,
  },
  action: {
    flexGrow: 1,
  },
});
