// Weekly Briefing days (US-0031 AC-6, AC-7): seven moons, then the selected day with its links.
// The data comes by props; the section asks for nothing.
import type { BriefingDayResponse, WeeklyObservatoryBriefingResponse } from '@elumia/api-client';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { getActivityLabel, SAMSUNG_HEALTH_LABEL } from '@/features/health/activity-labels';
import { formatKcalValue, formatMacroGrams } from '@/features/nutrition/formatting';
import { DayPicker } from '@/features/observatory/DayPicker';
import { dayText, sleepText } from '@/features/observatory/week-text';
import { useTheme } from '@/features/theme/ThemeProvider';
import { formatDuration } from '@/features/workouts/units';
import { Icon } from '@/ui/primitives/Icon';
import { focusRing, NO_OUTLINE, useFocusVisible } from '@/ui/primitives/states';
import { LINE_WIDTH, MIN_TOUCH_TARGET, SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

/** The part of a briefing that the section reads. */
export type DaysData = Pick<WeeklyObservatoryBriefingResponse, 'days'> & {
  nutrition: Pick<WeeklyObservatoryBriefingResponse['nutrition'], 'targets_configured'>;
};

export interface DaysSectionProps {
  data: DaysData;
  onOpenWorkout: (workoutId: string) => void;
  onOpenExternalActivity: (recordId: string) => void;
  /** Offered only for a day without workouts. */
  onOpenHistory: () => void;
  onOpenDiary: (date: string) => void;
}

/** Sleep, HRV, and steps of a day; what is missing is left out. */
function recoveryText({
  sleep_minutes,
  hrv_ms,
  steps,
  steps_counted,
}: BriefingDayResponse['recovery']) {
  return [
    sleep_minutes !== null && sleepText(sleep_minutes),
    hrv_ms !== null && `HRV ${Math.round(hrv_ms)} ms`,
    steps !== null &&
      `${Math.round(steps).toLocaleString('en-US')} steps${steps_counted ? '' : ' (not counted yet)'}`,
  ]
    .filter(Boolean)
    .join(', ');
}

const withDuration = (parts: string[], seconds: number | null) =>
  seconds === null ? parts : [...parts, formatDuration(seconds)];

function workoutText({
  title,
  duration_seconds,
  pr_count,
}: BriefingDayResponse['workouts'][number]) {
  const parts = withDuration([title], duration_seconds);
  if (pr_count > 0) parts.push(`${pr_count} ${pr_count === 1 ? 'record' : 'records'}`);
  return parts.join(', ');
}

function DayLink({
  testID,
  label,
  name,
  onPress,
  first = false,
}: {
  testID: string;
  label: string;
  /** What screen readers hear; it ends with the date of the day. */
  name: string;
  onPress: () => void;
  /** Lines separate links, so the first one has none. */
  first?: boolean;
}) {
  const { palette, derived } = useTheme().firstLight;
  const { focusVisible, focusProps } = useFocusVisible();

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={name}
      onPress={onPress}
      {...focusProps}
      style={({ pressed }) => [
        styles.link,
        { borderTopColor: derived.line },
        first && styles.firstLink,
        pressed && { backgroundColor: derived.pressed },
        focusVisible && focusRing(palette.ink),
      ]}
    >
      <Text style={[TYPE_ROLES.body, styles.grow, { color: palette.ink }]}>{label}</Text>
      <Icon name="next" size={18} color={palette.inkSecondary} />
    </Pressable>
  );
}

export function DaysSection({
  data,
  onOpenWorkout,
  onOpenExternalActivity,
  onOpenHistory,
  onOpenDiary,
}: DaysSectionProps) {
  const { palette } = useTheme().firstLight;
  const ink = { color: palette.ink };
  const secondary = { color: palette.inkSecondary };
  // `null` follows today, or the last day of a past week.
  const [picked, setPicked] = useState<string | null>(null);

  // A day picked in a week that is gone is not found, so the default comes back.
  const day =
    data.days.find(({ date }) => date === picked) ??
    data.days.find(({ status }) => status === 'in_progress') ??
    data.days.at(-1);

  const renderDay = ({ date, status, workouts, ...selected }: BriefingDayResponse) => {
    const future = status === 'future';
    const spoken = dayText(date);
    const { consumed } = selected.nutrition;
    const totals = `${formatKcalValue(consumed.calories_kcal)} kcal, ${formatMacroGrams(consumed.protein_g)} protein`;
    const details = future
      ? ''
      : [workouts.length === 0 && 'Rest day.', recoveryText(selected.recovery)]
          .filter(Boolean)
          .join(' ');
    const mealsPending =
      status === 'in_progress' &&
      data.nutrition.targets_configured &&
      selected.nutrition_score === null;

    return (
      <View testID={`weekly-briefing-day-${date}`} style={styles.day}>
        <View aria-live="polite" style={styles.summary}>
          <View style={styles.title}>
            <Text style={[TYPE_ROLES.label, styles.grow, ink]}>
              {spoken}
              {status === 'in_progress' && (
                <Text style={[TYPE_ROLES.caption, secondary]}>, today</Text>
              )}
            </Text>
            <Text
              testID={`weekly-briefing-day-${date}-score`}
              style={
                future || selected.alignment_score === null
                  ? [TYPE_ROLES.caption, secondary]
                  : [TYPE_ROLES.value, ink]
              }
            >
              {future ? 'Not here yet' : (selected.alignment_score ?? 'No score')}
            </Text>
          </View>
          {details !== '' && (
            <Text
              testID={`weekly-briefing-day-${date}-recovery`}
              style={[TYPE_ROLES.caption, secondary]}
            >
              {details}
            </Text>
          )}
        </View>

        {!future && (
          <View>
            {workouts.map((workout, index) => {
              const label = workoutText(workout);
              return (
                <DayLink
                  key={workout.id}
                  first={index === 0}
                  testID={`weekly-briefing-workout-${workout.id}`}
                  label={label}
                  name={`Open workout ${label}, ${spoken}`}
                  onPress={() => onOpenWorkout(workout.id)}
                />
              );
            })}
            {workouts.length === 0 && (
              <DayLink
                first
                testID={`weekly-briefing-day-${date}-history`}
                label="Workout history"
                name={`Open workout history, ${spoken}`}
                onPress={onOpenHistory}
              />
            )}
            {selected.external_activities.map((activity) => {
              const label = withDuration(
                [SAMSUNG_HEALTH_LABEL, getActivityLabel(activity.activity_type)],
                activity.duration_seconds,
              ).join(', ');
              return (
                <DayLink
                  key={activity.record_id}
                  testID={`weekly-briefing-external-${activity.record_id}`}
                  label={label}
                  name={`Open ${label}, ${spoken}`}
                  onPress={() => onOpenExternalActivity(activity.record_id)}
                />
              );
            })}
            <DayLink
              testID={`weekly-briefing-day-${date}-diary`}
              label={`Diary, ${totals}`}
              name={`Open nutrition diary, ${totals}, ${spoken}`}
              onPress={() => onOpenDiary(date)}
            />
          </View>
        )}
        {mealsPending && <Text style={[TYPE_ROLES.caption, secondary]}>Meals not counted yet</Text>}
      </View>
    );
  };

  return (
    <View testID="weekly-briefing-days" style={styles.section}>
      <Text accessibilityRole="header" style={[TYPE_ROLES.heading, ink]}>
        Days
      </Text>
      <DayPicker
        testIDPrefix="weekly-briefing-moon"
        days={data.days}
        selectedDate={day?.date}
        onSelect={setPicked}
      />
      {day && renderDay(day)}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: SPACING.md,
  },
  day: {
    gap: SPACING.md,
  },
  summary: {
    gap: SPACING.xs,
  },
  // Wraps, so large text puts the score on a new line instead of cutting it.
  title: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    columnGap: SPACING.md,
  },
  grow: {
    flexGrow: 1,
    flexShrink: 1,
  },
  link: {
    minHeight: MIN_TOUCH_TARGET,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingVertical: SPACING.sm,
    borderTopWidth: LINE_WIDTH,
    ...NO_OUTLINE,
  },
  firstLink: {
    borderTopWidth: 0,
  },
});
