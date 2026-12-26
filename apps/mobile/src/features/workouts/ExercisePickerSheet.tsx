// First Light sheet to search the exercise catalog and pick or create one: US-0033 AC-8, AC-11.
import type { ExerciseResponse } from '@elumia/api-client';
import { listExercises } from '@elumia/api-client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/features/theme/ThemeProvider';
import {
  CustomExerciseSheet,
  type CustomExerciseSheetProps,
} from '@/features/workouts/CustomExerciseSheet';
import { ExerciseArtwork } from '@/features/workouts/ExerciseArtwork';
import {
  formatEquipmentLabel,
  formatMuscleGroupLabel,
  MUSCLE_GROUP_OPTIONS,
} from '@/features/workouts/exercise-options';
import { apiClient } from '@/lib/api';
import { parseApiError } from '@/lib/api-error';
import { BottomSheet } from '@/ui/primitives/BottomSheet';
import { Button } from '@/ui/primitives/Button';
import { EmptyState } from '@/ui/primitives/EmptyState';
import { IconButton } from '@/ui/primitives/IconButton';
import { LoadError } from '@/ui/primitives/LoadError';
import { Skeleton, SkeletonGroup } from '@/ui/primitives/Skeleton';
import { focusRing, NO_OUTLINE, useFocusVisible } from '@/ui/primitives/states';
import { TextField } from '@/ui/primitives/TextField';
import { LINE_WIDTH, MIN_TOUCH_TARGET, SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

const LOAD_ERROR = 'Unable to load exercises. Check your connection and try again.';
const SKELETON_ROWS = [0, 1, 2, 3];

interface LoadExercisesResult {
  data?: ExerciseResponse[];
  error?: unknown;
  response?: { status?: number };
}

export interface ExercisePickerSheetProps {
  visible: boolean;
  onClose: () => void;
  onSelectExercise: (exercise: ExerciseResponse) => void;
  testID?: string;
  /** Optional loader override so KitScreen can preview without network calls. Keep it stable. */
  loadExercises?: () => Promise<LoadExercisesResult>;
  /** Optional create override so KitScreen can preview without network calls. */
  createExercise?: CustomExerciseSheetProps['onSubmit'];
}

const defaultLoadExercises = (): Promise<LoadExercisesResult> =>
  listExercises({ client: apiClient });

/** Standard exercises by muscle group, in display order, then the custom ones. */
function toSections(exercises: ExerciseResponse[], search: string) {
  const query = search.trim().toLowerCase();
  const matches = query
    ? exercises.filter((item) =>
        [item.name, item.muscle_group, item.equipment].some((field) =>
          field.toLowerCase().includes(query),
        ),
      )
    : exercises;

  return [
    ...MUSCLE_GROUP_OPTIONS.map(({ value, label }) => ({
      key: value as string,
      title: label,
      data: matches.filter((item) => !item.is_custom && item.muscle_group === value),
    })),
    { key: 'custom', title: 'Custom', data: matches.filter((item) => item.is_custom) },
  ].filter((section) => section.data.length > 0);
}

export function ExercisePickerSheet({
  visible,
  onClose,
  onSelectExercise,
  testID = 'exercise-picker-modal',
  loadExercises = defaultLoadExercises,
  createExercise,
}: ExercisePickerSheetProps) {
  const { palette, derived } = useTheme().firstLight;

  const [exercises, setExercises] = useState<ExerciseResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  /** Name the create sheet starts with; `null` while it is closed. */
  const [newName, setNewName] = useState<string | null>(null);
  const requestRef = useRef(0);

  // Each opening starts with an empty search. The loaded list stays while it reloads.
  const [wasVisible, setWasVisible] = useState(false);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) {
      setSearch('');
      setNewName(null);
      setLoadError(null);
      setLoading(true);
    }
  }

  const load = useCallback(async () => {
    const request = ++requestRef.current;
    try {
      const result = await loadExercises();
      if (request !== requestRef.current || result.response?.status === 401) {
        return;
      }
      if (result.data) {
        setExercises(result.data);
      } else {
        setLoadError(parseApiError(result.error, LOAD_ERROR).message);
      }
    } catch (err) {
      if (request === requestRef.current) {
        setLoadError(parseApiError(err, LOAD_ERROR).message);
      }
    } finally {
      if (request === requestRef.current) {
        setLoading(false);
      }
    }
  }, [loadExercises]);

  useEffect(() => {
    if (!visible) {
      return;
    }
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) {
        void load();
      }
    });
    return () => {
      cancelled = true;
      // Drops the answer of a request still running.
      requestRef.current += 1;
    };
  }, [visible, load]);

  const retry = () => {
    setLoading(true);
    setLoadError(null);
    void load();
  };

  const select = (exercise: ExerciseResponse) => {
    onSelectExercise(exercise);
    onClose();
  };

  // shortcut: every row is rendered, as the sheet scrolls as one; virtualize if a large
  // catalog makes opening slow.
  const sections = toSections(exercises, search);

  return (
    <BottomSheet testID={testID} visible={visible} label="Add exercise" onClose={onClose}>
      <View style={styles.titleRow}>
        <Text
          accessibilityRole="header"
          style={[TYPE_ROLES.heading, styles.title, { color: palette.ink }]}
        >
          Add exercise
        </Text>
        <Button
          testID="exercise-picker-custom-toggle"
          variant="secondary"
          size="sm"
          label="New exercise"
          onPress={() => setNewName('')}
        />
        <IconButton
          testID="exercise-picker-close"
          icon="close"
          label="Close exercise picker"
          onPress={onClose}
        />
      </View>

      <TextField
        testID="exercise-picker-search"
        label="Search exercises"
        placeholder="Name, muscle group, or equipment"
        value={search}
        onChangeText={setSearch}
        clearable
      />

      <LoadError testID="exercise-picker-error" message={loadError} onRetry={retry} />

      {loading && exercises.length === 0 ? (
        <SkeletonGroup
          testID="exercise-picker-loading"
          label="Loading exercises"
          style={styles.skeleton}
        >
          {SKELETON_ROWS.map((row) => (
            <Skeleton key={row} height={MIN_TOUCH_TARGET} />
          ))}
        </SkeletonGroup>
      ) : sections.length > 0 ? (
        <View testID="exercise-picker-list" style={styles.list}>
          {sections.map((section) => (
            <View key={section.key}>
              <Text
                testID={`exercise-picker-section-${section.key}`}
                accessibilityRole="header"
                style={[TYPE_ROLES.label, styles.sectionTitle, { color: palette.inkSecondary }]}
              >
                {section.title}
              </Text>
              {section.data.map((item) => (
                <View key={item.id} style={[styles.rowLine, { borderTopColor: derived.line }]}>
                  <ExerciseRow exercise={item} onPress={() => select(item)} />
                </View>
              ))}
            </View>
          ))}
        </View>
      ) : exercises.length > 0 || !loadError ? (
        <EmptyState
          testID="exercise-picker-empty"
          title="No matching exercises"
          description="Try another search term or create a custom exercise."
          action={{ label: 'Create and add', onPress: () => setNewName(search.trim()) }}
        />
      ) : null}

      {/* Inside this sheet: iOS and web stack a nested modal, while iOS drops a sibling one. */}
      <CustomExerciseSheet
        visible={visible && newName !== null}
        exercise={null}
        origin="picker"
        initialName={newName ?? ''}
        onClose={() => setNewName(null)}
        onSaved={(created) => {
          setExercises((previous) => [created, ...previous]);
          setNewName(null);
          select(created);
        }}
        onSubmit={createExercise}
      />
    </BottomSheet>
  );
}

function ExerciseRow({ exercise, onPress }: { exercise: ExerciseResponse; onPress: () => void }) {
  const { palette, derived } = useTheme().firstLight;
  const { focusVisible, focusProps } = useFocusVisible();
  const key = exercise.slug ?? exercise.id;

  return (
    <Pressable
      testID={`exercise-picker-item-${key}`}
      accessibilityRole="button"
      accessibilityLabel={`Select ${exercise.name}`}
      onPress={onPress}
      {...focusProps}
      style={({ pressed }) => [
        styles.row,
        pressed && { backgroundColor: derived.pressed },
        focusVisible && focusRing(palette.ink),
      ]}
    >
      <ExerciseArtwork
        testID={`exercise-picker-thumb-${key}`}
        slug={exercise.slug}
        muscleGroup={exercise.muscle_group}
        equipment={exercise.equipment}
      />
      <View style={styles.rowText}>
        <Text style={[TYPE_ROLES.body, { color: palette.ink }]}>{exercise.name}</Text>
        <Text style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}>
          {`${formatMuscleGroupLabel(exercise.muscle_group)} · ${formatEquipmentLabel(exercise.equipment)}`}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  titleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  title: {
    flexGrow: 1,
  },
  skeleton: {
    gap: SPACING.sm,
  },
  list: {
    gap: SPACING.lg,
  },
  sectionTitle: {
    paddingBottom: SPACING.sm,
  },
  rowLine: {
    borderTopWidth: LINE_WIDTH,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    minHeight: MIN_TOUCH_TARGET,
    paddingVertical: SPACING.sm,
    ...NO_OUTLINE,
  },
  rowText: {
    flex: 1,
  },
});
