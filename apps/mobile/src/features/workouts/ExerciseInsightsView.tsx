import type { ExerciseHistorySet, ExerciseInsightsResponse } from '@elumia/api-client';
import { getExerciseInsights } from '@elumia/api-client';
import { type Href, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { ErrorBanner, parseApiError } from '@/components/ErrorBanner';
import { ObservatoryCard } from '@/components/ObservatoryCard';
import { ScreenContainer } from '@/components/ScreenContainer';
import { useAuth } from '@/features/auth/AuthProvider';
import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES, TABULAR_NUMS } from '@/features/theme/tokens';
import { ExerciseArtworkThumbnail } from '@/features/workouts/exercise-artwork';
import {
  formatEquipmentLabel,
  formatMuscleGroupLabel,
  getMuscleGroupColor,
} from '@/features/workouts/ExercisePickerModal';
import {
  formatDistance,
  formatDuration,
  formatPace,
  formatWeight,
  type UnitSystem,
} from '@/features/workouts/units';
import { apiClient } from '@/lib/api';

const LOAD_ERROR = 'Unable to load exercise insights. Check your connection and try again.';
const EMPTY_METRIC = '—';

function formatShortDate(isoString: string | null): string {
  if (!isoString) {
    return EMPTY_METRIC;
  }
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return isoString;
  }
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function formatRecordValue(
  recordSet: ExerciseHistorySet,
  modality: 'strength' | 'cardio',
  unitSystem: UnitSystem,
): string {
  if (modality === 'strength') {
    const hasWeight = recordSet.weight_kg != null && recordSet.weight_kg > 0;
    if (hasWeight && recordSet.reps != null) {
      return `${formatWeight(recordSet.weight_kg, unitSystem)} × ${recordSet.reps}`;
    }
    if (hasWeight) {
      return formatWeight(recordSet.weight_kg, unitSystem);
    }
    if (recordSet.reps != null) {
      return `${recordSet.reps} ${recordSet.reps === 1 ? 'rep' : 'reps'}`;
    }
    return EMPTY_METRIC;
  }

  const parts: string[] = [];
  if (recordSet.distance_km != null && recordSet.distance_km > 0) {
    parts.push(formatDistance(recordSet.distance_km, unitSystem));
  }
  if (recordSet.duration_seconds != null) {
    parts.push(formatDuration(recordSet.duration_seconds));
  }
  return parts.length > 0 ? parts.join(' · ') : EMPTY_METRIC;
}

interface SummaryTileProps {
  label: string;
  value: string;
  testID: string;
  bordered?: boolean;
}

function SummaryTile({ label, value, testID, bordered = false }: SummaryTileProps) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.kpiCell,
        bordered && styles.kpiCellBorder,
        {
          backgroundColor: colors.surface,
          borderLeftColor: bordered ? colors.hairline : undefined,
        },
      ]}
    >
      <Text style={[styles.kpiLabel, { color: colors.inkMuted }]}>{label}</Text>
      <Text testID={testID} style={[styles.kpiValue, { color: colors.inkPrimary }]}>
        {value}
      </Text>
    </View>
  );
}

export interface ExerciseInsightsViewProps {
  exerciseId: string;
}

export function ExerciseInsightsView({ exerciseId }: ExerciseInsightsViewProps) {
  const router = useRouter();
  const { me } = useAuth();
  const { colors } = useTheme();
  const unitSystem = me?.profile?.unit_system ?? 'metric';

  const [insights, setInsights] = useState<ExerciseInsightsResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);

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
      setLoadError(parseApiError(result.error, LOAD_ERROR).message);
    } catch (err) {
      if (request === requestRef.current) {
        setLoadError(parseApiError(err, LOAD_ERROR).message);
      }
    }
  }, [exerciseId]);

  useFocusEffect(
    useCallback(() => {
      void Promise.resolve().then(load);
    }, [load]),
  );

  const retry = () => {
    setLoadError(null);
    void load();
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

  return (
    <ScreenContainer centered={false} testID="exercise-insights-screen">
      <View style={styles.topRow}>
        <Button
          label="← Back"
          accessibilityLabel="Back"
          variant="ghost"
          size="sm"
          testID="insights-back-button"
          onPress={goBack}
        />
      </View>

      {loadError ? (
        <ErrorBanner message={loadError} onRetry={retry} testID="insights-load-error" />
      ) : null}

      {notFound ? (
        <ObservatoryCard code="INSIGHTS // UNAVAILABLE" testID="insights-not-found">
          <Text style={[styles.emptyTitle, { color: colors.inkPrimary }]}>
            This exercise is no longer available
          </Text>
        </ObservatoryCard>
      ) : insights === null ? (
        loadError ? null : (
          <View style={styles.loadingState} testID="insights-loading">
            <ActivityIndicator size="small" color={colors.brandAmber} />
            <Text style={[styles.meta, { color: colors.inkSecondary }]}>SYNCING INSIGHTS...</Text>
          </View>
        )
      ) : exercise ? (
        <>
          <View style={styles.exerciseHeader} testID="insights-header">
            <ExerciseArtworkThumbnail
              slug={exercise.slug}
              muscleGroup={exercise.muscle_group}
              equipment={exercise.equipment}
              accentColor={getMuscleGroupColor(exercise.muscle_group)}
              size={44}
              testID="insights-exercise-thumb"
            />
            <View style={styles.exerciseHeaderText}>
              <Text
                accessibilityRole="header"
                testID="insights-exercise-name"
                style={[styles.exerciseTitle, { color: colors.inkPrimary }]}
              >
                {exercise.name}
              </Text>
              <Text testID="insights-exercise-meta" style={[styles.meta, { color: colors.inkMuted }]}>
                {`${formatMuscleGroupLabel(exercise.muscle_group)} · ${formatEquipmentLabel(exercise.equipment)}`}
              </Text>
            </View>
          </View>

          {insights.session_count === 0 ? (
            <ObservatoryCard code="INSIGHTS // EMPTY" testID="insights-empty">
              <Text style={[styles.emptyTitle, { color: colors.inkPrimary }]}>
                No sessions with this exercise yet
              </Text>
            </ObservatoryCard>
          ) : (
            <>
              <ObservatoryCard
                code="SEC.01 // SUMMARY"
                telemetry={`${insights.session_count} ${insights.session_count === 1 ? 'SESSION' : 'SESSIONS'}`}
                testID="insights-summary-card"
              >
                <View style={[styles.kpiGrid, { borderColor: colors.hairline }]}>
                  <SummaryTile
                    label="Sessions"
                    value={String(insights.session_count)}
                    testID="insights-summary-sessions"
                  />
                  <SummaryTile
                    label="First"
                    value={formatShortDate(insights.first_performed_at)}
                    testID="insights-summary-first"
                    bordered
                  />
                  <SummaryTile
                    label="Last"
                    value={formatShortDate(insights.last_performed_at)}
                    testID="insights-summary-last"
                    bordered
                  />
                </View>

                {exercise.modality === 'strength' && strength ? (
                  <View style={[styles.kpiGrid, { borderColor: colors.hairline }]}>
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
                      bordered
                    />
                    {strength.best_e1rm_kg != null ? (
                      <SummaryTile
                        label="Est. 1RM"
                        value={formatWeight(strength.best_e1rm_kg, unitSystem)}
                        testID="insights-summary-e1rm"
                        bordered
                      />
                    ) : null}
                  </View>
                ) : null}

                {exercise.modality === 'cardio' && cardio ? (
                  <View style={[styles.kpiGrid, { borderColor: colors.hairline }]}>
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
                      bordered
                    />
                    <SummaryTile
                      label="Best pace"
                      value={
                        cardio.best_pace_seconds_per_km != null
                          ? formatPace(cardio.best_pace_seconds_per_km, unitSystem)
                          : EMPTY_METRIC
                      }
                      testID="insights-summary-best-pace"
                      bordered
                    />
                  </View>
                ) : null}
              </ObservatoryCard>

              {insights.record_events.length > 0 ? (
                <ObservatoryCard
                  code="SEC.02 // PERSONAL RECORDS"
                  telemetry={`${insights.record_events.length} ${insights.record_events.length === 1 ? 'EVENT' : 'EVENTS'}`}
                  testID="insights-records-card"
                >
                  {insights.record_events.map((event, index) => {
                    const dateLabel = formatShortDate(event.performed_at);
                    const valueLabel = formatRecordValue(
                      event.record_set,
                      exercise.modality,
                      unitSystem,
                    );
                    return (
                      <Pressable
                        key={`${event.session_id}-${event.record_set.set_id}`}
                        accessibilityRole="button"
                        accessibilityLabel={`Open ${event.session_title}, ${dateLabel}, ${valueLabel}, personal record`}
                        testID={`insights-record-${index}`}
                        onPress={() => router.push(`/(app)/workouts/${event.session_id}` as Href)}
                        style={({ pressed }) => [
                          styles.recordRow,
                          index > 0 && { borderTopWidth: 1, borderTopColor: colors.hairline },
                          pressed && { opacity: 0.75 },
                        ]}
                      >
                        <Text
                          testID={`insights-record-date-${index}`}
                          style={[styles.recordDate, { color: colors.inkMuted }]}
                        >
                          {dateLabel}
                        </Text>
                        <View style={styles.recordRight}>
                          <Text
                            testID={`insights-record-value-${index}`}
                            style={[styles.recordValue, { color: colors.inkPrimary }]}
                          >
                            {valueLabel}
                          </Text>
                          <Text
                            testID={`insights-record-star-${index}`}
                            style={[styles.recordStar, { color: colors.brandAmber }]}
                          >
                            ★
                          </Text>
                        </View>
                      </Pressable>
                    );
                  })}
                </ObservatoryCard>
              ) : null}

              {/* SEC.03 // SESSION HISTORY wired in TASK-0115 */}
            </>
          )}
        </>
      ) : null}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  loadingState: {
    alignItems: 'center',
    gap: 10,
    paddingVertical: 32,
  },
  meta: {
    fontFamily: FONT_FAMILIES.monoRegular,
    fontSize: 11,
    lineHeight: 15,
    ...TABULAR_NUMS,
  },
  exerciseHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  exerciseHeaderText: {
    flex: 1,
    gap: 2,
  },
  exerciseTitle: {
    fontFamily: FONT_FAMILIES.sansSemiBold,
    fontSize: 22,
    lineHeight: 28,
  },
  emptyTitle: {
    fontFamily: FONT_FAMILIES.sansSemiBold,
    fontSize: 15,
    lineHeight: 20,
  },
  kpiGrid: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: 2,
    overflow: 'hidden',
  },
  kpiCell: {
    flex: 1,
    paddingHorizontal: 10,
    paddingVertical: 9,
    gap: 3,
  },
  kpiCellBorder: {
    borderLeftWidth: 1,
  },
  kpiLabel: {
    fontFamily: FONT_FAMILIES.monoMedium,
    fontSize: 10,
    lineHeight: 14,
    letterSpacing: 0.4,
    ...TABULAR_NUMS,
  },
  kpiValue: {
    fontFamily: FONT_FAMILIES.monoSemiBold,
    fontSize: 13,
    lineHeight: 18,
    ...TABULAR_NUMS,
  },
  recordRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 8,
  },
  recordDate: {
    fontFamily: FONT_FAMILIES.monoRegular,
    fontSize: 12,
    lineHeight: 16,
    ...TABULAR_NUMS,
  },
  recordRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  recordValue: {
    fontFamily: FONT_FAMILIES.monoSemiBold,
    fontSize: 13,
    lineHeight: 18,
    ...TABULAR_NUMS,
  },
  recordStar: {
    fontFamily: FONT_FAMILIES.monoSemiBold,
    fontSize: 13,
    lineHeight: 18,
  },
});
