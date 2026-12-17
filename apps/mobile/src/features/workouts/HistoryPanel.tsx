import type {
  ActivityHistoryListResponse,
  ExternalActivityResponse,
  WorkoutSessionExerciseSummary,
  WorkoutSessionSummaryResponse,
} from '@elumia/api-client';
import { duplicateWorkout, listActivityHistory } from '@elumia/api-client';
import { type Href, useFocusEffect, useRouter } from 'expo-router';
import { type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { ErrorBanner, parseApiError } from '@/components/ErrorBanner';
import { ObservatoryCard } from '@/components/ObservatoryCard';
import { SegmentedControl } from '@/components/SegmentedControl';
import { TelemetryTag } from '@/components/TelemetryTag';
import { useAuth } from '@/features/auth/AuthProvider';
import { getActivityLabel, SAMSUNG_HEALTH_LABEL } from '@/features/health/activity-labels';
import { formatOffsetDateTime } from '@/features/health/format-offset-time';
import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES, TABULAR_NUMS } from '@/features/theme/tokens';
import {
  buildConstellationSeriesFromSummaries,
  ConstellationChart,
} from '@/features/workouts/ConstellationChart';
import { ExerciseArtworkThumbnail, getSeriesColor } from '@/features/workouts/exercise-artwork';
import {
  formatDistance,
  formatDuration,
  formatWeight,
  type UnitSystem,
} from '@/features/workouts/units';
import { apiClient } from '@/lib/api';

type SessionFilter = 'all' | 'strength' | 'cardio' | 'hybrid';

const PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;
const LOAD_ERROR = 'Unable to load your workouts. Check your connection and try again.';
const DUPLICATE_ERROR = 'Unable to duplicate workout. Check your connection and try again.';

const FILTER_OPTIONS = [
  { value: 'all', label: 'All' },
  { value: 'strength', label: 'Strength' },
  { value: 'cardio', label: 'Cardio' },
  { value: 'hybrid', label: 'Hybrid' },
] as const;

function formatSessionDate(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return isoString;
  }
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} · ${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

type HistoryItem = ActivityHistoryListResponse['items'][number];

function historyItemKey(item: HistoryItem): string {
  return item.kind === 'workout'
    ? `workout:${item.workout.id}`
    : `external:${item.external_activity.record_id}`;
}

function formatExternalMeta(activity: ExternalActivityResponse, unitSystem: UnitSystem) {
  return [
    formatOffsetDateTime(activity.start_at, activity.utc_offset_minutes),
    activity.duration_seconds != null ? formatDuration(activity.duration_seconds) : null,
    activity.distance_km != null ? formatDistance(activity.distance_km, unitSystem) : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

function formatSessionMeta(session: WorkoutSessionSummaryResponse) {
  const duration =
    session.duration_seconds != null ? formatDuration(session.duration_seconds) : null;
  return [formatSessionDate(session.performed_at), duration].filter(Boolean).join(' · ');
}

function summarizeExercise(exercise: WorkoutSessionExerciseSummary, unitSystem: UnitSystem) {
  const count = `${exercise.set_count} ${exercise.set_count === 1 ? 'set' : 'sets'}`;

  if (exercise.modality === 'strength') {
    const { min_reps: min, max_reps: max } = exercise;
    const reps = min == null || max == null ? '' : min === max ? `${min}` : `${min}–${max}`;
    return {
      detail: reps ? `${count} · ${reps} reps` : count,
      top: formatWeight(exercise.top_weight_kg, unitSystem),
    };
  }

  const distance = exercise.top_distance_km;
  return {
    detail:
      distance != null && distance > 0
        ? `${count} · ${formatDistance(distance, unitSystem)}`
        : count,
    top:
      exercise.top_duration_seconds != null
        ? formatDuration(exercise.top_duration_seconds)
        : '—',
  };
}

/** The card body is one pressable, so its label has to carry everything it shows. */
function describeSession(session: WorkoutSessionSummaryResponse, unitSystem: UnitSystem) {
  const rows = session.exercises.map((exercise) => {
    const { detail, top } = summarizeExercise(exercise, unitSystem);
    const record = exercise.has_pr ? ', personal record' : '';
    return `${exercise.exercise_name}, ${detail}, top ${top}${record}`;
  });
  return [`Open ${session.title}`, formatSessionMeta(session), ...rows].join('. ');
}

// 'pending': request in flight. 'navigated': clone opened, released on the next focus.
export type DuplicateLock = 'idle' | 'pending' | 'navigated';

interface HistoryPanelProps {
  /** Owned by the screen: a pending duplicate must outlive a switch to Templates and back. */
  duplicateLockRef: RefObject<DuplicateLock>;
}

export function HistoryPanel({ duplicateLockRef }: HistoryPanelProps) {
  const router = useRouter();
  const { me } = useAuth();
  const { colors } = useTheme();
  const unitSystem = me?.profile?.unit_system ?? 'metric';

  const [filter, setFilter] = useState<SessionFilter>('all');
  const [sessions, setSessions] = useState<HistoryItem[] | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<{ message: string; offset: number } | null>(null);
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);
  const [duplicateError, setDuplicateError] = useState<{ id: string; message: string } | null>(
    null,
  );

  // Only the newest list request may write state (filter switches, refocus, paging).
  const requestRef = useRef(0);
  const loadingMoreRef = useRef(false);
  // An offset-0 request is in flight: paging now would drop it and use a stale offset.
  const refreshPendingRef = useRef(false);
  const focusedRef = useRef(false);
  const loadedCountRef = useRef(0);

  const fetchPage = useCallback(
    async (offset: number, count: number = PAGE_SIZE) => {
      const request = ++requestRef.current;
      refreshPendingRef.current = offset === 0;
      setRefreshing(offset === 0);
      try {
        const items: HistoryItem[] = [];
        let more = false;
        let fullPage = true;
        // A refresh can cover more sessions than the server returns in one request.
        do {
          const limit = Math.min(count - items.length, MAX_PAGE_SIZE);
          const result = await listActivityHistory({
            client: apiClient,
            query: {
              session_type: filter,
              limit,
              offset: offset + items.length,
            },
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
          items.push(...result.data.items);
          more = result.data.has_more;
          fullPage = result.data.items.length === limit;
        } while (more && fullPage && items.length < count);
        // Sessions created between two requests shift the pages, so one can arrive twice.
        setSessions((previous) => {
          const kept = offset === 0 || !previous ? [] : previous;
          return [...new Map([...kept, ...items].map((item) => [historyItemKey(item), item])).values()];
        });
        setHasMore(more);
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
    [filter],
  );

  useEffect(() => {
    loadedCountRef.current = sessions?.length ?? 0;
  }, [sessions]);

  // Coming back or retrying keeps the pages already loaded instead of cutting back to the first.
  const refresh = useCallback(
    () => fetchPage(0, Math.max(PAGE_SIZE, loadedCountRef.current)),
    [fetchPage],
  );

  useFocusEffect(
    useCallback(() => {
      focusedRef.current = true;
      // This also re-runs on a filter change, which must not free an in-flight duplicate.
      const released = duplicateLockRef.current !== 'pending';
      if (released) {
        duplicateLockRef.current = 'idle';
      }
      void Promise.resolve().then(() => {
        if (released) {
          setDuplicatingId(null);
        }
        return refresh();
      });
      return () => {
        focusedRef.current = false;
      };
    }, [duplicateLockRef, refresh]),
  );

  const changeFilter = (next: SessionFilter) => {
    if (next === filter) {
      return;
    }
    setSessions(null);
    setHasMore(false);
    setLoadError(null);
    setDuplicateError(null);
    setFilter(next);
  };

  const loadMore = () => {
    if (loadingMoreRef.current || refreshPendingRef.current || !sessions) {
      return;
    }
    loadingMoreRef.current = true;
    setLoadingMore(true);
    setLoadError(null);
    void fetchPage(sessions.length);
  };

  const retry = () => {
    const offset = loadError?.offset ?? 0;
    if (offset > 0 && refreshPendingRef.current) {
      return;
    }
    setLoadError(null);
    void (offset === 0 ? refresh() : fetchPage(offset));
  };

  const handleDuplicate = async (sessionId: string) => {
    if (duplicateLockRef.current !== 'idle') {
      return;
    }
    duplicateLockRef.current = 'pending';
    setDuplicatingId(sessionId);
    setDuplicateError(null);

    const release = () => {
      duplicateLockRef.current = 'idle';
      setDuplicatingId(null);
    };

    try {
      const result = await duplicateWorkout({
        client: apiClient,
        path: { session_id: sessionId },
        body: {},
      });
      if (result.data) {
        // Answered after the user left: do not cover their screen. The refocus lists the clone.
        if (!focusedRef.current) {
          release();
          return;
        }
        // The lock stays until this screen regains focus, so a second tap cannot clone twice.
        duplicateLockRef.current = 'navigated';
        router.push(`/(app)/workouts/${result.data.id}?mode=edit` as Href);
        return;
      }
      if (result.response?.status !== 401) {
        setDuplicateError({
          id: sessionId,
          message: parseApiError(result.error, DUPLICATE_ERROR).message,
        });
      }
      release();
    } catch (err) {
      setDuplicateError({
        id: sessionId,
        message: parseApiError(err, DUPLICATE_ERROR).message,
      });
      release();
    }
  };

  const logWorkout = () => router.push('/(app)/workouts/new' as Href);
  return (
    <>
      <SegmentedControl<SessionFilter>
        accessibilityLabel="Session type filter"
        value={filter}
        onChange={changeFilter}
        options={FILTER_OPTIONS}
        testID="history-filter"
      />

      {loadError && loadError.offset === 0 ? (
        <ErrorBanner message={loadError.message} onRetry={retry} testID="history-load-error" />
      ) : null}

      {sessions === null ? (
        loadError ? null : (
          <View style={styles.loadingState} testID="history-loading">
            <ActivityIndicator size="small" color={colors.brandAmber} />
            <Text style={[styles.meta, { color: colors.inkSecondary }]}>SYNCING LOG...</Text>
          </View>
        )
      ) : sessions.length === 0 ? (
        filter === 'all' ? (
          <ObservatoryCard code="LOG // EMPTY" testID="history-empty">
            <Text style={[styles.emptyTitle, { color: colors.inkPrimary }]}>No workouts yet</Text>
            <Text style={[styles.emptyBody, { color: colors.inkSecondary }]}>
              Your logged sessions will appear here.
            </Text>
            <Button
              label="+ Log Workout"
              variant="secondary"
              testID="history-empty-log-button"
              onPress={logWorkout}
            />
          </ObservatoryCard>
        ) : (
          <ObservatoryCard code="LOG // NO MATCHES" testID="history-empty-filter">
            <Text style={[styles.emptyTitle, { color: colors.inkPrimary }]}>
              No {filter} sessions
            </Text>
            <Text style={[styles.emptyBody, { color: colors.inkSecondary }]}>
              Nothing matches the active filter.
            </Text>
            <Button
              label="Reset filter"
              variant="ghost"
              testID="history-reset-filter"
              onPress={() => changeFilter('all')}
            />
          </ObservatoryCard>
        )
      ) : (
        sessions.map((item) => {
          if (item.kind === 'external_activity') {
            const activity = item.external_activity;
            const label = getActivityLabel(activity.activity_type);
            const meta = formatExternalMeta(activity, unitSystem);
            return (
              <ObservatoryCard
                key={historyItemKey(item)}
                code={label}
                testID={`history-external-${activity.record_id}`}
                headerRight={
                  <TelemetryTag
                    value={SAMSUNG_HEALTH_LABEL}
                    tone="accent"
                    testID={`history-external-badge-${activity.record_id}`}
                  />
                }
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Open ${label}, ${SAMSUNG_HEALTH_LABEL}. ${meta}`}
                  testID={`history-external-open-${activity.record_id}`}
                  onPress={() =>
                    router.push(`/(app)/workouts/external/${activity.record_id}` as Href)
                  }
                  style={styles.sessionBody}
                >
                  <Text style={[styles.meta, { color: colors.inkMuted }]}>{meta}</Text>
                </Pressable>
              </ObservatoryCard>
            );
          }
          const session = item.workout;
          const exercises = [...session.exercises].sort((a, b) => a.entry_order - b.entry_order);
          return (
            <ObservatoryCard
              key={session.id}
              code={session.title}
              testID={`history-session-${session.id}`}
              headerRight={
                session.pr_count > 0 ? (
                  <TelemetryTag
                    label="pr"
                    value={`★ ${session.pr_count}`}
                    tone="amber"
                    testID={`history-pr-${session.id}`}
                  />
                ) : undefined
              }
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={describeSession(session, unitSystem)}
                testID={`history-open-${session.id}`}
                onPress={() => router.push(`/(app)/workouts/${session.id}` as Href)}
                style={styles.sessionBody}
              >
                <Text style={[styles.meta, { color: colors.inkMuted }]}>
                  {formatSessionMeta(session)}
                </Text>

                <ConstellationChart
                  series={buildConstellationSeriesFromSummaries(session.exercises)}
                  variant="compact"
                  testID={`history-chart-${session.id}`}
                />

                {exercises.map((exercise, index) => {
                  const { detail, top } = summarizeExercise(exercise, unitSystem);
                  return (
                    <View
                      key={`${exercise.entry_order}-${exercise.exercise_id}`}
                      testID={`history-row-${session.id}-${index}`}
                      style={styles.exerciseRow}
                    >
                      <ExerciseArtworkThumbnail
                        slug={exercise.exercise_slug}
                        muscleGroup={exercise.muscle_group}
                        equipment={exercise.equipment}
                        accentColor={getSeriesColor(colors, index)}
                        size={32}
                      />
                      <View style={styles.exerciseText}>
                        <Text
                          numberOfLines={1}
                          style={[styles.exerciseName, { color: colors.inkPrimary }]}
                        >
                          {exercise.exercise_name}
                        </Text>
                        <Text style={[styles.meta, { color: colors.inkMuted }]}>{detail}</Text>
                      </View>
                      <Text style={[styles.topValue, { color: colors.inkPrimary }]}>
                        {top}
                        {exercise.has_pr ? (
                          <Text style={{ color: colors.brandAmber }}> ★</Text>
                        ) : null}
                      </Text>
                    </View>
                  );
                })}
              </Pressable>

              {duplicateError?.id === session.id ? (
                <ErrorBanner
                  message={duplicateError.message}
                  onDismiss={() => setDuplicateError(null)}
                  testID={`history-duplicate-error-${session.id}`}
                />
              ) : null}

              <View style={[styles.cardFooter, { borderTopColor: colors.hairline }]}>
                <Button
                  label="Duplicate"
                  variant="ghost"
                  size="sm"
                  loading={duplicatingId === session.id}
                  disabled={duplicatingId !== null}
                  accessibilityLabel={`Duplicate ${session.title}, ${formatSessionMeta(session)}`}
                  testID={`history-duplicate-${session.id}`}
                  onPress={() => void handleDuplicate(session.id)}
                />
              </View>
            </ObservatoryCard>
          );
        })
      )}

      {loadError && loadError.offset > 0 ? (
        <ErrorBanner message={loadError.message} onRetry={retry} testID="history-more-error" />
      ) : null}

      {sessions && sessions.length > 0 && hasMore ? (
        <Button
          label="Load more"
          variant="secondary"
          loading={loadingMore}
          disabled={refreshing}
          testID="history-load-more"
          onPress={loadMore}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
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
  emptyTitle: {
    fontFamily: FONT_FAMILIES.sansSemiBold,
    fontSize: 15,
    lineHeight: 20,
  },
  emptyBody: {
    fontFamily: FONT_FAMILIES.sansRegular,
    fontSize: 13,
    lineHeight: 18,
  },
  sessionBody: {
    gap: 10,
  },
  exerciseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  exerciseText: {
    flex: 1,
    gap: 1,
  },
  exerciseName: {
    fontFamily: FONT_FAMILIES.sansMedium,
    fontSize: 13,
    lineHeight: 18,
  },
  topValue: {
    fontFamily: FONT_FAMILIES.monoSemiBold,
    fontSize: 13,
    lineHeight: 18,
    ...TABULAR_NUMS,
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    borderTopWidth: 1,
    paddingTop: 10,
  },
});
