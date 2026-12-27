// Sheet to create or edit a custom exercise, from the catalog or the picker: US-0033 AC-8.
import type { ExerciseResponse, ExerciseWriteRequest } from '@elumia/api-client';
import { createExercise, updateExercise } from '@elumia/api-client';
import { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/features/theme/ThemeProvider';
import { EQUIPMENT_OPTIONS, MUSCLE_GROUP_OPTIONS } from '@/features/workouts/exercise-options';
import { apiClient } from '@/lib/api';
import { parseApiError } from '@/lib/api-error';
import { BottomSheet } from '@/ui/primitives/BottomSheet';
import { Button } from '@/ui/primitives/Button';
import { ChipGroup } from '@/ui/primitives/ChipGroup';
import { LoadError } from '@/ui/primitives/LoadError';
import { SegmentedControl, type SegmentOptions } from '@/ui/primitives/SegmentedControl';
import { TextField } from '@/ui/primitives/TextField';
import { SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

type Modality = ExerciseWriteRequest['modality'];
type MuscleGroup = ExerciseWriteRequest['muscle_group'];
type Equipment = ExerciseWriteRequest['equipment'];

const MODALITY_OPTIONS: SegmentOptions<Modality> = [
  { value: 'strength', label: 'Strength' },
  { value: 'cardio', label: 'Cardio' },
];

// Each origin keeps the `testID` values and the error text of the form it replaces.
const ORIGINS = {
  catalog: {
    saveError: 'Unable to save exercise. Check your connection and try again.',
    createLabel: 'Create',
    ids: {
      sheet: 'exercise-form',
      error: 'exercise-form-error',
      name: 'exercise-form-name',
      modality: 'exercise-form-modality',
      muscleGroup: 'exercise-form-muscle-group',
      equipment: 'exercise-form-equipment',
      cancel: 'exercise-form-cancel',
      submit: 'exercise-form-submit',
    },
  },
  picker: {
    saveError: 'Unable to create custom exercise. Please try again.',
    createLabel: 'Create and add',
    ids: {
      sheet: 'custom-exercise-form-card',
      error: 'custom-exercise-error-banner',
      name: 'custom-exercise-name-input',
      modality: 'custom-exercise-modality',
      muscleGroup: 'custom-exercise-muscle-group',
      equipment: 'custom-exercise-equipment',
      cancel: 'custom-exercise-cancel-button',
      submit: 'custom-exercise-submit-button',
    },
  },
} as const;

export interface SaveExerciseResult {
  data?: ExerciseResponse;
  error?: unknown;
  response?: { status?: number };
}

export interface CustomExerciseSheetProps {
  visible: boolean;
  /** `null` creates a new custom exercise. */
  exercise: ExerciseResponse | null;
  /** Which screen opens the sheet. */
  origin?: keyof typeof ORIGINS;
  /** Name a new exercise starts with, such as the picker search text. */
  initialName?: string;
  onClose: () => void;
  /** Receives the saved exercise. The parent then closes the sheet. */
  onSaved: (exercise: ExerciseResponse) => void;
  /** Reloads the catalog after a `409` and returns it. */
  onConflict?: () => Promise<ExerciseResponse[] | undefined>;
  /** Optional submit override so KitScreen can preview saving without network calls. */
  onSubmit?: (body: ExerciseWriteRequest, exerciseId?: string) => Promise<SaveExerciseResult>;
}

const defaultSubmit = (
  body: ExerciseWriteRequest,
  exerciseId?: string,
): Promise<SaveExerciseResult> =>
  exerciseId
    ? updateExercise({ client: apiClient, path: { exercise_id: exerciseId }, body })
    : createExercise({ client: apiClient, body });

export function CustomExerciseSheet({
  visible,
  exercise,
  origin = 'catalog',
  initialName = '',
  onClose,
  onSaved,
  onConflict,
  onSubmit = defaultSubmit,
}: CustomExerciseSheetProps) {
  const { palette } = useTheme().firstLight;
  const { ids, saveError, createLabel } = ORIGINS[origin];

  const [name, setName] = useState('');
  const [modality, setModality] = useState<Modality>('strength');
  const [muscleGroup, setMuscleGroup] = useState<MuscleGroup>('chest');
  const [equipment, setEquipment] = useState<Equipment>('dumbbell');
  const [nameError, setNameError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const inFlightRef = useRef(false);

  // The fields reset on each opening, not when the same exercise is reloaded while open.
  const exerciseId = exercise?.id;
  const [opened, setOpened] = useState<{ visible: boolean; exerciseId?: string }>({
    visible: false,
  });
  if (visible !== opened.visible || (visible && exerciseId !== opened.exerciseId)) {
    setOpened({ visible, exerciseId });
    if (visible) {
      setName(exercise?.name ?? initialName);
      setModality(exercise?.modality ?? 'strength');
      setMuscleGroup(exercise?.muscle_group ?? 'chest');
      setEquipment(exercise?.equipment ?? 'dumbbell');
      setNameError(null);
      setSubmitError(null);
    }
  }

  const modalityLocked = Boolean(exercise?.is_in_use);

  const selectModality = (next: Modality) => {
    setModality(next);
    // Switching back to the saved modality restores its saved group and equipment.
    if (exercise && next === exercise.modality) {
      setMuscleGroup(exercise.muscle_group);
      setEquipment(exercise.equipment);
      return;
    }
    if (next === 'cardio') {
      setMuscleGroup('cardio');
      setEquipment('cardio_machine');
    } else if (muscleGroup === 'cardio') {
      setMuscleGroup('chest');
      setEquipment('dumbbell');
    }
  };

  const save = async () => {
    if (inFlightRef.current) {
      return;
    }
    const trimmed = name.trim();
    if (!trimmed || trimmed.length > 80) {
      setNameError(
        trimmed ? 'Exercise name must be 80 characters or fewer.' : 'Enter an exercise name.',
      );
      return;
    }

    inFlightRef.current = true;
    setSaving(true);
    setNameError(null);
    setSubmitError(null);

    try {
      const result = await onSubmit(
        { name: trimmed, modality, muscle_group: muscleGroup, equipment },
        exerciseId,
      );

      if (result.data) {
        onSaved(result.data);
        return;
      }
      if (result.response?.status === 401) {
        return;
      }
      const parsed = parseApiError(result.error, saveError);
      setNameError(parsed.fieldErrors.name ?? null);
      setSubmitError(parsed.message);
      // `is_in_use` may be out of date: a newly locked modality goes back to the saved one.
      if (result.response?.status === 409) {
        const latest = (await onConflict?.())?.find((item) => item.id === exerciseId);
        if (latest?.is_in_use && latest.modality !== modality) {
          setModality(latest.modality);
          setMuscleGroup(latest.muscle_group);
          setEquipment(latest.equipment);
        }
      }
    } catch (err) {
      setSubmitError(parseApiError(err, saveError).message);
    } finally {
      inFlightRef.current = false;
      setSaving(false);
    }
  };

  const title = exercise ? 'Edit exercise' : 'New exercise';
  const caption = [TYPE_ROLES.caption, { color: palette.inkSecondary }];

  return (
    <BottomSheet
      testID={ids.sheet}
      visible={visible}
      label={title}
      onClose={onClose}
      dismissible={!saving}
    >
      <Text accessibilityRole="header" style={[TYPE_ROLES.heading, { color: palette.ink }]}>
        {title}
      </Text>

      <TextField
        testID={ids.name}
        label="Exercise name"
        value={name}
        onChangeText={(text) => {
          setName(text);
          setNameError(null);
        }}
        placeholder="e.g. Zercher Squat"
        autoCapitalize="words"
        maxLength={80}
        editable={!saving}
        error={nameError}
      />

      <View style={styles.group}>
        <Text style={caption}>Modality</Text>
        <SegmentedControl
          testID={ids.modality}
          label="Modality"
          options={MODALITY_OPTIONS}
          value={modality}
          onChange={selectModality}
          disabled={saving || modalityLocked}
        />
        {modalityLocked ? (
          <Text style={caption}>
            Modality is locked: this exercise is used by a workout session or template.
          </Text>
        ) : null}
      </View>

      <View style={styles.group}>
        <Text style={caption}>Muscle group</Text>
        <ChipGroup
          testID={ids.muscleGroup}
          label="Muscle group"
          options={MUSCLE_GROUP_OPTIONS}
          value={muscleGroup}
          onChange={setMuscleGroup}
          disabled={saving}
        />
      </View>

      <View style={styles.group}>
        <Text style={caption}>Equipment</Text>
        <ChipGroup
          testID={ids.equipment}
          label="Equipment"
          options={EQUIPMENT_OPTIONS}
          value={equipment}
          onChange={setEquipment}
          disabled={saving}
        />
      </View>

      <LoadError testID={ids.error} message={submitError} onRetry={() => void save()} />

      <View style={styles.actions}>
        <Button
          testID={ids.cancel}
          variant="secondary"
          label="Cancel"
          disabled={saving}
          onPress={onClose}
        />
        <Button
          testID={ids.submit}
          label={exercise ? 'Save' : createLabel}
          loading={saving}
          onPress={() => void save()}
          style={styles.submit}
        />
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  group: {
    gap: SPACING.sm,
  },
  actions: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
  submit: {
    flex: 1,
  },
});
