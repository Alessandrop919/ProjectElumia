// Home week section (US-0030 AC-8, AC-9, US-0044 AC-5): the alignment by day, and the training totals.
// The data of its two requests comes by props; the section asks for nothing.
import type {
  BriefingDayResponse,
  LastSessionSummary,
  WeeklyObservatoryBriefingResponse,
  WorkoutSummaryResponse,
} from '@elumia/api-client';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { getLocalIsoDate, isValidIsoDate, stepIsoDate } from '@/features/nutrition/formatting';
import { DayPicker } from '@/features/observatory/DayPicker';
import { changeText, sleepText, weekdayOf, weekText } from '@/features/observatory/week-text';
import { useTheme } from '@/features/theme/ThemeProvider';
import {
  MetricIcon,
  type MetricIconName,
  MetricLine,
  type MetricPart,
} from '@/features/workouts/SessionOverview';
import { formatDistance, formatVolume, type UnitSystem } from '@/features/workouts/units';
import { Button } from '@/ui/primitives/Button';
import { LoadError } from '@/ui/primitives/LoadError';
import { Skeleton, SkeletonGroup } from '@/ui/primitives/Skeleton';
import { focusRing, NO_OUTLINE, useFocusVisible } from '@/ui/primitives/states';
import { LINE_WIDTH, MIN_TOUCH_TARGET, RADIUS, SPACING } from '@/ui/tokens';
import { GEOLOGICA, TYPE_ROLES } from '@/ui/tokens/typography';

/** Returns the ISO Monday (`YYYY-MM-DD`) of the Monday–Sunday week containing `isoDate`. */
export function weekStartOf(isoDate: string): string {
  const day = new Date(`${isoDate}T00:00:00Z`).getUTCDay();
  return stepIsoDate(isoDate, -((day + 6) % 7));
}

/** The part of a briefing day that the section reads. */
export type WeekDay = Pick<BriefingDayResponse, 'date' | 'status' | 'alignment_score'> & {
  workouts: Pick<BriefingDayResponse['workouts'][number], 'title'>[];
  nutrition: {
    entry_count: number;
    consumed: Pick<BriefingDayResponse['nutrition']['consumed'], 'calories_kcal'>;
  };
  recovery: Pick<BriefingDayResponse['recovery'], 'sleep_minutes'>;
};

export type WeekBriefing = Pick<
  WeeklyObservatoryBriefingResponse,
  'alignment_score' | 'delta_vs_previous_week'
> &
  Partial<
    Pick<
      WeeklyObservatoryBriefingResponse,
      'week_start_date' | 'week_end_date' | 'is_current_week'
    >
  > & { days: WeekDay[] };

export type WeekSummary = Pick<
  WorkoutSummaryResponse,
  | 'sessions_count'
  | 'total_volume_kg'
  | 'total_distance_km'
  | 'weekly_streak_weeks'
  | 'pr_count_this_week'
  | 'last_session'
>;

/** The state of one request, as `useFocusLoad` gives it. */
export interface WeekRequest<T> {
  /** `null` before the first load. */
  data: T | null;
  loading: boolean;
  /** Shown above the data when there is some. */
  error: string | null;
  retry: () => void;
}

export interface WeekSectionProps {
  briefing: WeekRequest<WeekBriefing>;
  summary: WeekRequest<WeekSummary>;
  /** `profiles.unit_system`. */
  unitSystem: UnitSystem;
  onOpenBriefing: () => void;
  onOpenSession: (sessionId: string) => void;
  /** Chosen calendar date (`YYYY-MM-DD`), or `null` / omitted when showing today. */
  selectedDate?: string | null;
  /** Today's calendar date (`YYYY-MM-DD`) in `profiles.timezone`; defaults to local today. */
  today?: string;
}

/** Score, workouts, calories, and sleep of a day; what is missing is left out. */
function noteOf(day: WeekDay) {
  if (day.status === 'future') return 'Not here yet';
  const { alignment_score: score, nutrition, recovery } = day;
  const details = [
    ...day.workouts.map(({ title }) => title),
    nutrition.entry_count > 0 &&
      `${Math.round(nutrition.consumed.calories_kcal).toLocaleString('en-US')} kcal${
        day.status === 'in_progress' ? ' so far' : ''
      }`,
    recovery.sleep_minutes !== null && sleepText(recovery.sleep_minutes),
  ]
    .filter(Boolean)
    .join(', ');
  if (score === null) return details || 'No score';
  return details ? `${score}. ${details}` : String(score);
}

/** Volume, or else distance; `null` when the session has neither. */
function amountOf(session: LastSessionSummary, unitSystem: UnitSystem): MetricPart | null {
  if (session.total_volume_kg > 0) {
    return { icon: 'volume', text: formatVolume(session.total_volume_kg, unitSystem) };
  }
  if (session.total_distance_km > 0) {
    return { icon: 'distance', text: formatDistance(session.total_distance_km, unitSystem) };
  }
  return null;
}

export function WeekSection({
  briefing,
  summary,
  unitSystem,
  onOpenBriefing,
  onOpenSession,
  selectedDate,
  today: todayDate,
}: WeekSectionProps) {
  const { palette, derived } = useTheme().firstLight;
  const ink = { color: palette.ink };
  const secondary = { color: palette.inkSecondary };
  const { focusVisible: lastFocused, focusProps: lastFocusProps } = useFocusVisible();
  // `null` follows the chosen day (or today when none is chosen).
  const [picked, setPicked] = useState<string | null>(null);
  const [prevSelectedDate, setPrevSelectedDate] = useState<string | null | undefined>(selectedDate);
  if (selectedDate !== prevSelectedDate) {
    setPrevSelectedDate(selectedDate);
    setPicked(null);
  }

  const safeToday = todayDate && isValidIsoDate(todayDate) ? todayDate : getLocalIsoDate();
  const thisYear = Number(safeToday.slice(0, 4));
  const currentWeekMonday = weekStartOf(safeToday);
  const selectedWeekMonday =
    selectedDate && isValidIsoDate(selectedDate) ? weekStartOf(selectedDate) : null;

  const week = briefing.data;
  const isPastWeek =
    week?.is_current_week === false ||
    (selectedWeekMonday !== null && selectedWeekMonday < currentWeekMonday);
  const weekStart = week?.week_start_date ?? week?.days?.[0]?.date ?? selectedWeekMonday;
  const weekEnd =
    week?.week_end_date ??
    week?.days?.at(-1)?.date ??
    (weekStart ? stepIsoDate(weekStart, 6) : null);
  const heading = isPastWeek
    ? weekStart && weekEnd
      ? weekText(weekStart, weekEnd, thisYear)
      : 'Week'
    : 'This week';

  const todayDay = week?.days?.find(({ status }) => status === 'in_progress');
  const defaultDay =
    (selectedDate ? week?.days?.find(({ date }) => date === selectedDate) : undefined) ??
    todayDay ??
    week?.days?.at(-1);
  // A day picked in a week that is gone falls back to the default day.
  const selected = week?.days?.find(({ date }) => date === picked) ?? defaultDay;

  const totals = summary.data;
  // A total with an icon shows it in place of its name.
  const stats: [testID: string, name: string, value: string, icon?: MetricIconName][] = totals
    ? [
        ['home-weekly-sessions', 'Sessions', String(totals.sessions_count)],
        [
          'home-weekly-volume',
          'Volume',
          formatVolume(totals.total_volume_kg, unitSystem),
          'volume',
        ],
        [
          'home-weekly-distance',
          'Distance',
          formatDistance(totals.total_distance_km, unitSystem),
          'distance',
        ],
        ['home-weekly-streak-tag', 'Weeks in a row', String(totals.weekly_streak_weeks)],
      ]
    : [];
  if (totals && totals.pr_count_this_week > 0) {
    stats.push(['home-weekly-pr-tag', 'Records', String(totals.pr_count_this_week)]);
  }
  const last = totals?.last_session;
  const lastAmount = last ? amountOf(last, unitSystem) : null;

  return (
    <View testID="home-week-section" style={styles.section}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={[TYPE_ROLES.heading, ink]}>
          {heading}
        </Text>
        {week && week.alignment_score !== null && (
          <Text testID="home-week-score" style={[TYPE_ROLES.heading, ink]}>
            {week.alignment_score}
            <Text style={[TYPE_ROLES.caption, secondary]}>
              {' alignment'}
              {week.delta_vs_previous_week !== null && (
                <Text testID="home-alignment-change-tag">
                  {`, ${changeText(week.delta_vs_previous_week)}`}
                </Text>
              )}
            </Text>
          </Text>
        )}
      </View>

      <View testID="home-alignment-card" style={styles.block}>
        <LoadError
          testID="home-alignment-error"
          message={briefing.error}
          onRetry={briefing.retry}
        />
        {week ? (
          <>
            <DayPicker
              testIDPrefix="home-week-day"
              days={week.days}
              selectedDate={selected?.date}
              onSelect={(date) => setPicked(date === defaultDay?.date ? null : date)}
            />
            {selected && (
              <Text
                testID="home-week-day-note"
                aria-live="polite"
                style={[TYPE_ROLES.caption, secondary]}
              >
                <Text style={[styles.selectedLetter, ink]}>
                  {selected === todayDay ? 'Today' : weekdayOf(selected.date)}
                </Text>
                {` ${noteOf(selected)}`}
              </Text>
            )}
            {week.alignment_score === null && (
              <Text testID="home-alignment-empty" style={[TYPE_ROLES.caption, secondary]}>
                {isPastWeek
                  ? 'No data for this week'
                  : 'No data for this week yet. Log a workout or a meal to start the score.'}
              </Text>
            )}
          </>
        ) : briefing.loading ? (
          <SkeletonGroup
            testID="home-alignment-loading"
            label="Loading your weekly alignment"
            style={styles.block}
          >
            <Skeleton height={64} />
            <Skeleton width="70%" height={20} />
          </SkeletonGroup>
        ) : null}
        {/* The briefing screen loads its own data, so the way into it stays. */}
        <Button
          testID="home-alignment-open-button"
          variant="secondary"
          label="Open weekly briefing"
          onPress={onOpenBriefing}
          style={styles.action}
        />
      </View>

      <View testID="home-weekly-summary-card" style={styles.block}>
        <LoadError testID="home-weekly-error" message={summary.error} onRetry={summary.retry} />
        {totals ? (
          <>
            <View style={[styles.stats, { borderTopColor: derived.line }]}>
              {stats.map(([testID, name, value, icon]) => (
                <View key={testID} accessible aria-label={`${name}, ${value}`} style={styles.stat}>
                  {icon ? (
                    <View style={styles.statIcon}>
                      <MetricIcon name={icon} />
                    </View>
                  ) : (
                    <Text style={[TYPE_ROLES.caption, secondary]}>{name}</Text>
                  )}
                  <Text testID={testID} style={[TYPE_ROLES.value, ink]}>
                    {value}
                  </Text>
                </View>
              ))}
            </View>
            {last && (
              <Pressable
                testID="home-weekly-last-button"
                {...lastFocusProps}
                accessibilityRole="button"
                accessibilityLabel={`Open last session ${last.title}${
                  lastAmount ? `, ${lastAmount.text}` : ''
                }`}
                onPress={() => onOpenSession(last.id)}
                style={({ pressed }) => [
                  styles.last,
                  { borderColor: derived.line },
                  pressed && { backgroundColor: derived.pressed },
                  lastFocused && focusRing(palette.ink),
                ]}
              >
                <Text style={[TYPE_ROLES.caption, secondary]}>Last session</Text>
                <Text style={[TYPE_ROLES.label, ink]}>{last.title}</Text>
                {lastAmount && (
                  <MetricLine parts={[lastAmount]} style={[TYPE_ROLES.caption, secondary]} />
                )}
              </Pressable>
            )}
          </>
        ) : summary.loading ? (
          <SkeletonGroup
            testID="home-weekly-loading"
            label="Loading your training totals"
            style={styles.block}
          >
            <Skeleton height={48} />
            <Skeleton height={64} />
          </SkeletonGroup>
        ) : null}
      </View>
    </View>
  );
}

// Below this, a total goes to the next line, so large text keeps its words whole.
const STAT_WIDTH = 96;

const styles = StyleSheet.create({
  section: {
    gap: SPACING.lg,
  },
  header: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    columnGap: SPACING.md,
  },
  block: {
    gap: SPACING.md,
  },
  selectedLetter: {
    fontFamily: GEOLOGICA.medium,
  },
  action: {
    alignSelf: 'flex-start',
  },
  stats: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.lg,
    paddingTop: SPACING.lg,
    borderTopWidth: LINE_WIDTH,
  },
  stat: {
    flexGrow: 1,
    flexBasis: STAT_WIDTH,
  },
  // As tall as a caption, so the values of all totals stay level.
  statIcon: {
    height: TYPE_ROLES.caption.lineHeight,
    justifyContent: 'center',
    alignItems: 'flex-start',
  },
  last: {
    minHeight: MIN_TOUCH_TARGET,
    padding: SPACING.md,
    borderWidth: LINE_WIDTH,
    borderRadius: RADIUS.control,
    ...NO_OUTLINE,
  },
});
