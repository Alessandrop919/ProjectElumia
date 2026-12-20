import type { ExerciseHistoryEntry, ExerciseHistorySet } from '@elumia/api-client';
import { listExerciseHistory } from '@elumia/api-client';
import { type Href, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { ErrorBanner, parseApiError } from '@/components/ErrorBanner';
import { ObservatoryCard } from '@/components/ObservatoryCard';
import { TelemetryTag } from '@/components/TelemetryTag';
import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES, TABULAR_NUMS } from '@/features/theme/tokens';
import {
  formatDistance,
  formatDuration,
  formatWeight,
  type UnitSystem,
} from '@/features/workouts/units';
import { apiClient } from '@/lib/api';

const PAGE_SIZE = 20;
const LOAD_ERROR = 'Unable to load exercise history. Check your connection and try again.';
export const EMPTY_METRIC = '—';

export function formatShortDate(isoString: string | null): string {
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

export function formatSetValue(
  set: ExerciseHistorySet,
  modality: 'strength' | 'cardio',
  unitSystem: UnitSystem,
): string {
  if (modality === 'strength') {
    const hasWeight = set.weight_kg != null && set.weight_kg > 0;
    if (hasWeight && set.reps != null) {
      return `${formatWeight(set.weight_kg, unitSystem)} × ${set.reps}`;
    }
    if (hasWeight) {
      return formatWeight(set.weight_kg, unitSystem);
    }
    if (set.reps != null) {
      return `${set.reps} ${set.reps === 1 ? 'rep' : 'reps'}`;
    }
    return EMPTY_METRIC;
  }

  const parts: string[] = [];
  if (set.distance_km != null && set.distance_km > 0) {
    parts.push(formatDistance(set.distance_km, unitSystem));
  }
  if (set.duration_seconds != null) {
    parts.push(formatDuration(set.duration_seconds));
  }
  return parts.length > 0 ? parts.join(' · ') : EMPTY_METRIC;
}

export interface ExerciseHistoryListProps {
  exerciseId: string;
  modality: 'strength' | 'cardio';
  unitSystem: UnitSystem;
  /** Incremented on screen focus / retry so pagination restarts from offset 0. */
  refreshToken: number;
}

export function ExerciseHistoryList({
  exerciseId,
  modality,
  unitSystem,
  refreshToken,
}: ExerciseHistoryListProps) {
  const router = useRouter();
  const { colors } = useTheme();

  const [entries, setEntries] = useState<ExerciseHistoryEntry[] | null>(null);
  const [total, setTotal] = useState<number | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<{ message: string; offset: number } | null>(null);

  // Only the newest history request may mutate state (guards stale page appends after refocus).
  const requestRef = useRef(0);
  const loadingMoreRef = useRef(false);
  const refreshPendingRef = useRef(false);

  const fetchPage = useCallback(
    async (offset: number) => {
      const request = ++requestRef.current;
      refreshPendingRef.current = offset === 0;
      setRefreshing(offset === 0);

      try {
        const result = await listExerciseHistory({
          client: apiClient,
          path: { exercise_id: exerciseId },
          query: { limit: PAGE_SIZE, offset },
        });
        if (request !== requestRef.current) {
          return;
        }
        if (!result.data) {
          if (result.response?.status !== 401) {
            setLoadError({ message: parseApiError(result.error, LOAD_ERROR).message, offset });
          }
          return;
        }
        const pageItems = result.data.items;
        setEntries((previous) => {
          const kept = offset === 0 || !previous ? [] : previous;
          return [
            ...new Map(
              [...kept, ...pageItems].map((entry) => [entry.session_id, entry]),
            ).values(),
          ];
        });
        setTotal(result.data.total);
        setHasMore(result.data.has_more);
        setLoadError(null);
      } catch (err) {
        if (request === requestRef.current) {
          setLoadError({ message: parseApiError(err, LOAD_ERROR).message, offset });
        }
      } finally {
        if (request === requestRef.current) {
          loadingMoreRef.current = false;
          setLoadingMore(false);
          refreshPendingRef.current = false;
          setRefreshing(false);
        }
      }
    },
    [exerciseId],
  );

  useEffect(() => {
    let active = true;
    const triggerRefresh = async () => {
      await Promise.resolve();
      if (!active) {
        return;
      }
      loadingMoreRef.current = false;
      setLoadingMore(false);
      setLoadError(null);
      await fetchPage(0);
    };
    void triggerRefresh();
    return () => {
      active = false;
      requestRef.current += 1;
    };
  }, [fetchPage, refreshToken]);

  const loadMore = () => {
    if (loadingMoreRef.current || refreshPendingRef.current || !entries) {
      return;
    }
    loadingMoreRef.current = true;
    setLoadingMore(true);
    setLoadError(null);
    void fetchPage(entries.length);
  };

  const retry = () => {
    const offset = loadError?.offset ?? 0;
    if (offset > 0 && refreshPendingRef.current) {
      return;
    }
    setLoadError(null);
    if (offset > 0) {
      loadingMoreRef.current = true;
      setLoadingMore(true);
    }
    void fetchPage(offset);
  };

  return (
    <View style={styles.section} testID="insights-history-section">
      <View style={styles.sectionHeader}>
        <Text style={[styles.sectionCode, { color: colors.inkSecondary }]}>
          SEC.03 // SESSION HISTORY
        </Text>
        {total != null ? (
          <Text testID="insights-history-total" style={[styles.sectionTelemetry, { color: colors.inkMuted }]}>
            {`${total} ${total === 1 ? 'SESSION' : 'SESSIONS'}`}
          </Text>
        ) : null}
      </View>

      {loadError && loadError.offset === 0 ? (
        <ErrorBanner
          message={loadError.message}
          onRetry={retry}
          testID="insights-history-load-error"
        />
      ) : null}

      {entries === null ? (
        loadError ? null : (
          <View style={styles.loadingState} testID="insights-history-loading">
            <ActivityIndicator size="small" color={colors.brandAmber} />
            <Text style={[styles.meta, { color: colors.inkSecondary }]}>SYNCING HISTORY...</Text>
          </View>
        )
      ) : entries.length === 0 ? (
        <ObservatoryCard code="HISTORY // EMPTY" testID="insights-history-empty">
          <Text style={[styles.emptyText, { color: colors.inkSecondary }]}>
            No sessions with this exercise yet
          </Text>
        </ObservatoryCard>
      ) : (
        entries.map((entry) => {
          const dateLabel = formatShortDate(entry.performed_at);
          return (
            <Pressable
              key={entry.session_id}
              accessibilityRole="button"
              accessibilityLabel={`Open ${entry.session_title}, ${dateLabel}`}
              testID={`insights-history-card-${entry.session_id}`}
              onPress={() => router.push(`/(app)/workouts/${entry.session_id}` as Href)}
              style={({ pressed }) => pressed && { opacity: 0.8 }}
            >
              <ObservatoryCard
                code={entry.session_title}
                testID={`insights-history-observatory-${entry.session_id}`}
                headerRight={
                  entry.is_record_event ? (
                    <TelemetryTag
                      label="pr"
                      value="★"
                      tone="amber"
                      testID={`insights-history-pr-${entry.session_id}`}
                    />
                  ) : undefined
                }
              >
                <Text
                  testID={`insights-history-date-${entry.session_id}`}
                  style={[styles.dateText, { color: colors.inkMuted }]}
                >
                  {dateLabel}
                </Text>

                <View style={styles.setList}>
                  {entry.sets.map((set, setIndex) => {
                    const valueLabel = formatSetValue(set, modality, unitSystem);
                    return (
                      <View
                        key={set.set_id}
                        testID={`insights-history-set-${entry.session_id}-${setIndex}`}
                        style={[
                          styles.setRow,
                          setIndex > 0 && { borderTopWidth: 1, borderTopColor: colors.hairline },
                        ]}
                      >
                        <Text style={[styles.setNumber, { color: colors.inkMuted }]}>
                          {`S${set.set_number}`}
                        </Text>
                        <Text
                          testID={`insights-history-set-value-${entry.session_id}-${setIndex}`}
                          style={[
                            set.is_best ? styles.setValueBest : styles.setValue,
                            { color: set.is_best ? colors.inkPrimary : colors.inkSecondary },
                          ]}
                        >
                          {valueLabel}
                        </Text>
                        {set.rpe != null ? (
                          <Text
                            testID={`insights-history-set-rpe-${entry.session_id}-${setIndex}`}
                            style={[styles.setRpe, { color: colors.inkMuted }]}
                          >
                            {`RPE ${set.rpe}`}
                          </Text>
                        ) : null}
                        {set.is_best ? (
                          <View
                            testID={`insights-history-best-${entry.session_id}-${setIndex}`}
                            style={[
                              styles.bestBadge,
                              {
                                borderColor: colors.borderStrong,
                                backgroundColor: colors.surface,
                              },
                            ]}
                          >
                            <Text style={[styles.bestBadgeText, { color: colors.inkPrimary }]}>
                              BEST
                            </Text>
                          </View>
                        ) : null}
                      </View>
                    );
                  })}
                </View>
              </ObservatoryCard>
            </Pressable>
          );
        })
      )}

      {loadError && loadError.offset > 0 ? (
        <ErrorBanner
          message={loadError.message}
          onRetry={retry}
          testID="insights-history-more-error"
        />
      ) : null}

      {entries && entries.length > 0 && hasMore ? (
        <Button
          label="Load more"
          variant="secondary"
          loading={loadingMore}
          disabled={refreshing}
          testID="insights-history-load-more"
          onPress={loadMore}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: 12,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 2,
  },
  sectionCode: {
    fontFamily: FONT_FAMILIES.monoMedium,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.7,
    ...TABULAR_NUMS,
  },
  sectionTelemetry: {
    fontFamily: FONT_FAMILIES.monoRegular,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.4,
    ...TABULAR_NUMS,
  },
  loadingState: {
    alignItems: 'center',
    gap: 10,
    paddingVertical: 24,
  },
  meta: {
    fontFamily: FONT_FAMILIES.monoRegular,
    fontSize: 11,
    lineHeight: 15,
    ...TABULAR_NUMS,
  },
  emptyText: {
    fontFamily: FONT_FAMILIES.sansRegular,
    fontSize: 13,
    lineHeight: 18,
  },
  dateText: {
    fontFamily: FONT_FAMILIES.monoRegular,
    fontSize: 11,
    lineHeight: 15,
    ...TABULAR_NUMS,
  },
  setList: {
    gap: 0,
  },
  setRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 7,
  },
  setNumber: {
    width: 28,
    fontFamily: FONT_FAMILIES.monoMedium,
    fontSize: 11,
    lineHeight: 16,
    ...TABULAR_NUMS,
  },
  setValue: {
    flex: 1,
    fontFamily: FONT_FAMILIES.monoRegular,
    fontSize: 13,
    lineHeight: 18,
    ...TABULAR_NUMS,
  },
  setValueBest: {
    flex: 1,
    fontFamily: FONT_FAMILIES.monoSemiBold,
    fontSize: 13,
    lineHeight: 18,
    ...TABULAR_NUMS,
  },
  setRpe: {
    fontFamily: FONT_FAMILIES.monoRegular,
    fontSize: 11,
    lineHeight: 16,
    ...TABULAR_NUMS,
  },
  bestBadge: {
    borderWidth: 1,
    borderRadius: 2,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  bestBadgeText: {
    fontFamily: FONT_FAMILIES.monoSemiBold,
    fontSize: 10,
    lineHeight: 14,
    letterSpacing: 0.5,
    ...TABULAR_NUMS,
  },
});
