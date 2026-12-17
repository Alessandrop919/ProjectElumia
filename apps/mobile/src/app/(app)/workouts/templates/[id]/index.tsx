import type {
  WorkoutTemplateDetailResponse,
  WorkoutTemplateSetResponse,
} from '@elumia/api-client';
import { deleteWorkoutTemplate, getWorkoutTemplate } from '@elumia/api-client';
import { type Href, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/Button';
import { ErrorBanner, parseApiError } from '@/components/ErrorBanner';
import { ObservatoryCard } from '@/components/ObservatoryCard';
import { useAuth } from '@/features/auth/AuthProvider';
import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES, TABULAR_NUMS } from '@/features/theme/tokens';
import { ConfirmModal } from '@/features/workouts/ConfirmModal';
import {
  ExerciseArtworkThumbnail,
  getSeriesColor,
} from '@/features/workouts/exercise-artwork';
import { formatDistance, formatDuration, type UnitSystem } from '@/features/workouts/units';
import { apiClient } from '@/lib/api';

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

export default function TemplateDetailScreen() {
  const router = useRouter();
  const { me } = useAuth();
  const { colors } = useTheme();
  const unitSystem = me?.profile?.unit_system ?? 'metric';
  const params = useLocalSearchParams<{ id: string }>();
  const templateId = (Array.isArray(params.id) ? params.id[0] : params.id) ?? '';

  const [template, setTemplate] = useState<WorkoutTemplateDetailResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [confirmVisible, setConfirmVisible] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const inFlightRef = useRef(false);

  const fetchTemplate = useCallback(
    async (isCancelled: () => boolean = () => false) => {
      try {
        const result = await getWorkoutTemplate({
          client: apiClient,
          path: { template_id: templateId },
        });
        if (isCancelled() || result.response?.status === 401) {
          return;
        }
        if (result.data) {
          setTemplate(result.data);
          setLoadError(null);
          return;
        }
        setLoadError(parseApiError(result.error, LOAD_ERROR).message);
      } catch (err) {
        if (!isCancelled()) {
          setLoadError(parseApiError(err, LOAD_ERROR).message);
        }
      }
    },
    [templateId],
  );

  // Reload on focus: the editor returns here after saving.
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      void Promise.resolve().then(() => fetchTemplate(() => cancelled));
      return () => {
        cancelled = true;
      };
    }, [fetchTemplate]),
  );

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

  return (
    <SafeAreaView
      testID="template-detail-screen"
      style={[styles.safeArea, { backgroundColor: colors.void }]}
    >
      <View style={[styles.topBar, { borderBottomColor: colors.hairline }]}>
        <View style={styles.topBarInner}>
          <Button
            label="← Templates"
            variant="ghost"
            size="sm"
            disabled={deleting}
            testID="template-detail-back-button"
            onPress={() => router.dismissTo(TEMPLATES_HREF)}
          />
          {template ? (
            <Button
              label="Delete"
              variant="danger"
              size="sm"
              loading={deleting}
              disabled={deleting}
              testID="template-detail-delete-button"
              onPress={() => setConfirmVisible(true)}
            />
          ) : null}
        </View>
      </View>

      {template ? (
        <>
          <ScrollView contentContainerStyle={styles.scrollContent}>
            <View style={styles.contentColumn}>
              <ErrorBanner
                message={deleteError}
                onDismiss={() => setDeleteError(null)}
                testID="template-detail-delete-error"
              />
              <ErrorBanner
                message={loadError}
                onRetry={() => void fetchTemplate()}
                testID="template-detail-load-error"
              />

              <ObservatoryCard
                code="SEC.01 // TEMPLATE"
                telemetry={`${setCount} ${setCount === 1 ? 'SET' : 'SETS'}`}
              >
                <Text
                  accessibilityRole="header"
                  testID="template-detail-name"
                  style={[styles.name, { color: colors.inkPrimary }]}
                >
                  {template.name}
                </Text>
              </ObservatoryCard>

              {template.exercises.map((exercise, index) => (
                <ObservatoryCard
                  // The same exercise can appear in two blocks.
                  key={`${index}-${exercise.exercise_id}`}
                  code={`BLK.${String(index + 1).padStart(2, '0')} // ${exercise.exercise_name}`}
                  testID={`template-detail-block-${index}`}
                >
                  <View style={styles.blockMetaRow}>
                    <ExerciseArtworkThumbnail
                      slug={exercise.exercise_slug}
                      muscleGroup={exercise.muscle_group}
                      equipment={exercise.equipment}
                      accentColor={getSeriesColor(colors, index)}
                      size={36}
                      testID={`template-detail-thumb-${index}`}
                    />
                    <Text style={[styles.exerciseName, { color: colors.inkPrimary }]}>
                      {exercise.exercise_name}
                    </Text>
                  </View>

                  {exercise.sets.map((target, setIndex) => (
                    <View
                      key={setIndex}
                      testID={`template-detail-set-${index}-${setIndex}`}
                      style={[styles.setRow, { borderTopColor: colors.hairline }]}
                    >
                      <Text style={[styles.setNumber, { color: colors.inkMuted }]}>
                        {`S${setIndex + 1}`}
                      </Text>
                      <Text style={[styles.setTarget, { color: colors.inkPrimary }]}>
                        {formatTarget(target, unitSystem)}
                      </Text>
                    </View>
                  ))}
                </ObservatoryCard>
              ))}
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
                label="Start"
                variant="primary"
                disabled={deleting}
                testID="template-detail-start-button"
                onPress={() =>
                  router.push(`/(app)/workouts/templates/${templateId}/start` as Href)
                }
                style={styles.footerButton}
              />
              <Button
                label="Edit"
                variant="secondary"
                disabled={deleting}
                testID="template-detail-edit-button"
                onPress={() =>
                  router.push(`/(app)/workouts/templates/${templateId}/edit` as Href)
                }
                style={styles.footerButton}
              />
              <Button
                label="Duplicate"
                variant="secondary"
                disabled={deleting}
                testID="template-detail-duplicate-button"
                onPress={() =>
                  router.push(
                    `/(app)/workouts/templates/new?from_template=${templateId}` as Href,
                  )
                }
                style={styles.footerButton}
              />
            </View>
          </View>
        </>
      ) : loadError ? (
        <View style={styles.errorState}>
          <ErrorBanner
            message={loadError}
            onRetry={() => {
              setLoadError(null);
              void fetchTemplate();
            }}
            testID="template-detail-load-error"
          />
        </View>
      ) : (
        <View style={styles.centerState} testID="template-detail-loading">
          <ActivityIndicator size="small" color={colors.brandAmber} />
        </View>
      )}

      <ConfirmModal
        visible={confirmVisible}
        code="CONFIRM // DELETE"
        title="Delete template?"
        body="This permanently removes the template. Sessions logged from it are kept."
        cancelLabel="Cancel"
        confirmLabel="Delete"
        testIDPrefix="template-delete"
        onCancel={() => setConfirmVisible(false)}
        onConfirm={() => void handleDelete()}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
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
    justifyContent: 'space-between',
    gap: 12,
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
  name: {
    fontFamily: FONT_FAMILIES.sansSemiBold,
    fontSize: 20,
    lineHeight: 26,
  },
  blockMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  exerciseName: {
    flex: 1,
    fontFamily: FONT_FAMILIES.sansSemiBold,
    fontSize: 15,
    lineHeight: 20,
  },
  setRow: {
    flexDirection: 'row',
    gap: 12,
    borderTopWidth: 1,
    paddingTop: 8,
  },
  setNumber: {
    fontFamily: FONT_FAMILIES.monoMedium,
    fontSize: 12,
    lineHeight: 18,
    ...TABULAR_NUMS,
  },
  setTarget: {
    flex: 1,
    fontFamily: FONT_FAMILIES.monoRegular,
    fontSize: 13,
    lineHeight: 18,
    ...TABULAR_NUMS,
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
