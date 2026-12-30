// Trend of one exercise, loaded on its own: US-0008 AC-1, AC-9, and AC-11.
// Supports `until` and `compact` for embedding in session exercise cards (US-0043 AC-2, AC-3, AC-7).
import { type ExerciseHistoryResponse, listExerciseHistory } from '@elumia/api-client';
import { useCallback } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/features/theme/ThemeProvider';
import { buildExerciseTrend, TREND_SESSIONS } from '@/features/workouts/exercise-trend';
import type { UnitSystem } from '@/features/workouts/units';
import { apiClient } from '@/lib/api';
import { useFocusLoad } from '@/lib/useFocusLoad';
import { ExerciseTrend } from '@/ui/celestial/ExerciseTrend';
import { Button } from '@/ui/primitives/Button';
import { LoadError } from '@/ui/primitives/LoadError';
import { Skeleton, SkeletonGroup } from '@/ui/primitives/Skeleton';
import { SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

const LOAD_ERROR = 'Unable to load the exercise trend. Check your connection and try again.';
const SKELETON_HEIGHT = 120;
const COMPACT_SKELETON_HEIGHT = 96;

export type ExerciseHistoryQuery = {
  limit: number;
  offset: number;
  until?: string;
};

type HistoryResult = {
  data?: ExerciseHistoryResponse;
  error?: unknown;
  response?: { status: number };
};

// shortcut: Exercise Insights asks for the newest sessions twice (here and in its history),
// share one request if the page gets slow.
const requestHistory = (
  exerciseId: string,
  query: ExerciseHistoryQuery,
): Promise<HistoryResult> =>
  listExerciseHistory({ client: apiClient, path: { exercise_id: exerciseId }, query });

export interface ExerciseTrendSectionProps {
  /** Key the section by it, so data and selection never carry over between exercises. */
  exerciseId: string;
  name: string;
  modality: 'strength' | 'cardio';
  unitSystem: UnitSystem;
  heading?: string;
  /** Prefix of the parts: `-chart`, `-value`, `-date`, `-empty`, `-loading`, `-error`, and so on. */
  testID: string;
  /** ISO timestamp upper bound; shows the latest sessions up to and including this session. */
  until?: string;
  /** Tighter layout without a section heading, for embedding inside `SessionExerciseCard`. */
  compact?: boolean;
  /** Adds the `Open insights` button. */
  onOpen?: () => void;
  /** Replaces the API request. Keep it stable: a new function loads again. */
  loadHistory?: typeof requestHistory;
}

export function ExerciseTrendSection({
  exerciseId,
  name,
  modality,
  unitSystem,
  heading,
  testID,
  until,
  compact = false,
  onOpen,
  loadHistory = requestHistory,
}: ExerciseTrendSectionProps) {
  const { palette } = useTheme().firstLight;
  const trimmedUntil = until?.trim();
  const request = useCallback(
    () =>
      loadHistory(
        exerciseId,
        trimmedUntil
          ? { limit: TREND_SESSIONS, offset: 0, until: trimmedUntil }
          : { limit: TREND_SESSIONS, offset: 0 },
      ),
    [exerciseId, loadHistory, trimmedUntil],
  );
  const { data, loading, error, retry } = useFocusLoad(request, LOAD_ERROR);
  const trend = data ? buildExerciseTrend(data.items, { name, modality, unitSystem }) : null;
  const secondary = [TYPE_ROLES.caption, { color: palette.inkSecondary }];

  return (
    <View style={compact ? styles.compactSection : styles.section}>
      {heading && !compact ? (
        <Text accessibilityRole="header" style={[TYPE_ROLES.heading, { color: palette.ink }]}>
          {heading}
        </Text>
      ) : null}
      {trend?.summary ? <Text style={secondary}>{trend.summary}</Text> : null}

      <LoadError testID={`${testID}-error`} message={error} onRetry={retry} />

      {trend ? (
        <ExerciseTrend
          testID={testID}
          label={trend.chartLabel}
          margin={trend.margin}
          points={trend.points}
        />
      ) : loading ? (
        <SkeletonGroup testID={`${testID}-loading`} label="Loading exercise trend">
          <Skeleton height={compact ? COMPACT_SKELETON_HEIGHT : SKELETON_HEIGHT} />
        </SkeletonGroup>
      ) : null}

      {trend?.leftOutText ? (
        <Text testID={`${testID}-left-out`} style={secondary}>
          {trend.leftOutText}
        </Text>
      ) : null}

      {/* After a `401` there is nothing to show or to open. */}
      {!compact && onOpen && (data || loading || error) ? (
        <Button
          testID={`${testID}-open-button`}
          variant="secondary"
          label="Open insights"
          onPress={onOpen}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: SPACING.md,
  },
  compactSection: {
    gap: SPACING.sm,
  },
});
