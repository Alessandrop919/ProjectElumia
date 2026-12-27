// First Light exercise insights: US-0033 AC-9, AC-11, AC-12.
import type { ExerciseInsightsResponse, ExerciseRecordEvent } from '@elumia/api-client';
import { getExerciseInsights } from '@elumia/api-client';
import { type Href, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/features/auth/AuthProvider';
import { useTheme } from '@/features/theme/ThemeProvider';
import { ExerciseArtwork } from '@/features/workouts/ExerciseArtwork';
import {
  EMPTY_METRIC,
  ExerciseHistorySection,
  formatSetValue,
  formatShortDate,
} from '@/features/workouts/ExerciseHistorySection';
import { ExerciseTrendSection } from '@/features/workouts/ExerciseTrendSection';
import { formatEquipmentLabel, formatMuscleGroupLabel } from '@/features/workouts/exercise-options';
import {
  formatDistance,
  formatDuration,
  formatPace,
  formatWeight,
} from '@/features/workouts/units';
import { apiClient } from '@/lib/api';
import { parseApiError } from '@/lib/api-error';
import { EmptyState } from '@/ui/primitives/EmptyState';
import { IconButton } from '@/ui/primitives/IconButton';
import { LoadError } from '@/ui/primitives/LoadError';
import { Skeleton, SkeletonGroup } from '@/ui/primitives/Skeleton';
import { focusRing, NO_OUTLINE, useFocusVisible } from '@/ui/primitives/states';
import { Screen } from '@/ui/shell/Screen';
import { LINE_WIDTH, MIN_TOUCH_TARGET, RADIUS, SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

const LOAD_ERROR = 'Unable to load exercise insights. Check your connection and try again.';

function SummaryTile({ label, value, testID }: { label: string; value: string; testID: string }) {
  const { palette } = useTheme().firstLight;
  return (
    <View style={styles.tile}>
      <Text style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}>{label}</Text>
      <Text testID={testID} style={[TYPE_ROLES.value, { color: palette.ink }]}>
        {value}
      </Text>
    </View>
  );
}

interface RecordRowProps {
  event: ExerciseRecordEvent;
  index: number;
  valueLabel: string;
  onPress: () => void;
}

function RecordRow({ event, index, valueLabel, onPress }: RecordRowProps) {
  const { palette, derived } = useTheme().firstLight;
  const { focusVisible, focusProps } = useFocusVisible();
  const dateLabel = formatShortDate(event.performed_at);

  return (
    <Pressable
      testID={`insights-record-${index}`}
      accessibilityRole="button"
      accessibilityLabel={`Open ${event.session_title}, ${dateLabel}, ${valueLabel}, personal record`}
      onPress={onPress}
      {...focusProps}
      style={({ pressed }) => [
        styles.recordRow,
        index > 0 && { borderTopWidth: LINE_WIDTH, borderTopColor: derived.line },
        pressed && { backgroundColor: derived.pressed },
        focusVisible && focusRing(palette.ink),
      ]}
    >
      <Text
        testID={`insights-record-date-${index}`}
        style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}
      >
        {dateLabel}
      </Text>
      <View style={styles.recordRight}>
        <Text
          testID={`insights-record-value-${index}`}
          style={[TYPE_ROLES.body, { color: palette.ink }]}
        >
          {valueLabel}
        </Text>
        <Text
          testID={`insights-record-star-${index}`}
          style={[TYPE_ROLES.body, { color: palette.ink }]}
        >
          ★
        </Text>
      </View>
    </Pressable>
  );
}

export interface ExerciseInsightsViewProps {
  exerciseId: string;
}

export function ExerciseInsightsView({ exerciseId }: ExerciseInsightsViewProps) {
  const router = useRouter();
  const { me } = useAuth();
  const { palette, derived } = useTheme().firstLight;
  const unitSystem = me?.profile?.unit_system ?? 'metric';

  const [insights, setInsights] = useState<ExerciseInsightsResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [historyRefreshToken, setHistoryRefreshToken] = useState(0);

  // Only the newest insights request may write state (refocus, retry).
  const requestRef = useRef(0);

  const load = useCallback(async () => {
    const request = ++requestRef.current;
    if (!exerciseId) {
      setInsights(null);
      setLoadError(null);
      setNotFound(true);
      return;
    }

    try {
      const result = await getExerciseInsights({
        client: apiClient,
        path: { exercise_id: exerciseId },
      });
      if (request !== requestRef.current || result.response?.status === 401) {
        return;
      }
      if (result.data) {
        setInsights(result.data);
        setLoadError(null);
        setNotFound(false);
        return;
      }
      if (result.response?.status === 404) {
        setInsights(null);
        setLoadError(null);
        setNotFound(true);
        return;
      }
      setNotFound(false);
      setLoadError(parseApiError(result.error, LOAD_ERROR).message);
    } catch (err) {
      if (request === requestRef.current) {
        setNotFound(false);
        setLoadError(parseApiError(err, LOAD_ERROR).message);
      }
    }
  }, [exerciseId]);

  const refreshAll = useCallback(() => {
    setHistoryRefreshToken((token) => token + 1);
    return load();
  }, [load]);

  useFocusEffect(
    useCallback(() => {
      void Promise.resolve().then(refreshAll);
    }, [refreshAll]),
  );

  const retry = () => {
    setLoadError(null);
    void refreshAll();
  };

  const goBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(app)/workouts' as Href);
    }
  };

  const exercise = insights?.exercise ?? null;
  const strength = insights?.strength ?? null;
  const cardio = insights?.cardio ?? null;
  const card = [styles.card, { backgroundColor: derived.glass, borderColor: derived.lineStrong }];
  const heading = [TYPE_ROLES.heading, { color: palette.ink }];

  return (
    <Screen testID="exercise-insights-screen">
      <View style={styles.header}>
        <IconButton
          testID="insights-back-button"
          icon="back"
          label="Back to workouts"
          onPress={goBack}
        />
        <Text accessibilityRole="header" style={[heading, styles.fill]}>
          Exercise insights
        </Text>
      </View>

      <LoadError testID="insights-load-error" message={loadError} onRetry={retry} />

      {notFound ? (
        <EmptyState
          testID="insights-not-found"
          title="This exercise is no longer available"
          description="Choose another exercise from the catalog."
        />
      ) : insights === null ? (
        loadError ? null : (
          <SkeletonGroup
            testID="insights-loading"
            label="Loading exercise insights"
            style={styles.section}
          >
            <Skeleton height={MIN_TOUCH_TARGET} />
            <Skeleton height={120} />
            <Skeleton height={120} />
          </SkeletonGroup>
        )
      ) : exercise ? (
        <>
          <View style={styles.exercise} testID="insights-header">
            <ExerciseArtwork
              testID="insights-exercise-thumb"
              slug={exercise.slug}
              muscleGroup={exercise.muscle_group}
              equipment={exercise.equipment}
              size={MIN_TOUCH_TARGET}
            />
            <View style={styles.fill}>
              <Text accessibilityRole="header" testID="insights-exercise-name" style={heading}>
                {exercise.name}
              </Text>
              <Text
                testID="insights-exercise-meta"
                style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}
              >
                {`${formatMuscleGroupLabel(exercise.muscle_group)} · ${formatEquipmentLabel(exercise.equipment)}`}
              </Text>
            </View>
          </View>

          {insights.session_count === 0 ? (
            <EmptyState
              testID="insights-empty"
              title="No sessions with this exercise yet"
              description="Log a workout with this exercise to see it here."
            />
          ) : (
            <>
              <View testID="insights-summary-card" style={styles.section}>
                <Text accessibilityRole="header" style={heading}>
                  Summary
                </Text>
                <View style={card}>
                  <View style={styles.tiles}>
                    <SummaryTile
                      label="Sessions"
                      value={String(insights.session_count)}
                      testID="insights-summary-sessions"
                    />
                    <SummaryTile
                      label="First"
                      value={formatShortDate(insights.first_performed_at)}
                      testID="insights-summary-first"
                    />
                    <SummaryTile
                      label="Last"
                      value={formatShortDate(insights.last_performed_at)}
                      testID="insights-summary-last"
                    />
                  </View>

                  {exercise.modality === 'strength' && strength ? (
                    <View style={styles.tiles}>
                      <SummaryTile
                        label="Heaviest"
                        value={
                          strength.heaviest_weight_kg != null
                            ? formatWeight(strength.heaviest_weight_kg, unitSystem)
                            : EMPTY_METRIC
                        }
                        testID="insights-summary-heaviest"
                      />
                      <SummaryTile
                        label="Most reps"
                        value={strength.max_reps != null ? String(strength.max_reps) : EMPTY_METRIC}
                        testID="insights-summary-most-reps"
                      />
                      {strength.best_e1rm_kg != null ? (
                        <SummaryTile
                          label="Est. 1RM"
                          value={formatWeight(strength.best_e1rm_kg, unitSystem)}
                          testID="insights-summary-e1rm"
                        />
                      ) : null}
                    </View>
                  ) : null}

                  {exercise.modality === 'cardio' && cardio ? (
                    <View style={styles.tiles}>
                      <SummaryTile
                        label="Longest distance"
                        value={
                          cardio.longest_distance_km != null
                            ? formatDistance(cardio.longest_distance_km, unitSystem)
                            : EMPTY_METRIC
                        }
                        testID="insights-summary-longest-distance"
                      />
                      <SummaryTile
                        label="Longest duration"
                        value={
                          cardio.longest_duration_seconds != null
                            ? formatDuration(cardio.longest_duration_seconds)
                            : EMPTY_METRIC
                        }
                        testID="insights-summary-longest-duration"
                      />
                      <SummaryTile
                        label="Best pace"
                        value={
                          cardio.best_pace_seconds_per_km != null
                            ? formatPace(cardio.best_pace_seconds_per_km, unitSystem)
                            : EMPTY_METRIC
                        }
                        testID="insights-summary-best-pace"
                      />
                    </View>
                  ) : null}
                </View>
              </View>

              <ExerciseTrendSection
                key={exerciseId}
                exerciseId={exerciseId}
                name={exercise.name}
                modality={exercise.modality}
                unitSystem={unitSystem}
                heading="Trend"
                testID="insights-trend"
              />

              {insights.record_events.length > 0 ? (
                <View testID="insights-records-card" style={styles.section}>
                  <View style={styles.sectionHeader}>
                    <Text accessibilityRole="header" style={heading}>
                      Personal records
                    </Text>
                    <Text style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}>
                      {`${insights.record_events.length} ${insights.record_events.length === 1 ? 'record' : 'records'}`}
                    </Text>
                  </View>
                  <View style={card}>
                    {insights.record_events.map((event, index) => (
                      <RecordRow
                        key={`${event.session_id}-${event.record_set.set_id}`}
                        event={event}
                        index={index}
                        valueLabel={formatSetValue(event.record_set, exercise.modality, unitSystem)}
                        onPress={() => router.push(`/(app)/workouts/${event.session_id}` as Href)}
                      />
                    ))}
                  </View>
                </View>
              ) : null}

              <ExerciseHistorySection
                exerciseId={exerciseId}
                modality={exercise.modality}
                unitSystem={unitSystem}
                refreshToken={historyRefreshToken}
              />
            </>
          )}
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  fill: {
    flex: 1,
  },
  exercise: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  section: {
    gap: SPACING.md,
  },
  // Wraps at large text sizes instead of clipping.
  sectionHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  card: {
    padding: SPACING.lg,
    gap: SPACING.lg,
    borderRadius: RADIUS.card,
    borderWidth: LINE_WIDTH,
  },
  tiles: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.md,
  },
  tile: {
    flexGrow: 1,
    // Wide enough for a `YYYY-MM-DD` date on one line: two tiles per row on a phone.
    flexBasis: 128,
    gap: SPACING.xs,
  },
  recordRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
    minHeight: MIN_TOUCH_TARGET,
    ...NO_OUTLINE,
  },
  recordRight: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: SPACING.sm,
  },
});
