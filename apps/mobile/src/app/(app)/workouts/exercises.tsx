import type { ExerciseResponse, ExerciseWriteRequest } from '@elumia/api-client';
import {
  createExercise,
  deleteExercise,
  listExercises,
  updateExercise,
} from '@elumia/api-client';
import { type Href, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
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
import { ScreenContainer } from '@/components/ScreenContainer';
import { SegmentedControl } from '@/components/SegmentedControl';
import { SelectField } from '@/components/SelectField';
import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES, TABULAR_NUMS } from '@/features/theme/tokens';
import { ConfirmModal } from '@/features/workouts/ConfirmModal';
import { ExerciseArtworkThumbnail } from '@/features/workouts/exercise-artwork';
import {
  EQUIPMENT_OPTIONS,
  formatEquipmentLabel,
  formatMuscleGroupLabel,
  getMuscleGroupColor,
  MUSCLE_GROUP_OPTIONS,
  MUSCLE_GROUP_SECTIONS,
} from '@/features/workouts/ExercisePickerModal';
import { apiClient } from '@/lib/api';

type Modality = ExerciseWriteRequest['modality'];
type MuscleGroup = ExerciseWriteRequest['muscle_group'];
type Equipment = ExerciseWriteRequest['equipment'];

const LOAD_ERROR = 'Unable to load exercises. Check your connection and try again.';
const SAVE_ERROR = 'Unable to save exercise. Check your connection and try again.';
const DELETE_ERROR = 'Unable to delete exercise. Check your connection and try again.';

interface ExerciseFormProps {
  /** `null` creates a new custom exercise. */
  exercise: ExerciseResponse | null;
  onClose: () => void;
  onSaved: () => void;
  /** Reloads the catalog after a 409 and returns it. */
  onConflict: () => Promise<ExerciseResponse[] | undefined>;
}

function ExerciseForm({ exercise, onClose, onSaved, onConflict }: ExerciseFormProps) {
  const { colors } = useTheme();
  const [name, setName] = useState(exercise?.name ?? '');
  const [modality, setModality] = useState<Modality>(exercise?.modality ?? 'strength');
  const [muscleGroup, setMuscleGroup] = useState<MuscleGroup>(exercise?.muscle_group ?? 'chest');
  const [equipment, setEquipment] = useState<Equipment>(exercise?.equipment ?? 'dumbbell');
  const [nameError, setNameError] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const inFlightRef = useRef(false);

  const modalityLocked = Boolean(exercise?.is_in_use);

  const selectModality = (next: Modality) => {
    if (next === modality) {
      return;
    }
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
    setBannerError(null);

    const body: ExerciseWriteRequest = {
      name: trimmed,
      modality,
      muscle_group: muscleGroup,
      equipment,
    };

    try {
      const result = exercise
        ? await updateExercise({ client: apiClient, path: { exercise_id: exercise.id }, body })
        : await createExercise({ client: apiClient, body });

      if (result.data) {
        onSaved();
        return;
      }
      if (result.response?.status !== 401) {
        const parsed = parseApiError(result.error, SAVE_ERROR);
        setNameError(parsed.fieldErrors.name ?? null);
        setBannerError(parsed.message);
      }
      // `is_in_use` may be out of date: a newly locked modality goes back to the saved one.
      if (result.response?.status === 409) {
        const latest = (await onConflict())?.find((item) => item.id === exercise?.id);
        if (latest?.is_in_use && latest.modality !== modality) {
          setModality(latest.modality);
          setMuscleGroup(latest.muscle_group);
          setEquipment(latest.equipment);
        }
      }
    } catch (err) {
      setBannerError(parseApiError(err, SAVE_ERROR).message);
    } finally {
      inFlightRef.current = false;
      setSaving(false);
    }
  };

  return (
    <Modal
      visible
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={saving ? undefined : onClose}
    >
      <SafeAreaView style={[styles.modalSafeArea, { backgroundColor: colors.void }]}>
        <ScrollView
          contentContainerStyle={styles.modalScroll}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.modalColumn}>
            <ObservatoryCard
              code={exercise ? 'EDIT // CUSTOM EXERCISE' : 'NEW // CUSTOM EXERCISE'}
              telemetry={modality.toUpperCase()}
              testID="exercise-form"
            >
              {bannerError ? (
                <ErrorBanner
                  message={bannerError}
                  onDismiss={() => setBannerError(null)}
                  testID="exercise-form-error"
                />
              ) : null}

              <FormField
                label="Exercise Name"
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
                testID="exercise-form-name"
              />

              <SegmentedControl<Modality>
                label="Modality"
                value={modality}
                onChange={selectModality}
                disabled={saving || modalityLocked}
                testID="exercise-form-modality"
                options={[
                  { value: 'strength', label: 'Strength' },
                  { value: 'cardio', label: 'Cardio' },
                ]}
              />
              {modalityLocked ? (
                <Text style={[styles.note, { color: colors.inkSecondary }]}>
                  Modality is locked: this exercise is used by a workout session or template.
                </Text>
              ) : null}

              <SelectField<MuscleGroup>
                label="Muscle Group"
                value={muscleGroup}
                options={MUSCLE_GROUP_OPTIONS}
                onChange={setMuscleGroup}
                disabled={saving}
                testID="exercise-form-muscle-group"
              />
              <SelectField<Equipment>
                label="Equipment"
                value={equipment}
                options={EQUIPMENT_OPTIONS}
                onChange={setEquipment}
                disabled={saving}
                testID="exercise-form-equipment"
              />

              <View style={styles.formActions}>
                <Button
                  label="Cancel"
                  variant="ghost"
                  size="sm"
                  disabled={saving}
                  testID="exercise-form-cancel"
                  onPress={onClose}
                  style={styles.formButton}
                />
                <Button
                  label={exercise ? 'Save' : 'Create'}
                  size="sm"
                  loading={saving}
                  testID="exercise-form-submit"
                  onPress={() => void save()}
                  style={styles.formButton}
                />
              </View>
            </ObservatoryCard>
          </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

export default function ExerciseCatalogScreen() {
  const router = useRouter();
  const { colors } = useTheme();

  const [exercises, setExercises] = useState<ExerciseResponse[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [form, setForm] = useState<{ exercise: ExerciseResponse | null } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ExerciseResponse | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const requestRef = useRef(0);
  const deleteLockRef = useRef(false);

  const loadExercises = useCallback(async () => {
    const request = ++requestRef.current;
    try {
      const result = await listExercises({ client: apiClient });
      if (request !== requestRef.current) {
        return;
      }
      if (result.data) {
        setExercises(result.data);
        setLoadError(null);
        return result.data;
      } else if (result.response?.status !== 401) {
        setLoadError(parseApiError(result.error, LOAD_ERROR).message);
      }
    } catch (err) {
      if (request === requestRef.current) {
        setLoadError(parseApiError(err, LOAD_ERROR).message);
      }
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void Promise.resolve().then(loadExercises);
    }, [loadExercises]),
  );

  const retry = () => {
    setLoadError(null);
    void loadExercises();
  };

  const confirmDelete = async () => {
    const target = deleteTarget;
    setDeleteTarget(null);
    if (!target || deleteLockRef.current) {
      return;
    }
    deleteLockRef.current = true;
    setDeletingId(target.id);
    setDeleteError(null);

    try {
      const result = await deleteExercise({
        client: apiClient,
        path: { exercise_id: target.id },
      });
      if (result.response?.status === 401) {
        return;
      }
      if (result.error) {
        setDeleteError(parseApiError(result.error, DELETE_ERROR).message);
      }
      // Also after a failure: a 409 means `is_in_use` here is out of date.
      await loadExercises();
    } catch (err) {
      setDeleteError(parseApiError(err, DELETE_ERROR).message);
    } finally {
      deleteLockRef.current = false;
      setDeletingId(null);
    }
  };

  const query = search.trim().toLowerCase();
  const visible = (exercises ?? []).filter(
    (item) =>
      !query ||
      item.name.toLowerCase().includes(query) ||
      item.muscle_group.toLowerCase().includes(query) ||
      item.equipment.toLowerCase().includes(query),
  );
  const custom = visible.filter((item) => item.is_custom);
  const sections = [
    ...(custom.length > 0 ? [{ key: 'custom', title: 'MY CUSTOM', data: custom }] : []),
    ...MUSCLE_GROUP_SECTIONS.map((group) => ({
      key: group.key as string,
      title: group.label,
      data: visible.filter((item) => !item.is_custom && item.muscle_group === group.key),
    })).filter((section) => section.data.length > 0),
  ];

  const goBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(app)/workouts' as Href);
    }
  };

  return (
    <ScreenContainer centered={false} testID="exercise-catalog-screen">
      <View style={styles.header}>
        <Button
          label="← History"
          variant="ghost"
          size="sm"
          testID="catalog-back-button"
          onPress={goBack}
        />
        <Text accessibilityRole="header" style={[styles.title, { color: colors.inkPrimary }]}>
          Exercises
        </Text>
        <Button
          label="+ Custom"
          size="sm"
          testID="catalog-add-button"
          onPress={() => setForm({ exercise: null })}
        />
      </View>

      <FormField
        label="Search Catalog"
        value={search}
        onChangeText={setSearch}
        placeholder="Filter by name, muscle, or equipment..."
        testID="catalog-search"
      />

      {loadError ? (
        <ErrorBanner message={loadError} onRetry={retry} testID="catalog-load-error" />
      ) : null}
      {deleteError ? (
        <ErrorBanner
          message={deleteError}
          onDismiss={() => setDeleteError(null)}
          testID="catalog-delete-error"
        />
      ) : null}

      {exercises === null && !loadError ? (
        <View style={styles.loadingState} testID="catalog-loading">
          <ActivityIndicator size="small" color={colors.brandAmber} />
          <Text style={[styles.meta, { color: colors.inkSecondary }]}>
            SYNCING EXERCISE CATALOG...
          </Text>
        </View>
      ) : null}

      {exercises !== null && sections.length === 0 ? (
        <Text testID="catalog-empty" style={[styles.note, { color: colors.inkSecondary }]}>
          No matching exercises.
        </Text>
      ) : null}

      {sections.map((section) => (
        <View key={section.key} style={styles.section} testID={`catalog-section-${section.key}`}>
          <Text
            accessibilityRole="header"
            style={[
              styles.sectionTitle,
              { color: colors.brandAmber, borderBottomColor: colors.hairline },
            ]}
          >
            {`${section.title} // ${section.data.length}`}
          </Text>

          {section.data.map((item) => (
            <View
              key={item.id}
              testID={`catalog-item-${item.slug ?? item.id}`}
              style={[
                styles.row,
                { backgroundColor: colors.surface, borderColor: colors.hairline },
              ]}
            >
              <Pressable
                accessibilityRole="link"
                accessibilityLabel={`Open insights for ${item.name}`}
                testID={`catalog-link-${item.slug ?? item.id}`}
                onPress={() => router.push(`/(app)/workouts/insights/${item.id}` as never)}
                style={styles.rowMain}
              >
                <ExerciseArtworkThumbnail
                  slug={item.slug}
                  muscleGroup={item.muscle_group}
                  equipment={item.equipment}
                  accentColor={getMuscleGroupColor(item.muscle_group)}
                  size={38}
                  testID={`catalog-thumb-${item.slug ?? item.id}`}
                />
                <View style={styles.rowText}>
                  <Text numberOfLines={1} style={[styles.name, { color: colors.inkPrimary }]}>
                    {item.name}
                  </Text>
                  <Text numberOfLines={1} style={[styles.meta, { color: colors.inkMuted }]}>
                    {`${formatMuscleGroupLabel(item.muscle_group)} · ${formatEquipmentLabel(item.equipment)}`}
                  </Text>
                </View>
              </Pressable>

              {item.is_custom ? (
                <View style={styles.rowActions}>
                  {item.is_in_use ? (
                    <Text
                      testID={`catalog-in-use-${item.id}`}
                      style={[styles.note, styles.rowNote, { color: colors.inkSecondary }]}
                    >
                      In use by a workout session or template: modality and delete are locked.
                    </Text>
                  ) : null}
                  <Button
                    label="Edit"
                    variant="ghost"
                    size="sm"
                    disabled={deletingId !== null}
                    accessibilityLabel={`Edit ${item.name}`}
                    testID={`catalog-edit-${item.id}`}
                    onPress={() => setForm({ exercise: item })}
                  />
                  <Button
                    label="Delete"
                    variant="danger"
                    size="sm"
                    loading={deletingId === item.id}
                    disabled={item.is_in_use || deletingId !== null}
                    accessibilityLabel={`Delete ${item.name}`}
                    testID={`catalog-delete-${item.id}`}
                    onPress={() => setDeleteTarget(item)}
                  />
                </View>
              ) : null}
            </View>
          ))}
        </View>
      ))}

      {form ? (
        <ExerciseForm
          exercise={
            form.exercise &&
            (exercises?.find((item) => item.id === form.exercise?.id) ?? form.exercise)
          }
          onConflict={loadExercises}
          onClose={() => setForm(null)}
          onSaved={() => {
            setForm(null);
            void loadExercises();
          }}
        />
      ) : null}

      <ConfirmModal
        visible={deleteTarget !== null}
        code="CONFIRM // DELETE"
        title="Delete custom exercise?"
        body={`${deleteTarget?.name ?? 'This exercise'} will be removed from your catalog.`}
        cancelLabel="Cancel"
        confirmLabel="Delete"
        testIDPrefix="exercise-delete"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void confirmDelete()}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  title: {
    flex: 1,
    fontFamily: FONT_FAMILIES.sansSemiBold,
    fontSize: 20,
    lineHeight: 26,
  },
  loadingState: {
    alignItems: 'center',
    gap: 10,
    paddingVertical: 32,
  },
  section: {
    gap: 8,
  },
  sectionTitle: {
    fontFamily: FONT_FAMILIES.monoSemiBold,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.8,
    borderBottomWidth: 1,
    paddingBottom: 6,
    ...TABULAR_NUMS,
  },
  row: {
    borderWidth: 1,
    borderRadius: 2,
    paddingHorizontal: 10,
    paddingVertical: 9,
    gap: 8,
  },
  rowMain: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  name: {
    fontFamily: FONT_FAMILIES.sansMedium,
    fontSize: 14,
    lineHeight: 18,
  },
  meta: {
    fontFamily: FONT_FAMILIES.monoRegular,
    fontSize: 11,
    lineHeight: 15,
    ...TABULAR_NUMS,
  },
  note: {
    fontFamily: FONT_FAMILIES.sansRegular,
    fontSize: 12,
    lineHeight: 17,
  },
  rowActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 8,
  },
  rowNote: {
    flex: 1,
  },
  modalSafeArea: {
    flex: 1,
  },
  modalScroll: {
    padding: 16,
    paddingBottom: 32,
  },
  modalColumn: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
  },
  formActions: {
    flexDirection: 'row',
    gap: 10,
    paddingTop: 4,
  },
  formButton: {
    flex: 1,
  },
});
