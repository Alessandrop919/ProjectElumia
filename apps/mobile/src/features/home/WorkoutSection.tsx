// Home workout section (US-0030 AC-6, AC-7): the next template, or the session done today.
// The data comes by props; the section asks for nothing.
import type { LastSessionSummary, WorkoutTemplateSummaryResponse } from '@elumia/api-client';
import { StyleSheet, Text, View } from 'react-native';

import { isToday, lastDoneText, pickNextTemplate } from '@/features/home/next-template';
import { useTheme } from '@/features/theme/ThemeProvider';
import { formatDistance, formatVolume, type UnitSystem } from '@/features/workouts/units';
import { SetStars } from '@/ui/celestial/SetStars';
import { Button } from '@/ui/primitives/Button';
import { LoadError } from '@/ui/primitives/LoadError';
import { Skeleton, SkeletonGroup } from '@/ui/primitives/Skeleton';
import { LINE_WIDTH, RADIUS, SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

const counted = (count: number, word: string) =>
  `${count.toLocaleString('en-US')} ${word}${count === 1 ? '' : 's'}`;

/** Sets, then volume or else distance, then records; what is zero is left out. */
function totalsOf(session: LastSessionSummary, unitSystem: UnitSystem) {
  const { set_count, total_volume_kg, total_distance_km, pr_count } = session;
  return [
    counted(set_count, 'set'),
    total_volume_kg > 0
      ? formatVolume(total_volume_kg, unitSystem)
      : total_distance_km > 0 && formatDistance(total_distance_km, unitSystem),
    pr_count > 0 && counted(pr_count, 'record'),
  ]
    .filter(Boolean)
    .join(', ');
}

export interface WorkoutSectionProps {
  /** The templates, or `null` before their first load. */
  templates: WorkoutTemplateSummaryResponse[] | null;
  /** The weekly summary, or `null` before its first load. Only its last session is read. */
  summary: { last_session: LastSessionSummary | null } | null;
  /** A first load of the templates or of the summary is still running. */
  loading: boolean;
  /** Shown above the data when there is some. */
  error: string | null;
  retry: () => void;
  now: Date;
  /** `profiles.timezone`. */
  timeZone: string | null | undefined;
  unitSystem: UnitSystem;
  onStart: (templateId: string) => void;
  onOpenSession: (sessionId: string) => void;
  onLogWorkout: () => void;
}

export function WorkoutSection({
  templates,
  summary,
  loading,
  error,
  retry,
  now,
  timeZone,
  unitSystem,
  onStart,
  onOpenSession,
  onLogWorkout,
}: WorkoutSectionProps) {
  const { palette, derived } = useTheme().firstLight;
  const ink = { color: palette.ink };
  const secondary = { color: palette.inkSecondary };

  const last = summary?.last_session;
  const done = last && isToday(last.performed_at, now, timeZone) ? last : null;
  // A proposal waits for the summary, so it does not turn into "Done today" under the thumb.
  // A summary that failed does not hold it back.
  const waiting = !done && loading && (templates === null || summary === null);
  const ready = !done && !waiting && templates !== null;
  const next = ready ? pickNextTemplate(templates) : null;
  const title = done ? 'Done today' : next ? 'Next in your rotation' : 'Workout';

  return (
    <View
      testID="home-workout-section"
      style={[styles.section, { backgroundColor: derived.glass, borderColor: derived.line }]}
    >
      <Text accessibilityRole="header" style={[TYPE_ROLES.caption, secondary]}>
        {title}
      </Text>
      <LoadError testID="home-workout-error" message={error} onRetry={retry} />
      {done ? (
        <>
          <Text style={[TYPE_ROLES.title, ink]}>{done.title}</Text>
          <Text testID="home-workout-totals" style={[TYPE_ROLES.caption, secondary]}>
            {totalsOf(done, unitSystem)}
          </Text>
          <Button
            testID="home-workout-open-button"
            variant="secondary"
            label="Open session"
            accessibilityLabel={`Open session ${done.title}`}
            onPress={() => onOpenSession(done.id)}
          />
        </>
      ) : next ? (
        <>
          <Text style={[TYPE_ROLES.title, ink]}>{next.name}</Text>
          <Text style={[TYPE_ROLES.caption, secondary]}>
            {next.exercises.map(({ exercise_name }) => exercise_name).join(', ')}
          </Text>
          <Text testID="home-workout-meta" style={[TYPE_ROLES.caption, secondary]}>
            {`${counted(next.set_count, 'set')} · ${lastDoneText(next.last_used_at, now, timeZone)}`}
          </Text>
          {/* Before the start there is only the number of sets, so the stars are level. */}
          <SetStars
            testID="home-workout-stars"
            groups={next.exercises.map(({ set_count }) =>
              Array.from({ length: set_count }, () => ({ done: false })),
            )}
          />
          <Button
            testID="home-workout-start-button"
            size="lg"
            label="Start workout"
            onPress={() => onStart(next.id)}
          />
        </>
      ) : ready ? (
        <Button testID="home-log-workout-button" label="Log workout" onPress={onLogWorkout} />
      ) : waiting ? (
        <SkeletonGroup
          testID="home-workout-loading"
          label="Loading your workout"
          style={styles.skeleton}
        >
          <Skeleton width="60%" height={33} />
          <Skeleton height={64} />
          <Skeleton height={52} radius="pill" />
        </SkeletonGroup>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: SPACING.md,
    padding: SPACING.xl,
    borderWidth: LINE_WIDTH,
    borderRadius: RADIUS.card,
  },
  skeleton: {
    gap: SPACING.md,
  },
});
