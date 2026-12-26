// First Light exercise catalog: US-0033 AC-8, AC-11, AC-12.
import type { ExerciseResponse } from '@elumia/api-client';
import { deleteExercise, listExercises } from '@elumia/api-client';
import { type Href, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/features/theme/ThemeProvider';
import { CustomExerciseSheet } from '@/features/workouts/CustomExerciseSheet';
import { ExerciseArtwork } from '@/features/workouts/ExerciseArtwork';
import {
  formatEquipmentLabel,
  formatMuscleGroupLabel,
  MUSCLE_GROUP_OPTIONS,
} from '@/features/workouts/exercise-options';
import { apiClient } from '@/lib/api';
import { parseApiError } from '@/lib/api-error';
import { Button } from '@/ui/primitives/Button';
import { Dialog } from '@/ui/primitives/Dialog';
import { EmptyState } from '@/ui/primitives/EmptyState';
import { IconButton } from '@/ui/primitives/IconButton';
import { LoadError } from '@/ui/primitives/LoadError';
import { Skeleton, SkeletonGroup } from '@/ui/primitives/Skeleton';
import { focusRing, NO_OUTLINE, useFocusVisible } from '@/ui/primitives/states';
import { TextField } from '@/ui/primitives/TextField';
import { Screen } from '@/ui/shell/Screen';
import { LINE_WIDTH, MIN_TOUCH_TARGET, SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

const LOAD_ERROR = 'Unable to load exercises. Check your connection and try again.';
const DELETE_ERROR = 'Unable to delete exercise. Check your connection and try again.';
const SKELETON_ROWS = [0, 1, 2, 3];

function ExerciseRow({
  exercise,
  deletingId,
  onOpen,
  onEdit,
  onDelete,
}: {
  exercise: ExerciseResponse;
  deletingId: string | null;
  onOpen: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { palette, derived } = useTheme().firstLight;
  const { focusVisible, focusProps } = useFocusVisible();
  const key = exercise.slug ?? exercise.id;
  const caption = [TYPE_ROLES.caption, { color: palette.inkSecondary }];

  return (
    <View testID={`catalog-item-${key}`} style={[styles.item, { borderTopColor: derived.line }]}>
      <Pressable
        testID={`catalog-link-${key}`}
        accessibilityRole="link"
        accessibilityLabel={`Open insights for ${exercise.name}`}
        onPress={onOpen}
        {...focusProps}
        style={({ pressed }) => [
          styles.link,
          pressed && { backgroundColor: derived.pressed },
          focusVisible && focusRing(palette.ink),
        ]}
      >
        <ExerciseArtwork
          testID={`catalog-thumb-${key}`}
          slug={exercise.slug}
          muscleGroup={exercise.muscle_group}
          equipment={exercise.equipment}
        />
        <View style={styles.text}>
          <Text style={[TYPE_ROLES.body, { color: palette.ink }]}>{exercise.name}</Text>
          <Text style={caption}>
            {`${formatMuscleGroupLabel(exercise.muscle_group)} · ${formatEquipmentLabel(exercise.equipment)}`}
          </Text>
        </View>
      </Pressable>

      {exercise.is_custom ? (
        <>
          {exercise.is_in_use ? (
            <Text testID={`catalog-in-use-${exercise.id}`} style={caption}>
              In use by a workout session or template: modality and delete are locked.
            </Text>
          ) : null}
          <View style={styles.actions}>
            <Button
              testID={`catalog-edit-${exercise.id}`}
              variant="secondary"
              size="sm"
              label="Edit"
              accessibilityLabel={`Edit ${exercise.name}`}
              disabled={deletingId !== null}
              onPress={onEdit}
            />
            <Button
              testID={`catalog-delete-${exercise.id}`}
              variant="ghost"
              size="sm"
              label="Delete"
              accessibilityLabel={`Delete ${exercise.name}`}
              loading={deletingId === exercise.id}
              disabled={exercise.is_in_use || (deletingId !== null && deletingId !== exercise.id)}
              onPress={onDelete}
            />
          </View>
        </>
      ) : null}
    </View>
  );
}

export default function ExerciseCatalogScreen() {
  const router = useRouter();
  const { palette } = useTheme().firstLight;

  const [exercises, setExercises] = useState<ExerciseResponse[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  // The sheet keeps its last exercise while it closes: only `visible` changes then.
  const [form, setForm] = useState<{ visible: boolean; exercise: ExerciseResponse | null }>({
    visible: false,
    exercise: null,
  });
  const [deleteTarget, setDeleteTarget] = useState<ExerciseResponse | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<{ id: string; message: string } | null>(null);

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
    const fail = (error: unknown) =>
      setDeleteError({
        id: target.id,
        message: `"${target.name}": ${parseApiError(error, DELETE_ERROR).message}`,
      });

    try {
      const result = await deleteExercise({
        client: apiClient,
        path: { exercise_id: target.id },
      });
      if (result.response?.status === 401) {
        return;
      }
      // Also after a failure: a 409 means `is_in_use` here is out of date. The error shows
      // only after the reload, so a retry never acts on the stale list.
      await loadExercises();
      if (result.error) {
        fail(result.error);
      }
    } catch (err) {
      fail(err);
    } finally {
      deleteLockRef.current = false;
      setDeletingId(null);
    }
  };

  // Deleting loses data, so a retry asks again. An exercise now locked or gone is only cleared.
  const retryDelete = () => {
    const latest = exercises?.find((item) => item.id === deleteError?.id);
    setDeleteError(null);
    if (latest && !latest.is_in_use) {
      setDeleteTarget(latest);
    }
  };

  const query = search.trim().toLowerCase();
  const matches = (exercises ?? []).filter(
    (item) =>
      !query ||
      [item.name, item.muscle_group, item.equipment].some((field) =>
        field.toLowerCase().includes(query),
      ),
  );
  const sections = [
    { key: 'custom', title: 'Custom', data: matches.filter((item) => item.is_custom) },
    ...MUSCLE_GROUP_OPTIONS.map(({ value, label }) => ({
      key: value as string,
      title: label,
      data: matches.filter((item) => !item.is_custom && item.muscle_group === value),
    })),
  ].filter((section) => section.data.length > 0);

  const goBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(app)/workouts' as Href);
    }
  };

  return (
    <Screen testID="exercise-catalog-screen">
      <View style={styles.header}>
        <IconButton
          testID="catalog-back-button"
          icon="back"
          label="Back to workouts"
          onPress={goBack}
        />
        <Text
          accessibilityRole="header"
          style={[TYPE_ROLES.heading, styles.title, { color: palette.ink }]}
        >
          Exercises
        </Text>
        <Button
          testID="catalog-add-button"
          size="sm"
          label="New exercise"
          onPress={() => setForm({ visible: true, exercise: null })}
        />
      </View>

      <TextField
        testID="catalog-search"
        label="Search exercises"
        placeholder="Name, muscle group, or equipment"
        value={search}
        onChangeText={setSearch}
        clearable
      />

      <LoadError testID="catalog-load-error" message={loadError} onRetry={retry} />
      <LoadError
        testID="catalog-delete-error"
        message={deleteError?.message ?? null}
        onRetry={retryDelete}
      />

      {exercises === null ? (
        loadError ? null : (
          <SkeletonGroup testID="catalog-loading" label="Loading exercises" style={styles.skeleton}>
            {SKELETON_ROWS.map((row) => (
              <Skeleton key={row} height={MIN_TOUCH_TARGET} />
            ))}
          </SkeletonGroup>
        )
      ) : sections.length === 0 ? (
        <EmptyState
          testID="catalog-empty"
          title="No matching exercises"
          description="Try another search term or create a custom exercise."
        />
      ) : (
        sections.map((section) => (
          <View key={section.key} testID={`catalog-section-${section.key}`}>
            <Text
              accessibilityRole="header"
              style={[TYPE_ROLES.label, styles.sectionTitle, { color: palette.inkSecondary }]}
            >
              {`${section.title} · ${section.data.length}`}
            </Text>
            {section.data.map((item) => (
              <ExerciseRow
                key={item.id}
                exercise={item}
                deletingId={deletingId}
                onOpen={() => router.push(`/(app)/workouts/insights/${item.id}` as Href)}
                onEdit={() => setForm({ visible: true, exercise: item })}
                onDelete={() => setDeleteTarget(item)}
              />
            ))}
          </View>
        ))
      )}

      <CustomExerciseSheet
        visible={form.visible}
        exercise={
          form.exercise &&
          (exercises?.find((item) => item.id === form.exercise?.id) ?? form.exercise)
        }
        onConflict={loadExercises}
        onClose={() => setForm((current) => ({ ...current, visible: false }))}
        onSaved={() => {
          setForm((current) => ({ ...current, visible: false }));
          void loadExercises();
        }}
      />

      <Dialog
        testID="exercise-delete"
        visible={deleteTarget !== null}
        title="Delete custom exercise?"
        message={`${deleteTarget?.name ?? 'This exercise'} will be removed from your catalog.`}
        cancelLabel="Cancel"
        confirmLabel="Delete"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void confirmDelete()}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: SPACING.md,
  },
  title: {
    flexGrow: 1,
    flexShrink: 1,
  },
  skeleton: {
    gap: SPACING.sm,
  },
  sectionTitle: {
    paddingBottom: SPACING.sm,
  },
  item: {
    gap: SPACING.xs,
    paddingVertical: SPACING.sm,
    borderTopWidth: LINE_WIDTH,
  },
  link: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    minHeight: MIN_TOUCH_TARGET,
    ...NO_OUTLINE,
  },
  text: {
    flex: 1,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
});
