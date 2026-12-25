// Home week section (US-0030 AC-8, AC-9): the alignment by day, and the training totals.
// The data of its two requests comes by props; the section asks for nothing.
import type {
  BriefingDayResponse,
  LastSessionSummary,
  WeeklyObservatoryBriefingResponse,
  WorkoutSummaryResponse,
} from '@elumia/api-client';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/features/theme/ThemeProvider';
import { formatDistance, formatVolume, type UnitSystem } from '@/features/workouts/units';
import { MoonPhase } from '@/ui/celestial/MoonPhase';
import { Button } from '@/ui/primitives/Button';
import { LoadError } from '@/ui/primitives/LoadError';
import { Skeleton, SkeletonGroup } from '@/ui/primitives/Skeleton';
import { focusRing, NO_OUTLINE, useFocusVisible } from '@/ui/primitives/states';
import { LINE_WIDTH, MIN_TOUCH_TARGET, RADIUS, SPACING } from '@/ui/tokens';
import { GEOLOGICA, TYPE_ROLES } from '@/ui/tokens/typography';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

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
}

/** `date` is `YYYY-MM-DD`, so it is read as UTC and no time zone can move it. */
const weekdayOf = (date: string) => WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()];

function changeText(delta: number) {
  if (delta === 0) return 'no change';
  return delta > 0 ? `up ${delta}` : `down ${-delta}`;
}

/** Score, workouts, calories, and sleep of a day; what is missing is left out. */
function noteOf(day: WeekDay) {
  if (day.status === 'future') return 'Not here yet';
  const { alignment_score: score, nutrition, recovery } = day;
  const sleep = recovery.sleep_minutes === null ? null : Math.round(recovery.sleep_minutes);
  const details = [
    ...day.workouts.map(({ title }) => title),
    nutrition.entry_count > 0 &&
      `${Math.round(nutrition.consumed.calories_kcal).toLocaleString('en-US')} kcal${
        day.status === 'in_progress' ? ' so far' : ''
      }`,
    sleep !== null && `${Math.floor(sleep / 60)}h ${String(sleep % 60).padStart(2, '0')}m sleep`,
  ]
    .filter(Boolean)
    .join(', ');
  if (score === null) return details || 'No score';
  return details ? `${score}. ${details}` : String(score);
}

/** Volume, or else distance; `null` when the session has neither. */
function amountOf(session: LastSessionSummary, unitSystem: UnitSystem) {
  if (session.total_volume_kg > 0) return formatVolume(session.total_volume_kg, unitSystem);
  if (session.total_distance_km > 0) {
    return formatDistance(session.total_distance_km, unitSystem);
  }
  return null;
}

function DayMoon({
  day,
  selected,
  onPress,
}: {
  day: WeekDay;
  selected: boolean;
  onPress: () => void;
}) {
  const { palette, derived } = useTheme().firstLight;
  const { focusVisible, focusProps } = useFocusVisible();
  const name = weekdayOf(day.date);
  const today = day.status === 'in_progress';
  const future = day.status === 'future';
  const score = day.alignment_score === null ? 'no score' : `score ${day.alignment_score} out of 100`;
  const label = `${name}, ${future ? 'not here yet' : `${today ? 'today, ' : ''}${score}`}`;

  return (
    <Pressable
      testID={`home-week-day-${day.date}`}
      accessibilityRole="button"
      accessibilityLabel={label}
      // A toggle button on the web; native has no "pressed" state.
      {...(Platform.OS === 'web' ? { 'aria-pressed': selected } : { 'aria-selected': selected })}
      onPress={onPress}
      {...focusProps}
      style={({ pressed }) => [
        styles.day,
        // The frame marks the selected day, so it does not depend on color.
        { borderColor: selected ? derived.lineStrong : 'transparent' },
        selected && { backgroundColor: derived.glass },
        pressed && { backgroundColor: derived.pressed },
        focusVisible && focusRing(palette.ink),
      ]}
    >
      <MoonPhase
        score={day.alignment_score}
        day={future ? 'future' : today ? 'today' : 'past'}
      />
      <Text
        style={[
          TYPE_ROLES.caption,
          selected
            ? [styles.selectedLetter, { color: palette.ink }]
            : { color: palette.inkSecondary },
        ]}
      >
        {name[0]}
      </Text>
    </Pressable>
  );
}

export function WeekSection({
  briefing,
  summary,
  unitSystem,
  onOpenBriefing,
  onOpenSession,
}: WeekSectionProps) {
  const { palette, derived } = useTheme().firstLight;
  const ink = { color: palette.ink };
  const secondary = { color: palette.inkSecondary };
  const { focusVisible: lastFocused, focusProps: lastFocusProps } = useFocusVisible();
  // `null` follows today.
  const [picked, setPicked] = useState<string | null>(null);

  const week = briefing.data;
  const today = week?.days.find(({ status }) => status === 'in_progress');
  // A day picked in a week that is gone falls back to today.
  const selected = week?.days.find(({ date }) => date === picked) ?? today ?? week?.days.at(-1);

  const totals = summary.data;
  const stats = totals
    ? [
        ['home-weekly-sessions', 'Sessions', String(totals.sessions_count)],
        ['home-weekly-volume', 'Volume', formatVolume(totals.total_volume_kg, unitSystem)],
        ['home-weekly-distance', 'Distance', formatDistance(totals.total_distance_km, unitSystem)],
        ['home-weekly-streak-tag', 'Weeks in a row', String(totals.weekly_streak_weeks)],
        ...(totals.pr_count_this_week > 0
          ? [['home-weekly-pr-tag', 'Records', String(totals.pr_count_this_week)]]
          : []),
      ]
    : [];
  const last = totals?.last_session;
  const lastAmount = last ? amountOf(last, unitSystem) : null;

  return (
    <View testID="home-week-section" style={styles.section}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={[TYPE_ROLES.heading, ink]}>
          This week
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
            <View role="group" aria-label="Alignment by day" style={styles.days}>
              {week.days.map((day) => (
                <DayMoon
                  key={day.date}
                  day={day}
                  selected={day === selected}
                  onPress={() => setPicked(day === today ? null : day.date)}
                />
              ))}
            </View>
            {selected && (
              <Text
                testID="home-week-day-note"
                aria-live="polite"
                style={[TYPE_ROLES.caption, secondary]}
              >
                <Text style={[styles.selectedLetter, ink]}>
                  {selected === today ? 'Today' : weekdayOf(selected.date)}
                </Text>
                {` ${noteOf(selected)}`}
              </Text>
            )}
            {week.alignment_score === null && (
              <Text testID="home-alignment-empty" style={[TYPE_ROLES.caption, secondary]}>
                No data for this week yet. Log a workout or a meal to start the score.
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
              {stats.map(([testID, name, value]) => (
                <View key={testID} accessible aria-label={`${name}, ${value}`} style={styles.stat}>
                  <Text style={[TYPE_ROLES.caption, secondary]}>{name}</Text>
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
                  lastAmount ? `, ${lastAmount}` : ''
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
                {lastAmount && <Text style={[TYPE_ROLES.caption, secondary]}>{lastAmount}</Text>}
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
  // Seven targets of 44 fit a 390px screen; a narrower one wraps them.
  days: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  day: {
    flexGrow: 1,
    flexBasis: MIN_TOUCH_TARGET,
    minWidth: MIN_TOUCH_TARGET,
    minHeight: MIN_TOUCH_TARGET,
    alignItems: 'center',
    gap: SPACING.xs,
    paddingVertical: SPACING.sm,
    borderWidth: LINE_WIDTH,
    borderRadius: RADIUS.control,
    ...NO_OUTLINE,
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
  last: {
    minHeight: MIN_TOUCH_TARGET,
    padding: SPACING.md,
    borderWidth: LINE_WIDTH,
    borderRadius: RADIUS.control,
    ...NO_OUTLINE,
  },
});
