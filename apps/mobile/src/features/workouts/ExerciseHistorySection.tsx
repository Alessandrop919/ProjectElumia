// Paginated session history of one exercise: US-0033 AC-9 and AC-11.
import type {
  ExerciseHistoryEntry,
  ExerciseHistoryResponse,
  ExerciseHistorySet,
} from '@elumia/api-client';
import { listExerciseHistory } from '@elumia/api-client';
import { type Href, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/features/theme/ThemeProvider';
import {
  formatDistance,
  formatDuration,
  formatWeight,
  type UnitSystem,
} from '@/features/workouts/units';
import { apiClient } from '@/lib/api';
import { parseApiError } from '@/lib/api-error';
import { Button } from '@/ui/primitives/Button';
import { EmptyState } from '@/ui/primitives/EmptyState';
import { LoadError } from '@/ui/primitives/LoadError';
import { Skeleton, SkeletonGroup } from '@/ui/primitives/Skeleton';
import { focusRing, NO_OUTLINE, useFocusVisible } from '@/ui/primitives/states';
import { LINE_WIDTH, RADIUS, SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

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

type HistoryResult = {
  data?: ExerciseHistoryResponse;
  error?: unknown;
  response?: { status: number };
};

const requestHistory = (
  exerciseId: string,
  query: { limit: number; offset: number },
): Promise<HistoryResult> =>
  listExerciseHistory({ client: apiClient, path: { exercise_id: exerciseId }, query });

export interface ExerciseHistorySectionProps {
  exerciseId: string;
  modality: 'strength' | 'cardio';
  unitSystem: UnitSystem;
  /** Incremented on screen focus / retry so pagination restarts from offset 0. */
  refreshToken: number;
  /** Replaces the API request. Keep it stable: a new function restarts the history. */
  loadHistory?: typeof requestHistory;
  /** Replaces the router push. */
  onNavigate?: (href: Href) => void;
}

export function ExerciseHistorySection({
  exerciseId,
  modality,
  unitSystem,
  refreshToken,
  loadHistory = requestHistory,
  onNavigate,
}: ExerciseHistorySectionProps) {
  const router = useRouter();
  const { palette } = useTheme().firstLight;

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
        const result = await loadHistory(exerciseId, { limit: PAGE_SIZE, offset });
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
    [exerciseId, loadHistory],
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

  const navigate = (href: Href) => (onNavigate ? onNavigate(href) : router.push(href));

  return (
    <View style={styles.section} testID="insights-history-section">
      <View style={styles.header}>
        <Text accessibilityRole="header" style={[TYPE_ROLES.heading, { color: palette.ink }]}>
          History
        </Text>
        {total != null ? (
          <Text
            testID="insights-history-total"
            style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}
          >
            {`${total} ${total === 1 ? 'session' : 'sessions'}`}
          </Text>
        ) : null}
      </View>

      <LoadError
        testID="insights-history-load-error"
        message={loadError?.offset === 0 ? loadError.message : null}
        onRetry={retry}
      />

      {entries === null ? (
        loadError ? null : (
          <SkeletonGroup
            testID="insights-history-loading"
            label="Loading exercise history"
            style={styles.section}
          >
            <Skeleton height={120} />
            <Skeleton height={120} />
          </SkeletonGroup>
        )
      ) : entries.length === 0 ? (
        <EmptyState
          testID="insights-history-empty"
          title="No sessions with this exercise yet"
          description="Log a workout with this exercise to see it here."
        />
      ) : (
        entries.map((entry) => (
          <SessionCard
            key={entry.session_id}
            entry={entry}
            modality={modality}
            unitSystem={unitSystem}
            onPress={() => navigate(`/(app)/workouts/${entry.session_id}` as Href)}
          />
        ))
      )}

      <LoadError
        testID="insights-history-more-error"
        message={loadError && loadError.offset > 0 ? loadError.message : null}
        onRetry={retry}
      />

      {entries && entries.length > 0 && hasMore ? (
        <Button
          testID="insights-history-load-more"
          variant="secondary"
          label="Load more"
          loading={loadingMore}
          disabled={refreshing}
          onPress={loadMore}
        />
      ) : null}
    </View>
  );
}

interface SessionCardProps {
  entry: ExerciseHistoryEntry;
  modality: 'strength' | 'cardio';
  unitSystem: UnitSystem;
  onPress: () => void;
}

function SessionCard({ entry, modality, unitSystem, onPress }: SessionCardProps) {
  const { palette, derived } = useTheme().firstLight;
  const { focusVisible, focusProps } = useFocusVisible();
  const dateLabel = formatShortDate(entry.performed_at);
  const secondary = [TYPE_ROLES.caption, { color: palette.inkSecondary }];

  return (
    <Pressable
      testID={`insights-history-card-${entry.session_id}`}
      accessibilityRole="button"
      // The label replaces the content for screen readers, so it names the record too.
      accessibilityLabel={`Open ${entry.session_title}, ${dateLabel}${
        entry.is_record_event ? ', personal record' : ''
      }`}
      onPress={onPress}
      {...focusProps}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: pressed ? derived.pressed : derived.glass,
          borderColor: derived.lineStrong,
        },
        focusVisible && focusRing(palette.ink),
      ]}
    >
      <View style={styles.header}>
        <Text style={[TYPE_ROLES.label, styles.fill, { color: palette.ink }]}>
          {entry.session_title}
        </Text>
        {entry.is_record_event ? (
          <Text
            testID={`insights-history-pr-${entry.session_id}`}
            style={[TYPE_ROLES.label, { color: palette.ink }]}
          >
            ★ Record
          </Text>
        ) : null}
      </View>
      <Text testID={`insights-history-date-${entry.session_id}`} style={secondary}>
        {dateLabel}
      </Text>

      {entry.sets.map((set, index) => (
        <View
          key={set.set_id}
          testID={`insights-history-set-${entry.session_id}-${index}`}
          style={styles.setRow}
        >
          <Text style={secondary}>{`Set ${set.set_number}`}</Text>
          <Text
            testID={`insights-history-set-value-${entry.session_id}-${index}`}
            style={[TYPE_ROLES.body, styles.fill, { color: palette.ink }]}
          >
            {formatSetValue(set, modality, unitSystem)}
          </Text>
          {set.rpe != null ? (
            <Text testID={`insights-history-set-rpe-${entry.session_id}-${index}`} style={secondary}>
              {`RPE ${set.rpe}`}
            </Text>
          ) : null}
          {set.is_best ? (
            <Text
              testID={`insights-history-best-${entry.session_id}-${index}`}
              style={[TYPE_ROLES.caption, { color: palette.ink }]}
            >
              Best
            </Text>
          ) : null}
        </View>
      ))}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: SPACING.md,
  },
  // Wraps at large text sizes instead of clipping.
  header: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  card: {
    padding: SPACING.lg,
    gap: SPACING.xs,
    borderRadius: RADIUS.card,
    borderWidth: LINE_WIDTH,
    ...NO_OUTLINE,
  },
  setRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: SPACING.md,
  },
  fill: {
    flexGrow: 1,
    flexShrink: 1,
  },
});
