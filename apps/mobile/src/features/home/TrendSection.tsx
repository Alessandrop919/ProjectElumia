// Home trend section (US-0008 AC-8, AC-9): the exercise found in the most of the latest sessions.
// The sessions come by props; the history of the exercise is loaded by its own section.
import type { WorkoutSessionSummaryResponse } from '@elumia/api-client';
import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/features/theme/ThemeProvider';
import { pickHomeExercise } from '@/features/workouts/exercise-trend';
import { ExerciseTrendSection } from '@/features/workouts/ExerciseTrendSection';
import type { UnitSystem } from '@/features/workouts/units';
import { LoadError } from '@/ui/primitives/LoadError';
import { Skeleton, SkeletonGroup } from '@/ui/primitives/Skeleton';
import { SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

export interface TrendSectionProps {
  /** The latest sessions, newest first, or `null` before their first load. */
  sessions: WorkoutSessionSummaryResponse[] | null;
  loading: boolean;
  /** Shown above the data when there is some. */
  error: string | null;
  retry: () => void;
  unitSystem: UnitSystem;
  onOpen: (exerciseId: string) => void;
}

export function TrendSection({
  sessions,
  loading,
  error,
  retry,
  unitSystem,
  onOpen,
}: TrendSectionProps) {
  const { palette } = useTheme().firstLight;
  const exercise = sessions ? pickHomeExercise(sessions) : null;

  return (
    <View testID="home-trend-section" style={styles.section}>
      {/* With an exercise, its own section has the heading. */}
      {exercise ? null : (
        <Text accessibilityRole="header" style={[TYPE_ROLES.heading, { color: palette.ink }]}>
          Exercise trend
        </Text>
      )}
      <LoadError testID="home-trend-list-error" message={error} onRetry={retry} />
      {exercise ? (
        // Keyed: the history of one exercise is never drawn under the name of another.
        <ExerciseTrendSection
          key={exercise.exerciseId}
          exerciseId={exercise.exerciseId}
          name={exercise.name}
          modality={exercise.modality}
          unitSystem={unitSystem}
          heading={exercise.name}
          testID="home-trend"
          onOpen={() => onOpen(exercise.exerciseId)}
        />
      ) : sessions ? (
        <Text
          testID="home-trend-empty"
          style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}
        >
          Log a workout to see your trend here
        </Text>
      ) : loading ? (
        <SkeletonGroup testID="home-trend-loading" label="Loading exercise trend">
          <Skeleton height={120} />
        </SkeletonGroup>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: SPACING.md,
  },
});
