// First Light workout history: US-0033 AC-2, AC-11, AC-12.
import type {
  ActivityHistoryListResponse,
  ExternalActivityResponse,
  WorkoutSessionExerciseSummary,
  WorkoutSessionSummaryResponse,
} from '@elumia/api-client';
import { duplicateWorkout, listActivityHistory } from '@elumia/api-client';
import { type Href, useFocusEffect, useRouter } from 'expo-router';
import { type ReactNode, type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { getActivityLabel, SAMSUNG_HEALTH_LABEL } from '@/features/health/activity-labels';
import { formatOffsetDateTime } from '@/features/health/format-offset-time';
import { useTheme } from '@/features/theme/ThemeProvider';
import { apiClient } from '@/lib/api';
import { parseApiError } from '@/lib/api-error';
import { SetStars } from '@/ui/celestial/SetStars';
import { Button } from '@/ui/primitives/Button';
import { EmptyState } from '@/ui/primitives/EmptyState';
import { IconButton } from '@/ui/primitives/IconButton';
import { LoadError } from '@/ui/primitives/LoadError';
import { SegmentedControl } from '@/ui/primitives/SegmentedControl';
import { Skeleton, SkeletonGroup } from '@/ui/primitives/Skeleton';
import { focusRing, NO_OUTLINE, useFocusVisible } from '@/ui/primitives/states';
import { useDockLayout } from '@/ui/shell/Dock';
import { LINE_WIDTH, MIN_TOUCH_TARGET, RADIUS, SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

import { ExerciseArtwork } from './ExerciseArtwork';
import { countMuscleGroups } from './session-overview';
import {
  MetricIcon,
  MetricLine,
  type MetricPart,
  MuscleGroupList,
} from './SessionOverview';
import { toSetStarGroups } from './set-star-groups';
import { formatDistance, formatDuration, formatWeight, type UnitSystem } from './units';

type SessionFilter = 'all' | 'strength' | 'cardio' | 'hybrid';
type HistoryItem = ActivityHistoryListResponse['items'][number];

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

// 'pending': request in flight. 'navigated': clone opened, released on the next focus.
export type DuplicateLock = 'idle' | 'pending' | 'navigated';

type RequestResult<T> = {
  data?: T;
  error?: unknown;
  response?: { status: number };
};

const requestHistory = (query: {
  session_type: SessionFilter;
  limit: number;
  offset: number;
}): Promise<RequestResult<ActivityHistoryListResponse>> =>
  listActivityHistory({ client: apiClient, query });

const requestDuplicate = (sessionId: string): Promise<RequestResult<{ id: string }>> =>
  duplicateWorkout({ client: apiClient, path: { session_id: sessionId }, body: {} });

/** Cards in one column, and in two from the wide breakpoint, in reading order. */
export function CardGrid({ children }: { children: ReactNode[] }) {
  const wide = useDockLayout() === 'left';
  return (
    <View style={styles.grid}>
      {children.map((child, index) => (
        // The cell keeps the child's key, and stays mounted when the window is resized.
        <View
          key={(child as { key?: string | null } | null)?.key ?? index}
          style={wide ? styles.halfCell : styles.cell}
        >
          {child}
        </View>
      ))}
    </View>
  );
}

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

// The parts draw the card's line; their text alone is part of the accessible names.
const joinParts = (parts: readonly MetricPart[]) => parts.map((part) => part.text).join(' · ');

function sessionMetaParts(session: WorkoutSessionSummaryResponse): MetricPart[] {
  const parts: MetricPart[] = [{ text: formatSessionDate(session.performed_at) }];
  if (session.duration_seconds != null) {
    parts.push({ icon: 'duration', text: formatDuration(session.duration_seconds) });
  }
  return parts;
}

function externalMetaParts(
  activity: ExternalActivityResponse,
  unitSystem: UnitSystem,
): MetricPart[] {
  const parts: MetricPart[] = [
    { text: formatOffsetDateTime(activity.start_at, activity.utc_offset_minutes) },
  ];
  if (activity.duration_seconds != null) {
    parts.push({ icon: 'duration', text: formatDuration(activity.duration_seconds) });
  }
  if (activity.distance_km != null) {
    parts.push({ icon: 'distance', text: formatDistance(activity.distance_km, unitSystem) });
  }
  return parts;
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

function historyItemKey(item: HistoryItem): string {
  return item.kind === 'workout'
    ? `workout:${item.workout.id}`
    : `external:${item.external_activity.record_id}`;
}

export interface HistorySectionProps {
  /** Owned by the screen: a pending duplicate must outlive a switch to Templates and back. */
  duplicateLockRef: RefObject<DuplicateLock>;
  unitSystem: UnitSystem;
  /** Replaces the API request. Keep it stable: a new function restarts the history. */
  loadHistory?: typeof requestHistory;
  /** Replaces the duplicate request. */
  duplicate?: typeof requestDuplicate;
  /** Replaces the router push. */
  onNavigate?: (href: Href) => void;
}

export function HistorySection({
  duplicateLockRef,
  unitSystem,
  loadHistory = requestHistory,
  duplicate = requestDuplicate,
  onNavigate,
}: HistorySectionProps) {
  const router = useRouter();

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
          const result = await loadHistory({
            session_type: filter,
            limit,
            offset: offset + items.length,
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
    [filter, loadHistory],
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

  const navigate = (href: Href) => (onNavigate ? onNavigate(href) : router.push(href));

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
      const result = await duplicate(sessionId);
      if (result.data) {
        // Answered after the user left: do not cover their screen. The refocus lists the clone.
        if (!focusedRef.current) {
          release();
          return;
        }
        // The lock stays until this screen regains focus, so a second tap cannot clone twice.
        duplicateLockRef.current = 'navigated';
        navigate(`/(app)/workouts/${result.data.id}?mode=edit` as Href);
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

  const renderItem = (item: HistoryItem) =>
    item.kind === 'external_activity' ? (
      <ExternalCard
        key={historyItemKey(item)}
        activity={item.external_activity}
        unitSystem={unitSystem}
        onOpen={() =>
          navigate(`/(app)/workouts/external/${item.external_activity.record_id}` as Href)
        }
      />
    ) : (
      <SessionCard
        key={item.workout.id}
        session={item.workout}
        unitSystem={unitSystem}
        duplicating={duplicatingId === item.workout.id}
        locked={duplicatingId !== null}
        error={duplicateError?.id === item.workout.id ? duplicateError.message : null}
        onDismissError={() => setDuplicateError(null)}
        onDuplicate={() => void handleDuplicate(item.workout.id)}
        onOpen={() => navigate(`/(app)/workouts/${item.workout.id}` as Href)}
        onOpenExercise={(id) => navigate(`/(app)/workouts/insights/${id}` as Href)}
      />
    );

  return (
    <View style={styles.section}>
      <SegmentedControl<SessionFilter>
        label="Session type filter"
        value={filter}
        onChange={changeFilter}
        options={FILTER_OPTIONS}
        testID="history-filter"
      />

      <LoadError
        testID="history-load-error"
        message={loadError?.offset === 0 ? loadError.message : null}
        onRetry={retry}
      />

      {sessions === null ? (
        loadError ? null : (
          <SkeletonGroup testID="history-loading" label="Loading workouts" style={styles.section}>
            <Skeleton height={160} />
            <Skeleton height={160} />
          </SkeletonGroup>
        )
      ) : sessions.length === 0 ? (
        filter === 'all' ? (
          <View testID="history-empty" style={styles.empty}>
            <EmptyState
              figure="workouts"
              title="No workouts yet"
              description="Your logged sessions will appear here."
            />
            <Button
              testID="history-empty-log-button"
              label="Log workout"
              onPress={() => navigate('/(app)/workouts/new' as Href)}
            />
          </View>
        ) : (
          <View testID="history-empty-filter" style={styles.empty}>
            <EmptyState
              figure="logbook"
              title={`No ${filter} sessions`}
              description="Nothing matches the active filter."
            />
            <Button
              testID="history-reset-filter"
              label="Reset filter"
              variant="secondary"
              onPress={() => changeFilter('all')}
            />
          </View>
        )
      ) : (
        <CardGrid>{sessions.map(renderItem)}</CardGrid>
      )}

      <LoadError
        testID="history-more-error"
        message={loadError && loadError.offset > 0 ? loadError.message : null}
        onRetry={retry}
      />

      {sessions && sessions.length > 0 && hasMore ? (
        <Button
          testID="history-load-more"
          label="Load more"
          variant="secondary"
          loading={loadingMore}
          disabled={refreshing}
          onPress={loadMore}
        />
      ) : null}
    </View>
  );
}

/** A heading that opens its card. Put the text of `meta` in `accessibilityLabel` too. */
export function CardLink({
  testID,
  title,
  meta,
  accessibilityLabel,
  onPress,
}: {
  testID: string;
  title: string;
  meta: ReactNode;
  accessibilityLabel: string;
  onPress: () => void;
}) {
  const { palette, derived } = useTheme().firstLight;
  const { focusVisible, focusProps } = useFocusVisible();

  return (
    // The heading wraps the button: a heading inside a button is not announced as one.
    <View accessibilityRole="header" style={styles.heading}>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        onPress={onPress}
        {...focusProps}
        style={({ pressed }) => [
          styles.link,
          pressed && { backgroundColor: derived.pressed },
          focusVisible && focusRing(palette.ink),
        ]}
      >
        <Text style={[TYPE_ROLES.heading, { color: palette.ink }]}>{title}</Text>
        {typeof meta === 'string' ? (
          <Text style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}>{meta}</Text>
        ) : (
          meta
        )}
      </Pressable>
    </View>
  );
}

function ExternalCard({
  activity,
  unitSystem,
  onOpen,
}: {
  activity: ExternalActivityResponse;
  unitSystem: UnitSystem;
  onOpen: () => void;
}) {
  const { palette, derived } = useTheme().firstLight;
  const label = getActivityLabel(activity.activity_type);
  const metaParts = externalMetaParts(activity, unitSystem);
  const meta = joinParts(metaParts);

  return (
    <View
      testID={`history-external-${activity.record_id}`}
      style={[styles.card, { backgroundColor: derived.glass, borderColor: derived.lineStrong }]}
    >
      <View style={styles.spread}>
        <CardLink
          testID={`history-external-open-${activity.record_id}`}
          title={label}
          meta={
            <MetricLine
              parts={metaParts}
              style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}
            />
          }
          accessibilityLabel={`Open ${label}, ${SAMSUNG_HEALTH_LABEL}. ${meta}`}
          onPress={onOpen}
        />
        <Text
          testID={`history-external-badge-${activity.record_id}-text`}
          style={[TYPE_ROLES.label, { color: palette.ink }]}
        >
          {SAMSUNG_HEALTH_LABEL}
        </Text>
      </View>
    </View>
  );
}

function SessionCard({
  session,
  unitSystem,
  duplicating,
  locked,
  error,
  onDismissError,
  onDuplicate,
  onOpen,
  onOpenExercise,
}: {
  session: WorkoutSessionSummaryResponse;
  unitSystem: UnitSystem;
  duplicating: boolean;
  locked: boolean;
  error: string | null;
  onDismissError: () => void;
  onDuplicate: () => void;
  onOpen: () => void;
  onOpenExercise: (exerciseId: string) => void;
}) {
  const { palette, derived, spectrum } = useTheme().firstLight;
  const exercises = [...session.exercises].sort((a, b) => a.entry_order - b.entry_order);
  const metaParts = sessionMetaParts(session);
  const meta = joinParts(metaParts);

  return (
    <View
      testID={`history-session-${session.id}`}
      style={[styles.card, { backgroundColor: derived.glass, borderColor: derived.lineStrong }]}
    >
      <View style={styles.spread}>
        <CardLink
          testID={`history-open-${session.id}`}
          title={session.title}
          meta={
            <MetricLine
              parts={metaParts}
              style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}
            />
          }
          accessibilityLabel={`Open ${session.title}. ${meta}`}
          onPress={onOpen}
        />
        {session.pr_count > 0 ? (
          <Text
            testID={`history-pr-${session.id}-text`}
            style={[TYPE_ROLES.label, { color: palette.ink }]}
          >
            {`★ ${session.pr_count} ${session.pr_count === 1 ? 'record' : 'records'}`}
          </Text>
        ) : null}
      </View>

      {exercises.length > 0 ? (
        <SetStars testID={`history-stars-${session.id}`} groups={toSetStarGroups(session)} />
      ) : null}

      {exercises.length > 0 ? (
        <MuscleGroupList
          groups={countMuscleGroups(exercises)}
          figureSize={32}
          testID={`history-${session.id}`}
        />
      ) : null}

      {exercises.map((exercise, index) => (
        <ExerciseRow
          key={`${exercise.entry_order}-${exercise.exercise_id}`}
          testID={`history-row-${session.id}-${index}`}
          exercise={exercise}
          unitSystem={unitSystem}
          onPress={() => onOpenExercise(exercise.exercise_id)}
        />
      ))}

      {error ? (
        <View testID={`history-duplicate-error-${session.id}`} style={styles.row}>
          <Text
            accessibilityRole="alert"
            testID={`history-duplicate-error-${session.id}-message`}
            style={[TYPE_ROLES.body, styles.fill, { color: spectrum.dangerText }]}
          >
            {error}
          </Text>
          <IconButton
            testID={`history-duplicate-error-${session.id}-dismiss`}
            icon="close"
            label="Dismiss error"
            onPress={onDismissError}
          />
        </View>
      ) : null}

      <Button
        testID={`history-duplicate-${session.id}`}
        label="Duplicate"
        variant="secondary"
        size="sm"
        loading={duplicating}
        disabled={locked}
        accessibilityLabel={`Duplicate ${session.title}, ${meta}`}
        onPress={onDuplicate}
        style={styles.action}
      />
    </View>
  );
}

function ExerciseRow({
  testID,
  exercise,
  unitSystem,
  onPress,
}: {
  testID: string;
  exercise: WorkoutSessionExerciseSummary;
  unitSystem: UnitSystem;
  onPress: () => void;
}) {
  const { palette, derived } = useTheme().firstLight;
  const { focusVisible, focusProps } = useFocusVisible();
  const { detail, top } = summarizeExercise(exercise, unitSystem);
  const cardio = exercise.modality !== 'strength';
  const [count, ...rest] = detail.split(' · ');
  // A cardio row's second detail is its distance, and its top value a duration.
  const detailParts: MetricPart[] = [
    { text: count },
    ...rest.map((text): MetricPart => (cardio ? { icon: 'distance', text } : { text })),
  ];

  return (
    <Pressable
      testID={testID}
      accessibilityRole="link"
      accessibilityLabel={`Open insights for ${exercise.exercise_name}`}
      // The label replaces the content for screen readers, so the values are its description.
      accessibilityHint={`${detail}, ${top}${exercise.has_pr ? ', personal record' : ''}`}
      onPress={onPress}
      {...focusProps}
      style={({ pressed }) => [
        styles.row,
        styles.exerciseRow,
        pressed && { backgroundColor: derived.pressed },
        focusVisible && focusRing(palette.ink),
      ]}
    >
      <ExerciseArtwork
        slug={exercise.exercise_slug}
        muscleGroup={exercise.muscle_group}
        equipment={exercise.equipment}
        size={32}
      />
      <View style={styles.fill}>
        <Text style={[TYPE_ROLES.body, { color: palette.ink }]}>{exercise.exercise_name}</Text>
        <MetricLine
          parts={detailParts}
          style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}
        />
      </View>
      <View style={styles.top}>
        {cardio && exercise.top_duration_seconds != null ? <MetricIcon name="duration" /> : null}
        <Text style={[TYPE_ROLES.label, { color: palette.ink }]}>
          {exercise.has_pr ? `${top} ★` : top}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: SPACING.md,
  },
  empty: {
    alignItems: 'center',
    gap: SPACING.md,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    rowGap: SPACING.md,
  },
  cell: {
    width: '100%',
  },
  halfCell: {
    width: '49%',
  },
  card: {
    padding: SPACING.lg,
    gap: SPACING.sm,
    borderRadius: RADIUS.card,
    borderWidth: LINE_WIDTH,
  },
  // Wraps at large text sizes instead of clipping.
  spread: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  heading: {
    flexGrow: 1,
    flexShrink: 1,
  },
  link: {
    minHeight: MIN_TOUCH_TARGET,
    justifyContent: 'center',
    gap: SPACING.xs,
    borderRadius: RADIUS.control,
    ...NO_OUTLINE,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  exerciseRow: {
    flexWrap: 'wrap',
    minHeight: MIN_TOUCH_TARGET,
    borderRadius: RADIUS.control,
    ...NO_OUTLINE,
  },
  fill: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 140,
  },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  action: {
    alignSelf: 'flex-end',
  },
});
