// First Light live workout: US-0007 Layout, AC-2 to AC-4, AC-8, AC-10, AC-13, AC-14.
// The workout itself, saving, and discarding belong to the screen that renders it.
import type { ExerciseResponse, WorkoutSessionCreateRequest } from '@elumia/api-client';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/features/theme/ThemeProvider';
import { useNow } from '@/lib/useNow';
import { SetStars } from '@/ui/celestial/SetStars';
import { Button } from '@/ui/primitives/Button';
import { Dialog } from '@/ui/primitives/Dialog';
import { IconButton } from '@/ui/primitives/IconButton';
import { TextField } from '@/ui/primitives/TextField';
import { Screen } from '@/ui/shell/Screen';
import { SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

import { ExercisePickerSheet, type ExercisePickerSheetProps } from './ExercisePickerSheet';
import {
  buildSaveRequest,
  completeSet,
  extendRest,
  finishWorkout,
  getElapsedSeconds,
  getRestRemainingSeconds,
  getSetCounts,
  getSetError,
  type LiveWorkout,
  skipRest,
  undoSet,
  updateLiveBlocks,
} from './live-workout';
import { ReorderAnnouncement, ReorderItem, useReorder } from './ReorderItem';
import { RestTimer } from './RestTimer';
import { formatDuration, parseDecimalInput } from './units';
import {
  addExerciseBlock,
  addSet,
  changeSet,
  type EditableExerciseBlock,
  MAX_TITLE_LENGTH,
  moveBlock,
  removeSet,
  updateBlock,
} from './workout-form';
import { WorkoutExerciseBlock } from './WorkoutExerciseBlock';
import { WorkoutNotesField } from './WorkoutNotesField';

type Change = (workout: LiveWorkout) => LiveWorkout;

export interface LiveWorkoutViewProps {
  testID?: string;
  /** The unit of the inputs is `workout.unitSystem`, not the profile's. */
  workout: LiveWorkout;
  /** Applies a `live-workout` operation, as `liveWorkoutStore.update` does. */
  onChange: (change: Change) => void;
  /** Locks the form, Back, `Finish`, and `Discard` while a save runs. */
  saving?: boolean;
  /** Why the last save failed. */
  error?: string | null;
  onDismissError?: () => void;
  /**
   * `Finish`, and its retry: called only with a valid request, after the elapsed time has
   * stopped, and not again until it settles.
   */
  onFinish: (payload: WorkoutSessionCreateRequest) => Promise<void>;
  /** Called once the user has confirmed. */
  onDiscard: () => void;
  onBack: () => void;
  /** Picker overrides so KitScreen can preview without network calls. */
  loadExercises?: ExercisePickerSheetProps['loadExercises'];
  createExercise?: ExercisePickerSheetProps['createExercise'];
}

export function LiveWorkoutView({
  testID = 'live-workout-screen',
  workout,
  onChange,
  saving = false,
  error,
  onDismissError,
  onFinish,
  onDiscard,
  onBack,
  loadExercises,
  createExercise,
}: LiveWorkoutViewProps) {
  const { palette, spectrum } = useTheme().firstLight;
  const [pickerVisible, setPickerVisible] = useState(false);
  const [discardVisible, setDiscardVisible] = useState(false);
  const [pendingRemoval, setPendingRemoval] = useState<EditableExerciseBlock | null>(null);
  /** Sets the user tried to complete or save; their error shows until they are valid. */
  const [flaggedSetIds, setFlaggedSetIds] = useState<readonly string[]>([]);
  const [titleError, setTitleError] = useState<string | null>(null);
  const [notesError, setNotesError] = useState<string | null>(null);
  const [blocksError, setBlocksError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const finishInFlightRef = useRef(false);
  // By `localId`, and of the view only: it is not part of the stored workout.
  const [expandedIds, setExpandedIds] = useState<ReadonlySet<string>>(() => new Set());
  const [followedSetId, setFollowedSetId] = useState<string | null>(null);
  const reorder = useReorder(expandedIds);

  const { blocks, completedSetIds, currentSetId } = workout;

  const expandBlocksWith = (setIds: readonly string[]) => {
    const ids = blocks
      .filter((block) => block.sets.some((row) => setIds.includes(row.localId)))
      .map((block) => block.localId);
    setExpandedIds((prev) => new Set([...prev, ...ids]));
  };
  // Opens the exercise of each new current set and closes none. Adjusted while drawing, so the
  // set is never shown closed first.
  if (currentSetId !== followedSetId) {
    setFollowedSetId(currentSetId);
    if (currentSetId !== null) expandBlocksWith([currentSetId]);
  }

  const toggleBlock = (blockId: string) =>
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (!next.delete(blockId)) {
        next.add(blockId);
      }
      return next;
    });

  const { completed, total } = getSetCounts(workout);
  const setErrors: Record<string, string> = {};
  for (const id of flaggedSetIds) {
    const message = getSetError(workout, id);
    if (message) setErrors[id] = message;
  }

  const banner = formError || error;

  // iOS has no live regions, as in `LoadError`.
  useEffect(() => {
    if (banner && Platform.OS === 'ios') {
      AccessibilityInfo.announceForAccessibilityWithOptions(banner, { queue: true });
    }
  }, [banner]);

  const editBlocks = (
    update: (current: readonly EditableExerciseBlock[]) => EditableExerciseBlock[],
  ) => {
    setBlocksError(null);
    onChange((current) => updateLiveBlocks(current, update));
  };

  const addExercise = (exercise: ExerciseResponse) => {
    const [added] = addExerciseBlock([], exercise);
    editBlocks((prev) => [...prev, added]);
    setExpandedIds((prev) => new Set(prev).add(added.localId));
  };

  const removeBlock = (blockId: string) =>
    editBlocks((prev) => prev.filter((block) => block.localId !== blockId));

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

  const toggleSet = (setId: string) => {
    if (completedSetIds.includes(setId)) {
      onChange((current) => undoSet(current, setId));
    } else if (getSetError(workout, setId)) {
      const flagged = [...flaggedSetIds, setId];
      setFlaggedSetIds(flagged);
      // An error must be in view, also in an exercise that was collapsed again.
      expandBlocksWith(flagged.filter((id) => getSetError(workout, id)));
    } else {
      // The change runs at the press, so the rest starts then.
      onChange((current) => completeSet(current, setId, Date.now()));
    }
  };

  const finish = async () => {
    if (finishInFlightRef.current || saving) {
      return;
    }
    const now = Date.now();
    const result = buildSaveRequest(finishWorkout(workout, now), now);
    setTitleError(result.titleError);
    setNotesError(result.notesError);
    setBlocksError(result.blocksError);
    setFlaggedSetIds(Object.keys(result.setErrors));
    expandBlocksWith(Object.keys(result.setErrors));
    if (!result.payload) {
      onDismissError?.();
      setFormError('Fix the highlighted fields before saving.');
      return;
    }
    setFormError(null);
    onChange((current) => finishWorkout(current, now));
    finishInFlightRef.current = true;
    try {
      await onFinish(result.payload);
    } finally {
      finishInFlightRef.current = false;
    }
  };

  const groups = blocks.map((block) =>
    block.sets.map((row) => ({
      id: row.localId,
      weight: parseDecimalInput(row.weightInput),
      reps: parseDecimalInput(row.repsInput),
      done: completedSetIds.includes(row.localId),
    })),
  );
  const currentStar = blocks.flatMap((block, group) =>
    block.sets.flatMap((row, set) => (row.localId === currentSetId ? [{ group, set }] : [])),
  )[0];

  return (
    <Screen
      testID={testID}
      side={
        <>
          {/* Beside Finish, so it is in view when Finish is pressed. */}
          {banner ? (
            <View testID="live-workout-error-banner" style={styles.row}>
              <Text
                accessibilityRole="alert"
                testID="live-workout-error-banner-message"
                style={[TYPE_ROLES.body, styles.fill, { color: spectrum.dangerText }]}
              >
                {banner}
              </Text>
              <IconButton
                testID="live-workout-error-banner-dismiss"
                icon="close"
                label="Dismiss error"
                onPress={() => {
                  setFormError(null);
                  onDismissError?.();
                }}
              />
            </View>
          ) : null}
          <View style={styles.actions}>
            <Button
              testID="workout-add-exercise-button"
              label="+ Exercise"
              accessibilityLabel="Add exercise"
              variant="secondary"
              disabled={saving}
              onPress={() => setPickerVisible(true)}
              style={styles.action}
            />
            <Button
              testID="live-workout-finish-button"
              label={completed < total ? `Finish with ${completed} of ${total} sets` : 'Finish'}
              loading={saving}
              disabled={saving || completed === 0}
              onPress={() => void finish()}
              style={styles.action}
            />
          </View>
          <Button
            testID="live-workout-discard-button"
            label="Discard workout"
            variant="ghost"
            disabled={saving}
            onPress={() => setDiscardVisible(true)}
          />
        </>
      }
    >
      <View style={styles.row}>
        <IconButton
          testID="live-workout-back-button"
          icon="back"
          label="Back"
          disabled={saving}
          onPress={onBack}
        />
        <View style={styles.heading}>
          <View style={styles.fill}>
            <Text accessibilityRole="header" style={[TYPE_ROLES.heading, { color: palette.ink }]}>
              {workout.title.trim() || 'Workout'}
            </Text>
            <Text
              testID="live-workout-set-count"
              style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}
            >
              {`${completed} of ${total} ${total === 1 ? 'set' : 'sets'}`}
            </Text>
          </View>
          <ElapsedTime workout={workout} />
        </View>
      </View>

      {total > 0 ? (
        <SetStars testID="live-workout-stars" groups={groups} current={currentStar} />
      ) : null}

      <TextField
        testID="workout-title-input"
        label="Title"
        autoCapitalize="sentences"
        maxLength={MAX_TITLE_LENGTH}
        editable={!saving}
        value={workout.title}
        onChangeText={(title) => {
          setTitleError(null);
          onChange((current) => ({ ...current, title }));
        }}
        error={titleError}
      />

      {blocksError ? (
        <Text
          accessibilityRole="alert"
          testID="live-workout-blocks-error"
          style={[TYPE_ROLES.caption, { color: spectrum.dangerText }]}
        >
          {blocksError}
        </Text>
      ) : null}

      <View>
        {blocks.map((block, index) => {
          const expanded = expandedIds.has(block.localId);
          return (
            <ReorderItem key={block.localId} id={block.localId} reorder={reorder}>
              <WorkoutExerciseBlock
                block={block}
                index={index}
                blockCount={blocks.length}
                unitSystem={workout.unitSystem}
                disabled={saving}
                setErrors={setErrors}
                warnMissingWeight={workout.templateId !== null}
                expanded={expanded}
                onToggle={() => toggleBlock(block.localId)}
                checkOff={{
                  completedSetIds,
                  currentSetId,
                  onToggle: toggleSet,
                  renderBelowSet: (setId) =>
                    workout.rest?.setId === setId ? (
                      <Rest workout={workout} onChange={onChange} />
                    ) : null,
                }}
                onMove={(direction) => {
                  reorder.recordMove(blocks, index, direction);
                  editBlocks((prev) => moveBlock(prev, index, direction));
                }}
                onRemove={() => requestRemoveBlock(block)}
                onToggleRpe={() =>
                  editBlocks((prev) =>
                    updateBlock(prev, block.localId, (item) => ({
                      ...item,
                      showRpe: !item.showRpe,
                    })),
                  )
                }
                onAddSet={() => editBlocks((prev) => addSet(prev, block.localId))}
                onRemoveSet={(setId) => editBlocks((prev) => removeSet(prev, block.localId, setId))}
                onChangeSet={(setId, field, value) =>
                  editBlocks((prev) => changeSet(prev, block.localId, setId, field, value))
                }
              />
              {/* A collapsed exercise draws no sets, so its running rest goes under it. */}
              {!expanded && block.sets.some((row) => row.localId === workout.rest?.setId) ? (
                // The space the block has above it, so it does not end on the next divider.
                <View style={styles.collapsedRest}>
                  <Rest workout={workout} onChange={onChange} />
                </View>
              ) : null}
            </ReorderItem>
          );
        })}
        <ReorderAnnouncement reorder={reorder} />
      </View>

      <WorkoutNotesField
        value={workout.notes}
        editable={!saving}
        error={notesError}
        onChangeText={(notes) => {
          setNotesError(null);
          onChange((current) => ({ ...current, notes }));
        }}
      />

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

      <Dialog
        testID="live-workout-discard"
        visible={discardVisible}
        title="Discard this workout?"
        message="The sets you entered have not been saved."
        cancelLabel="Keep going"
        confirmLabel="Discard"
        onCancel={() => setDiscardVisible(false)}
        onConfirm={() => {
          setDiscardVisible(false);
          onDiscard();
        }}
      />
    </Screen>
  );
}

// The two parts that show a time: only they are drawn again each second. Neither is a live
// region, so the time is not announced every second (AC-14).
function ElapsedTime({ workout }: { workout: LiveWorkout }) {
  const { palette } = useTheme().firstLight;
  const elapsed = formatDuration(getElapsedSeconds(workout, useNow()));

  return (
    <Text
      testID="live-workout-elapsed"
      accessibilityLabel={`Elapsed time ${elapsed}`}
      style={[TYPE_ROLES.title, { color: palette.ink }]}
    >
      {elapsed}
    </Text>
  );
}

function Rest({
  workout,
  onChange,
}: {
  workout: LiveWorkout;
  onChange: (change: Change) => void;
}) {
  const now = useNow();

  return (
    <RestTimer
      testID="live-workout-rest"
      remaining={getRestRemainingSeconds(workout, now)}
      total={workout.rest?.totalSeconds ?? 0}
      onExtend={() => {
        const pressedAt = Date.now();
        onChange((current) => extendRest(current, pressedAt));
      }}
      onSkip={() => onChange(skipRest)}
    />
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  // The time goes under the title when large text leaves no room beside it.
  heading: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: SPACING.sm,
  },
  fill: {
    flexGrow: 1,
    flexShrink: 1,
  },
  collapsedRest: {
    paddingBottom: SPACING.lg,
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
