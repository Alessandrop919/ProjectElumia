// Template detail: US-0033 AC-3, AC-11, AC-12; actions as in US-0005 AC-9.
import type { WorkoutTemplateSetResponse } from '@elumia/api-client';
import { deleteWorkoutTemplate, getWorkoutTemplate } from '@elumia/api-client';
import { type Href, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/features/auth/AuthProvider';
import { useTheme } from '@/features/theme/ThemeProvider';
import { ExerciseArtwork } from '@/features/workouts/ExerciseArtwork';
import { formatDistance, formatDuration, type UnitSystem } from '@/features/workouts/units';
import { apiClient } from '@/lib/api';
import { parseApiError } from '@/lib/api-error';
import { useFocusLoad } from '@/lib/useFocusLoad';
import { Button } from '@/ui/primitives/Button';
import { Dialog } from '@/ui/primitives/Dialog';
import { EmptyState } from '@/ui/primitives/EmptyState';
import { IconButton } from '@/ui/primitives/IconButton';
import { LoadError } from '@/ui/primitives/LoadError';
import { Skeleton, SkeletonGroup } from '@/ui/primitives/Skeleton';
import { Screen } from '@/ui/shell/Screen';
import { LINE_WIDTH, SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

const TEMPLATES_HREF = '/(app)/workouts?view=templates' as Href;
const LOAD_ERROR = 'Unable to load template. Check your connection and try again.';
const DELETE_ERROR = 'Unable to delete template. Check your connection and try again.';

function formatTarget(target: WorkoutTemplateSetResponse, unitSystem: UnitSystem): string {
  const { target_reps_min: min, target_reps_max: max } = target;
  if (min != null) {
    return max != null && max !== min ? `${min}-${max} reps` : `${min} reps`;
  }
  return [
    target.target_duration_seconds != null
      ? formatDuration(target.target_duration_seconds)
      : null,
    target.target_distance_km != null
      ? formatDistance(target.target_distance_km, unitSystem)
      : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

const countLabel = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`;

export default function TemplateDetailScreen() {
  const router = useRouter();
  const { me } = useAuth();
  const { palette, derived, spectrum } = useTheme().firstLight;
  const unitSystem = me?.profile?.unit_system ?? 'metric';
  const params = useLocalSearchParams<{ id: string }>();
  const templateId = (Array.isArray(params.id) ? params.id[0] : params.id) ?? '';

  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [confirmVisible, setConfirmVisible] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const inFlightRef = useRef(false);

  const request = useCallback(
    () => getWorkoutTemplate({ client: apiClient, path: { template_id: templateId } }),
    [templateId],
  );
  // Loads again on focus: the editor returns here after saving.
  const { data: template, error: loadError, retry, reload } = useFocusLoad(request, LOAD_ERROR);

  // iOS has no live regions, as in `LoadError`.
  useEffect(() => {
    if (deleteError && Platform.OS === 'ios') {
      AccessibilityInfo.announceForAccessibilityWithOptions(deleteError, { queue: true });
    }
  }, [deleteError]);

  const handleDelete = async () => {
    setConfirmVisible(false);
    if (inFlightRef.current) {
      return;
    }
    inFlightRef.current = true;
    setDeleting(true);
    setDeleteError(null);

    try {
      const result = await deleteWorkoutTemplate({
        client: apiClient,
        path: { template_id: templateId },
      });
      if (result.response?.ok) {
        router.dismissTo(TEMPLATES_HREF);
        // Stays locked: this screen is leaving.
        return;
      }
      if (result.response?.status !== 401) {
        setDeleteError(parseApiError(result.error, DELETE_ERROR).message);
      }
    } catch (err) {
      setDeleteError(parseApiError(err, DELETE_ERROR).message);
    }
    inFlightRef.current = false;
    setDeleting(false);
  };

  const setCount = template?.exercises.reduce((total, ex) => total + ex.sets.length, 0) ?? 0;
  const secondaryText = [TYPE_ROLES.caption, { color: palette.inkSecondary }];

  return (
    <Screen
      testID="template-detail-screen"
      side={
        template ? (
          <>
            <Text style={[TYPE_ROLES.body, { color: palette.inkSecondary }]}>
              {`${countLabel(template.exercises.length, 'exercise')} · ${countLabel(setCount, 'set')}`}
            </Text>

            {deleteError ? (
              <View testID="template-detail-delete-error" style={styles.banner}>
                <Text
                  accessibilityRole="alert"
                  testID="template-detail-delete-error-message"
                  style={[TYPE_ROLES.body, styles.fill, { color: spectrum.dangerText }]}
                >
                  {deleteError}
                </Text>
                <IconButton
                  testID="template-detail-delete-error-dismiss"
                  icon="close"
                  label="Dismiss error"
                  onPress={() => setDeleteError(null)}
                />
              </View>
            ) : null}

            <Button
              testID="template-detail-start-button"
              label="Start"
              size="lg"
              disabled={deleting}
              onPress={() => router.push(`/(app)/workouts/templates/${templateId}/start` as Href)}
            />
            <View style={styles.actions}>
              <Button
                testID="template-detail-edit-button"
                label="Edit"
                variant="secondary"
                disabled={deleting}
                onPress={() => router.push(`/(app)/workouts/templates/${templateId}/edit` as Href)}
                style={styles.action}
              />
              <Button
                testID="template-detail-duplicate-button"
                label="Duplicate"
                variant="secondary"
                disabled={deleting}
                onPress={() =>
                  router.push(`/(app)/workouts/templates/new?from_template=${templateId}` as Href)
                }
                style={styles.action}
              />
            </View>
            <Button
              testID="template-detail-delete-button"
              label="Delete"
              variant="danger"
              loading={deleting}
              disabled={deleting}
              onPress={() => setConfirmVisible(true)}
            />
          </>
        ) : null
      }
    >
      <View style={styles.header}>
        <IconButton
          testID="template-detail-back-button"
          icon="back"
          label="Back to templates"
          disabled={deleting}
          onPress={() => router.dismissTo(TEMPLATES_HREF)}
        />
        <Text
          accessibilityRole="header"
          testID={template ? 'template-detail-name' : undefined}
          style={[TYPE_ROLES.heading, styles.fill, { color: palette.ink }]}
        >
          {template?.name ?? 'Template'}
        </Text>
      </View>

      <LoadError
        testID="template-detail-load-error"
        message={loadError}
        // With nothing to show, the skeleton comes back while it retries.
        onRetry={template ? () => void reload() : retry}
      />

      {template ? (
        template.exercises.length === 0 ? (
          <EmptyState
            testID="template-detail-empty"
            title="No exercises yet"
            description="Edit this template to add exercises."
          />
        ) : (
          <View>
            {template.exercises.map((exercise, index) => (
              <View
                // The same exercise can appear in two blocks.
                key={`${index}-${exercise.exercise_id}`}
                testID={`template-detail-block-${index}`}
                style={[styles.block, { borderColor: derived.line }]}
              >
                <View style={styles.identity}>
                  <ExerciseArtwork
                    testID={`template-detail-thumb-${index}`}
                    slug={exercise.exercise_slug}
                    muscleGroup={exercise.muscle_group}
                    equipment={exercise.equipment}
                  />
                  <View style={styles.fill}>
                    <Text
                      accessibilityRole="header"
                      style={[TYPE_ROLES.heading, { color: palette.ink }]}
                    >
                      {exercise.exercise_name}
                    </Text>
                    <Text style={secondaryText}>
                      {`${exercise.modality === 'strength' ? 'Strength' : 'Cardio'} · ${countLabel(
                        exercise.sets.length,
                        'set',
                      )}`}
                    </Text>
                  </View>
                </View>

                {exercise.sets.map((target, setIndex) => (
                  <View
                    key={setIndex}
                    testID={`template-detail-set-${index}-${setIndex}`}
                    style={styles.setRow}
                  >
                    <Text style={secondaryText}>{`Set ${setIndex + 1}`}</Text>
                    <Text style={[TYPE_ROLES.value, styles.target, { color: palette.ink }]}>
                      {formatTarget(target, unitSystem)}
                    </Text>
                  </View>
                ))}
              </View>
            ))}
          </View>
        )
      ) : loadError ? null : (
        <SkeletonGroup
          testID="template-detail-loading"
          label="Loading template"
          style={styles.skeleton}
        >
          <Skeleton height={120} />
          <Skeleton height={120} />
        </SkeletonGroup>
      )}

      <Dialog
        testID="template-delete"
        visible={confirmVisible}
        title="Delete template?"
        message="This permanently removes the template. Sessions logged from it are kept."
        cancelLabel="Cancel"
        confirmLabel="Delete"
        onCancel={() => setConfirmVisible(false)}
        onConfirm={() => void handleDelete()}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  block: {
    gap: SPACING.sm,
    paddingVertical: SPACING.lg,
    borderTopWidth: LINE_WIDTH,
  },
  identity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  // The target goes under the set number when large text leaves no room beside it.
  setRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    columnGap: SPACING.md,
  },
  target: {
    flexShrink: 1,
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
  skeleton: {
    gap: SPACING.lg,
  },
});
