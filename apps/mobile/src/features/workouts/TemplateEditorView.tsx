// First Light template editor: US-0033 AC-7, AC-11, AC-12.
// Loading, saving, and the discard guard belong to the screen that renders it.
import type { ExerciseResponse, WorkoutTemplateWriteRequest } from '@elumia/api-client';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/features/theme/ThemeProvider';
import { Button } from '@/ui/primitives/Button';
import { Dialog } from '@/ui/primitives/Dialog';
import { EmptyState } from '@/ui/primitives/EmptyState';
import { IconButton } from '@/ui/primitives/IconButton';
import { LoadError } from '@/ui/primitives/LoadError';
import { Skeleton, SkeletonGroup } from '@/ui/primitives/Skeleton';
import { TextField } from '@/ui/primitives/TextField';
import { Screen } from '@/ui/shell/Screen';
import { CONTROL_HEIGHT, SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

import { ExercisePickerSheet, type ExercisePickerSheetProps } from './ExercisePickerSheet';
import {
  type EditableExerciseBlock,
  type EditableSetRow,
  emptySetRow,
  hydrateBlocks,
  MAX_TEMPLATE_NAME_LENGTH,
  nextLocalId,
  type SetInputField,
  type TemplateDraft,
  validateTemplate,
} from './template-form';
import { ReorderAnnouncement, ReorderItem, useReorder } from './ReorderItem';
import { TemplateExerciseBlock } from './TemplateExerciseBlock';
import type { UnitSystem } from './units';

export interface TemplateEditorViewProps {
  /** Of the whole screen, such as `new-template-screen`. */
  testID?: string;
  title: string;
  unitSystem: UnitSystem;
  /** `null` until loaded. It seeds the form once: give the view a `key` to load another. */
  draft: TemplateDraft | null;
  /** The source no longer exists: shown without a retry. */
  notFound?: string | null;
  loadError?: string | null;
  onRetryLoad?: () => void;
  /** Locks the form and Back while a save runs. */
  submitting?: boolean;
  /** Why the last save failed. */
  saveError?: string | null;
  onDismissSaveError?: () => void;
  /** Called only with a valid form. */
  onSave: (payload: WorkoutTemplateWriteRequest) => void;
  onDirtyChange?: (dirty: boolean) => void;
  onBack: () => void;
  /** Picker overrides so KitScreen can preview without network calls. */
  loadExercises?: ExercisePickerSheetProps['loadExercises'];
  createExercise?: ExercisePickerSheetProps['createExercise'];
}

export function TemplateEditorView(props: TemplateEditorViewProps) {
  const { draft } = props;
  return draft ? <TemplateForm {...props} draft={draft} /> : <TemplatePending {...props} />;
}

function Header({ title, submitting, onBack }: TemplateEditorViewProps) {
  const { palette } = useTheme().firstLight;

  return (
    <View style={styles.header}>
      <IconButton
        testID="template-editor-back-button"
        icon="back"
        label="Back"
        disabled={submitting}
        onPress={onBack}
      />
      <Text
        accessibilityRole="header"
        style={[TYPE_ROLES.heading, styles.title, { color: palette.ink }]}
      >
        {title}
      </Text>
    </View>
  );
}

/** What is shown while there is no draft. */
function TemplatePending(props: TemplateEditorViewProps) {
  const { testID, notFound, loadError = null, onRetryLoad } = props;
  const { spectrum } = useTheme().firstLight;

  return (
    <Screen testID={testID}>
      <Header {...props} />
      {notFound ? (
        <Text
          accessibilityRole="alert"
          testID="template-editor-not-found"
          style={[TYPE_ROLES.body, { color: spectrum.dangerText }]}
        >
          {notFound}
        </Text>
      ) : (
        <>
          <LoadError
            testID="template-editor-load-error"
            message={loadError}
            onRetry={() => onRetryLoad?.()}
          />
          {loadError ? null : (
            <SkeletonGroup
              testID="template-editor-loading"
              label="Loading template"
              style={styles.skeleton}
            >
              <Skeleton height={CONTROL_HEIGHT.lg} />
              <Skeleton height={120} />
              <Skeleton height={120} />
            </SkeletonGroup>
          )}
        </>
      )}
    </Screen>
  );
}

function TemplateForm(props: TemplateEditorViewProps & { draft: TemplateDraft }) {
  const {
    testID,
    unitSystem,
    draft,
    submitting = false,
    saveError,
    onDismissSaveError,
    onSave,
    onDirtyChange,
    loadExercises,
    createExercise,
  } = props;
  const { spectrum } = useTheme().firstLight;

  const [name, setName] = useState(draft.name);
  const [blocks, setBlocks] = useState(() => hydrateBlocks(draft, unitSystem));
  // By `localId`, so the state stays with its exercise when the order changes.
  const [expandedIds, setExpandedIds] = useState<ReadonlySet<string>>(
    () => new Set(blocks.slice(0, 1).map((block) => block.localId)),
  );
  const reorder = useReorder(expandedIds);
  const [pickerVisible, setPickerVisible] = useState(false);
  const [pendingRemoval, setPendingRemoval] = useState<EditableExerciseBlock | null>(null);

  const [nameError, setNameError] = useState<string | null>(null);
  const [blocksError, setBlocksError] = useState<string | null>(null);
  const [blockErrors, setBlockErrors] = useState<Record<string, string>>({});
  const [setErrors, setSetErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const snapshot = JSON.stringify([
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
  const [initialSnapshot] = useState(snapshot);
  const dirty = snapshot !== initialSnapshot;

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  const updateSets = (blockId: string, update: (sets: EditableSetRow[]) => EditableSetRow[]) =>
    setBlocks((prev) =>
      prev.map((block) =>
        block.localId === blockId ? { ...block, sets: update(block.sets) } : block,
      ),
    );

  const clearLimitErrors = () => {
    setBlocksError(null);
    setBlockErrors({});
  };

  const clearSetError = (setId: string) =>
    setSetErrors((prev) => {
      const next = { ...prev };
      delete next[setId];
      return next;
    });

  const addExercise = (exercise: ExerciseResponse) => {
    setBlocksError(null);
    const added: EditableExerciseBlock = {
      localId: nextLocalId(),
      exerciseId: exercise.id,
      exerciseSlug: exercise.slug,
      exerciseName: exercise.name,
      modality: exercise.modality,
      muscleGroup: exercise.muscle_group,
      equipment: exercise.equipment,
      sets: [emptySetRow()],
    };
    setBlocks((prev) => [...prev, added]);
    setExpandedIds((prev) => new Set(prev).add(added.localId));
  };

  const moveBlock = (index: number, direction: -1 | 1) =>
    setBlocks((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(index + direction, 0, moved);
      return next;
    });

  const removeBlock = (blockId: string) => {
    clearLimitErrors();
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
      [row.repsMinInput, row.repsMaxInput, row.durationInput, row.distanceInput].some(
        (value) => value.trim() !== '',
      ),
    );
    if (hasValues) {
      setPendingRemoval(block);
    } else {
      removeBlock(block.localId);
    }
  };

  const save = () => {
    if (submitting) {
      return;
    }
    const result = validateTemplate(name, blocks, unitSystem);
    setNameError(result.nameError);
    setBlocksError(result.blocksError);
    setBlockErrors(result.blockErrors);
    setSetErrors(result.setErrors);
    // An error must be in view, also in an exercise that was collapsed again.
    const failedIds = blocks
      .filter(
        (block) =>
          result.blockErrors[block.localId] ||
          block.sets.some((row) => result.setErrors[row.localId]),
      )
      .map((block) => block.localId);
    setExpandedIds((prev) => new Set([...prev, ...failedIds]));
    if (!result.payload) {
      onDismissSaveError?.();
      setFormError('Fix the highlighted fields before saving.');
      return;
    }
    setFormError(null);
    onSave(result.payload);
  };

  const banner = formError ?? saveError;

  // iOS has no live regions, as in `LoadError`.
  useEffect(() => {
    if (banner && Platform.OS === 'ios') {
      AccessibilityInfo.announceForAccessibilityWithOptions(banner, { queue: true });
    }
  }, [banner]);

  return (
    <Screen
      testID={testID}
      side={
        <>
          {/* Beside Save, so it is in view when Save is pressed. */}
          {banner ? (
            <View testID="template-editor-error-banner" style={styles.banner}>
              <Text
                accessibilityRole="alert"
                testID="template-editor-error-banner-message"
                style={[TYPE_ROLES.body, styles.bannerText, { color: spectrum.dangerText }]}
              >
                {banner}
              </Text>
              <IconButton
                testID="template-editor-error-banner-dismiss"
                icon="close"
                label="Dismiss error"
                onPress={() => {
                  setFormError(null);
                  onDismissSaveError?.();
                }}
              />
            </View>
          ) : null}
          <View style={styles.actions}>
            <Button
              testID="template-add-exercise-button"
              label="+ Exercise"
              accessibilityLabel="Add exercise"
              variant="secondary"
              disabled={submitting}
              onPress={() => setPickerVisible(true)}
              style={styles.action}
            />
            <Button
              testID="template-save-button"
              label="Save"
              loading={submitting}
              disabled={submitting}
              onPress={save}
              style={styles.action}
            />
          </View>
        </>
      }
    >
      <Header {...props} />

      <View testID="template-editor" style={styles.form}>
        <TextField
          testID="template-name-input"
          label="Template name"
          placeholder="Push Day · Hypertrophy"
          autoCapitalize="sentences"
          maxLength={MAX_TEMPLATE_NAME_LENGTH}
          editable={!submitting}
          value={name}
          onChangeText={(text) => {
            setName(text);
            setNameError(null);
          }}
          error={nameError}
        />

        {blocksError ? (
          <Text
            accessibilityRole="alert"
            testID="template-blocks-error"
            style={[TYPE_ROLES.caption, { color: spectrum.dangerText }]}
          >
            {blocksError}
          </Text>
        ) : null}

        {blocks.length === 0 ? (
          <EmptyState
            testID="template-empty-blocks-card"
            title="No exercises yet"
            description="Add strength or cardio exercises to set targets for this template."
          />
        ) : (
          <View>
            {blocks.map((block, index) => (
              <ReorderItem key={block.localId} id={block.localId} reorder={reorder}>
                <TemplateExerciseBlock
                  block={block}
                  index={index}
                  blockCount={blocks.length}
                  unitSystem={unitSystem}
                  disabled={submitting}
                  setErrors={setErrors}
                  error={blockErrors[block.localId]}
                  expanded={expandedIds.has(block.localId)}
                  onToggle={() => toggleBlock(block.localId)}
                  onMove={(direction) => {
                    reorder.recordMove(blocks, index, direction);
                    moveBlock(index, direction);
                  }}
                  onRemove={() => requestRemoveBlock(block)}
                  onAddSet={() => {
                    clearLimitErrors();
                    // A new set starts from the target of the last one.
                    updateSets(block.localId, (sets) => [
                      ...sets,
                      { ...sets[sets.length - 1], localId: nextLocalId() },
                    ]);
                  }}
                  onRemoveSet={(setId) => {
                    clearLimitErrors();
                    clearSetError(setId);
                    updateSets(block.localId, (sets) =>
                      sets.filter((row) => row.localId !== setId),
                    );
                  }}
                  onChangeSet={(setId: string, field: SetInputField, value: string) => {
                    clearSetError(setId);
                    updateSets(block.localId, (sets) =>
                      sets.map((row) => (row.localId === setId ? { ...row, [field]: value } : row)),
                    );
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
        testID="template-remove-exercise"
        visible={pendingRemoval !== null}
        title="Remove exercise?"
        message={`${pendingRemoval?.exerciseName ?? 'This exercise'} and its sets will be removed from this template.`}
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

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  title: {
    flex: 1,
  },
  skeleton: {
    gap: SPACING.lg,
  },
  form: {
    gap: SPACING.lg,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  bannerText: {
    flex: 1,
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
