// Home workout section (US-0030 AC-6, AC-7, US-0044 AC-4): on today, the next template or the
// session done today; on a past day, the workouts of that day from the weekly briefing.
// The data comes by props; the section asks for nothing.
import type {
  BriefingDayWorkoutResponse,
  LastSessionSummary,
  WorkoutTemplateSummaryResponse,
} from '@elumia/api-client';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { isToday, lastDoneText, pickNextTemplate } from '@/features/home/next-template';
import { useTheme } from '@/features/theme/ThemeProvider';
import { MetricLine, type MetricPart } from '@/features/workouts/SessionOverview';
import {
  formatDistance,
  formatDuration,
  formatVolume,
  type UnitSystem,
} from '@/features/workouts/units';
import { SetStars } from '@/ui/celestial/SetStars';
import { EmptyFigure } from '@/ui/figures/EmptyFigure';
import { Button } from '@/ui/primitives/Button';
import { Icon } from '@/ui/primitives/Icon';
import { LoadError } from '@/ui/primitives/LoadError';
import { Skeleton, SkeletonGroup } from '@/ui/primitives/Skeleton';
import { focusRing, NO_OUTLINE, useFocusVisible } from '@/ui/primitives/states';
import { LINE_WIDTH, MIN_TOUCH_TARGET, RADIUS, SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

// DESIGN_SYSTEM.md Section 7.1: showcase figures are 56 to 96.
const EMPTY_FIGURE_SIZE = 96;

const counted = (count: number, word: string) =>
  `${count.toLocaleString('en-US')} ${word}${count === 1 ? '' : 's'}`;

/** Sets, then volume or else distance, then records; what is zero is left out. */
function totalsOf(session: LastSessionSummary, unitSystem: UnitSystem): MetricPart[] {
  const { set_count, total_volume_kg, total_distance_km, pr_count } = session;
  const parts: MetricPart[] = [{ text: counted(set_count, 'set') }];
  if (total_volume_kg > 0) {
    parts.push({ icon: 'volume', text: formatVolume(total_volume_kg, unitSystem) });
  } else if (total_distance_km > 0) {
    parts.push({ icon: 'distance', text: formatDistance(total_distance_km, unitSystem) });
  }
  if (pr_count > 0) parts.push({ text: counted(pr_count, 'record') });
  return parts;
}

export interface WorkoutSectionProps {
  /** The templates, or `null` before their first load. */
  templates: WorkoutTemplateSummaryResponse[] | null;
  /** The weekly summary, or `null` before its first load. Only its last session is read. */
  summary: { last_session: LastSessionSummary | null } | null;
  /** A first load of the templates, summary, or past-day briefing is still running. */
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
  /** True when viewing a past day rather than today; defaults to `false`. */
  isPastDay?: boolean;
  /** Workouts from the briefing for the chosen past day, or `null` before the briefing loads. */
  dayWorkouts?: BriefingDayWorkoutResponse[] | null;
}

function PastWorkoutRow({
  workout,
  first,
  onPress,
}: {
  workout: BriefingDayWorkoutResponse;
  first: boolean;
  onPress: () => void;
}) {
  const { palette, derived } = useTheme().firstLight;
  const { focusVisible, focusProps } = useFocusVisible();
  const parts: MetricPart[] = [];
  if (workout.duration_seconds !== null) {
    parts.push({ icon: 'duration', text: formatDuration(workout.duration_seconds) });
  }
  if (workout.pr_count > 0) parts.push({ text: counted(workout.pr_count, 'record') });
  const details = parts.map(({ text }) => text).join(', ');

  return (
    <Pressable
      testID={`home-workout-session-${workout.id}`}
      accessibilityRole="button"
      accessibilityLabel={`Open session ${workout.title}${details ? `, ${details}` : ''}`}
      onPress={onPress}
      {...focusProps}
      style={({ pressed }) => [
        styles.pastRow,
        { borderTopColor: derived.line },
        first && styles.firstPastRow,
        pressed && { backgroundColor: derived.pressed },
        focusVisible && focusRing(palette.ink),
      ]}
    >
      <View style={styles.pastInfo}>
        <Text style={[TYPE_ROLES.label, { color: palette.ink }]}>{workout.title}</Text>
        {parts.length > 0 && (
          <MetricLine
            parts={parts}
            style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}
          />
        )}
      </View>
      <Icon name="next" size={18} color={palette.inkSecondary} />
    </Pressable>
  );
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
  isPastDay = false,
  dayWorkouts,
}: WorkoutSectionProps) {
  const { palette, derived } = useTheme().firstLight;
  const ink = { color: palette.ink };
  const secondary = { color: palette.inkSecondary };

  const pastWorkouts = isPastDay ? (dayWorkouts ?? null) : null;
  const last = isPastDay ? null : summary?.last_session;
  const done = last && isToday(last.performed_at, now, timeZone) ? last : null;
  // A proposal waits for the summary, so it does not turn into "Done today" under the thumb.
  // A summary that failed does not hold it back.
  const waiting = isPastDay
    ? loading && pastWorkouts === null
    : !done && loading && (templates === null || summary === null);
  const ready = !isPastDay && !done && !waiting && templates !== null;
  const next = ready ? pickNextTemplate(templates) : null;
  const title = isPastDay
    ? 'Workouts'
    : done
      ? 'Done today'
      : next
        ? 'Next in your rotation'
        : 'Workout';

  return (
    <View
      testID="home-workout-section"
      style={[styles.section, { backgroundColor: derived.glass, borderColor: derived.line }]}
    >
      <Text accessibilityRole="header" style={[TYPE_ROLES.caption, secondary]}>
        {title}
      </Text>
      <LoadError testID="home-workout-error" message={error} onRetry={retry} />
      {isPastDay ? (
        pastWorkouts ? (
          pastWorkouts.length > 0 ? (
            <View>
              {pastWorkouts.map((workout, index) => (
                <PastWorkoutRow
                  key={workout.id}
                  workout={workout}
                  first={index === 0}
                  onPress={() => onOpenSession(workout.id)}
                />
              ))}
            </View>
          ) : (
            <View style={styles.emptyDay}>
              <EmptyFigure
                testID="home-workout-empty-figure"
                kind="workouts"
                size={EMPTY_FIGURE_SIZE}
              />
              <Text testID="home-workout-empty" style={[TYPE_ROLES.caption, secondary]}>
                No workouts on this day
              </Text>
            </View>
          )
        ) : waiting ? (
          <SkeletonGroup
            testID="home-workout-loading"
            label="Loading workouts"
            style={styles.skeleton}
          >
            <Skeleton width="60%" height={24} />
            <Skeleton height={44} />
          </SkeletonGroup>
        ) : null
      ) : done ? (
        <>
          <Text style={[TYPE_ROLES.title, ink]}>{done.title}</Text>
          <View testID="home-workout-totals">
            <MetricLine
              parts={totalsOf(done, unitSystem)}
              style={[TYPE_ROLES.caption, secondary]}
            />
          </View>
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
  emptyDay: {
    alignItems: 'center',
    gap: SPACING.sm,
  },
  pastRow: {
    minHeight: MIN_TOUCH_TARGET,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingVertical: SPACING.sm,
    borderTopWidth: LINE_WIDTH,
    borderRadius: RADIUS.control,
    ...NO_OUTLINE,
  },
  firstPastRow: {
    borderTopWidth: 0,
  },
  pastInfo: {
    flexGrow: 1,
    flexShrink: 1,
    gap: SPACING.xs,
  },
});
