import type { BriefingDayResponse, WeeklyObservatoryBriefingResponse } from '@elumia/api-client';
import { getWeeklyObservatoryBriefing } from '@elumia/api-client';
import { type Href, useFocusEffect, useNavigation, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { ErrorBanner, parseApiError } from '@/components/ErrorBanner';
import { ObservatoryCard } from '@/components/ObservatoryCard';
import { TelemetryTag } from '@/components/TelemetryTag';
import { useAuth } from '@/features/auth/AuthProvider';
import { getActivityLabel, SAMSUNG_HEALTH_LABEL } from '@/features/health/activity-labels';
import { formatKcalValue, formatMacroGrams, stepIsoDate } from '@/features/nutrition/formatting';
import { openNutritionDiary } from '@/features/nutrition/open-nutrition-diary';
import { AlignmentRing } from '@/features/observatory/AlignmentRing';
import { BriefingTargetsModal } from '@/features/observatory/BriefingTargetsModal';
import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES, TABULAR_NUMS } from '@/features/theme/tokens';
import { openHistory } from '@/features/workouts/open-history';
import { formatDistance, formatDuration, formatVolume } from '@/features/workouts/units';
import { apiClient } from '@/lib/api';

const BRIEFING_ERROR = 'Unable to load your weekly briefing. Check your connection and try again.';
const WEEKDAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];

function formatChange(delta: number | null): string {
  if (delta === null) {
    return 'n/a';
  }
  return delta > 0 ? `+${delta}` : String(delta);
}

function formatSleep(minutes: number): string {
  const total = Math.round(minutes);
  return `${Math.floor(total / 60)}h ${total % 60}m`;
}

function formatSteps(steps: number): string {
  return Math.round(steps).toLocaleString('en-US');
}

function Line({ label, value, testID }: { label: string; value: string; testID: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.line}>
      <Text style={[styles.label, { color: colors.inkMuted }]}>{label}</Text>
      <Text testID={testID} style={[styles.value, { color: colors.inkPrimary }]}>
        {value}
      </Text>
    </View>
  );
}

function PillarHeading({ label, score }: { label: string; score: number | null }) {
  const { colors } = useTheme();
  return (
    <Text accessibilityRole="header" style={[styles.heading, { color: colors.inkSecondary }]}>
      {`${label} · ${score ?? 'N/A'}`}
    </Text>
  );
}

function withDuration(label: string, seconds: number | null): string {
  return seconds === null ? label : `${label} · ${formatDuration(seconds)}`;
}

function DayLink({
  label,
  accessibilityLabel,
  testID,
  onPress,
}: {
  label: string;
  accessibilityLabel: string;
  testID: string;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      testID={testID}
      onPress={onPress}
      style={[styles.link, { borderColor: colors.accentSecondary }]}
    >
      <Text style={[styles.value, { color: colors.inkPrimary }]}>{`${label} →`}</Text>
    </Pressable>
  );
}

function DayRow({
  day,
  weekday,
  targetsConfigured,
  open,
  onOpenHistory,
  onOpenDiary,
}: {
  day: BriefingDayResponse;
  weekday: string;
  targetsConfigured: boolean;
  open: (href: string) => void;
  onOpenHistory: () => void;
  onOpenDiary: (date: string) => void;
}) {
  const { colors } = useTheme();
  const { date, status, workouts, recovery } = day;
  const { consumed } = day.nutrition;
  const prCount = workouts.reduce((total, workout) => total + workout.pr_count, 0);
  const mealsPending = status === 'in_progress' && targetsConfigured && day.nutrition_score === null;
  const totals = `${formatKcalValue(consumed.calories_kcal)} kcal · ${formatMacroGrams(consumed.protein_g)} protein`;
  const recoveryLine = [
    `SLEEP ${recovery.sleep_minutes === null ? '—' : formatSleep(recovery.sleep_minutes)}`,
    `HRV ${recovery.hrv_ms === null ? '—' : `${Math.round(recovery.hrv_ms)} ms`}`,
    `STEPS ${recovery.steps === null ? '—' : formatSteps(recovery.steps)}${recovery.steps_counted ? '' : ' (not counted yet)'}`,
  ].join(' · ');

  return (
    <View
      testID={`weekly-briefing-day-${date}`}
      style={[styles.day, { borderColor: colors.hairline }]}
    >
      <View style={styles.line}>
        <Text accessibilityRole="header" style={[styles.heading, { color: colors.inkSecondary }]}>
          {`${weekday} ${date}`}
        </Text>
        <Text
          testID={`weekly-briefing-day-${date}-score`}
          style={[styles.heading, { color: colors.inkPrimary }]}
        >
          {day.alignment_score ?? '—'}
        </Text>
      </View>
      <View style={styles.wrapRow}>
        {status !== 'future' && workouts.length === 0 ? (
          <TelemetryTag value="rest" tone="muted" />
        ) : null}
        {status === 'in_progress' ? <TelemetryTag value="in progress" /> : null}
        {status === 'future' ? <TelemetryTag value="upcoming" tone="muted" /> : null}
        {prCount > 0 ? <TelemetryTag label="pr" value={`★ ${prCount}`} /> : null}
      </View>
      <Text
        testID={`weekly-briefing-day-${date}-recovery`}
        style={[styles.value, { color: colors.inkSecondary }]}
      >
        {recoveryLine}
      </Text>
      {status !== 'future' ? (
        <View style={styles.wrapRow}>
          {workouts.map((workout) => {
            const label = withDuration(workout.title, workout.duration_seconds);
            return (
              <DayLink
                key={workout.id}
                label={label}
                accessibilityLabel={`Open workout ${label}, ${date}`}
                testID={`weekly-briefing-workout-${workout.id}`}
                onPress={() => open(`/(app)/workouts/${workout.id}`)}
              />
            );
          })}
          {workouts.length === 0 ? (
            <DayLink
              label="Workouts history"
              accessibilityLabel={`Open workouts history, ${date}`}
              testID={`weekly-briefing-day-${date}-history`}
              onPress={onOpenHistory}
            />
          ) : null}
          {day.external_activities.map((activity) => {
            const label = withDuration(
              `${SAMSUNG_HEALTH_LABEL} · ${getActivityLabel(activity.activity_type)}`,
              activity.duration_seconds,
            );
            return (
              <DayLink
                key={activity.record_id}
                label={label}
                accessibilityLabel={`Open ${label}, ${date}`}
                testID={`weekly-briefing-external-${activity.record_id}`}
                onPress={() => open(`/(app)/workouts/external/${activity.record_id}`)}
              />
            );
          })}
          <DayLink
            label={`Diary · ${totals}`}
            accessibilityLabel={`Open nutrition diary, ${totals}, ${date}`}
            testID={`weekly-briefing-day-${date}-diary`}
            onPress={() => onOpenDiary(date)}
          />
          {mealsPending ? (
            <Text style={[styles.value, { color: colors.inkSecondary }]}>Meals not counted yet</Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

export function WeeklyBriefingView() {
  const router = useRouter();
  const navigation = useNavigation();
  const { colors } = useTheme();
  const { me } = useAuth();
  const unitSystem = me?.profile?.unit_system ?? 'metric';
  // `null` is the current week: the server resolves it in the user's timezone.
  const [week, setWeek] = useState<string | null>(null);
  const [currentWeek, setCurrentWeek] = useState<string | null>(null);
  const [briefing, setBriefing] = useState<WeeklyObservatoryBriefingResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editingTargets, setEditingTargets] = useState(false);
  const requestRef = useRef(0);

  const loadBriefing = useCallback(async () => {
    const request = ++requestRef.current;
    try {
      const result = await getWeeklyObservatoryBriefing({
        client: apiClient,
        query: week ? { week_start: week } : undefined,
      });
      if (request !== requestRef.current) {
        return;
      }
      if (result.data) {
        setBriefing(result.data);
        setError(null);
        if (result.data.is_current_week) {
          setCurrentWeek(result.data.week_start_date);
        }
      } else if (result.response?.status !== 401) {
        setError(parseApiError(result.error, BRIEFING_ERROR).message);
      }
    } catch (err) {
      if (request === requestRef.current) {
        setError(parseApiError(err, BRIEFING_ERROR).message);
      }
    } finally {
      if (request === requestRef.current) {
        setLoading(false);
      }
    }
  }, [week]);

  useFocusEffect(
    useCallback(() => {
      void Promise.resolve().then(loadBriefing);
    }, [loadBriefing]),
  );

  const retry = () => {
    setError(null);
    setLoading(true);
    void loadBriefing();
  };

  const weekStart = week ?? currentWeek;

  const changeWeek = (days: number) => {
    if (!weekStart) {
      return;
    }
    const next = stepIsoDate(weekStart, days);
    // Drop any in-flight response for the week being left.
    requestRef.current += 1;
    setWeek(currentWeek && next >= currentWeek ? null : next);
    setBriefing(null);
    setError(null);
    setLoading(true);
  };

  const open = (href: string) => router.navigate(href as Href, { withAnchor: true });
  // The briefing lives in the Home stack: the other tabs' stacks are in the parent state.
  const openWorkoutsHistory = () => openHistory(router, navigation.getParent()?.getState());
  const openDiary = (date: string) =>
    openNutritionDiary(router, navigation.getParent()?.getState(), date);

  const renderBriefing = (data: WeeklyObservatoryBriefingResponse) => {
    const { training, nutrition, recovery } = data;
    const { sleep, hrv, steps } = recovery;
    const formula = [
      { label: 'TRAIN', ...training },
      { label: 'FUEL', ...nutrition },
      { label: 'RECOV', ...recovery },
    ]
      .filter((pillar) => pillar.score !== null)
      .map((pillar) => `${pillar.effective_weight_pct}% ${pillar.label}`)
      .join(' · ');
    // days_count counts scored days only: uncounted steps or HRV without a baseline are still data.
    const hasRecoveryData =
      sleep.days_count + hrv.days_count + steps.days_count > 0 ||
      data.days.some(
        ({ recovery: day }) =>
          day.hrv_ms !== null || day.sleep_minutes !== null || day.steps !== null,
      );
    const hrvValue =
      hrv.score === null
        ? data.days.some((day) => day.recovery.hrv_ms !== null)
          ? 'Baseline building'
          : 'No HRV this week'
        : `${Math.round(hrv.avg_ms ?? 0)} ms vs ${Math.round(hrv.baseline_ms ?? 0)} ms baseline`;

    return (
      <>
        <ObservatoryCard code="OBS.01 // ALIGNMENT INDEX" testID="weekly-briefing-index">
          <View style={styles.ring}>
            <AlignmentRing
              score={data.alignment_score}
              delta={data.delta_vs_previous_week}
              size={144}
              testID="weekly-briefing-ring"
            />
          </View>
          <Line
            label="VS PREVIOUS WEEK"
            value={formatChange(data.delta_vs_previous_week)}
            testID="weekly-briefing-change"
          />
          {formula ? (
            <Text
              testID="weekly-briefing-formula"
              style={[styles.value, { color: colors.inkSecondary }]}
            >
              {`FORMULA · ${formula}`}
            </Text>
          ) : null}
          {data.alignment_score === null ? (
            <>
              <Text style={[styles.value, { color: colors.inkSecondary }]}>
                No data for this week
              </Text>
              {data.is_current_week ? (
                <View style={styles.actions}>
                  <Button
                    label="+ Log Workout"
                    testID="weekly-briefing-log-workout-button"
                    onPress={() => open('/(app)/workouts/new')}
                  />
                  <Button
                    label="+ Log Food"
                    testID="weekly-briefing-log-food-button"
                    onPress={() => open('/(app)/nutrition/lookup?slot=breakfast')}
                  />
                </View>
              ) : null}
            </>
          ) : null}
        </ObservatoryCard>

        <ObservatoryCard code="OBS.02 // PILLARS" testID="weekly-briefing-pillars">
          <PillarHeading label="TRAINING" score={training.score} />
          <Line
            label="SESSIONS"
            value={`${training.sessions_count} / ${training.weekly_workout_target}`}
            testID="weekly-briefing-sessions"
          />
          <Line
            label="VOLUME"
            value={formatVolume(training.total_volume_kg, unitSystem)}
            testID="weekly-briefing-volume"
          />
          <Line
            label="DISTANCE"
            value={formatDistance(training.total_distance_km, unitSystem)}
            testID="weekly-briefing-distance"
          />
          <Line label="PR" value={`★ ${training.pr_count}`} testID="weekly-briefing-pr" />

          <PillarHeading label="NUTRITION" score={nutrition.score} />
          <Line
            label="LOGGED"
            value={`${nutrition.logged_days}/${nutrition.elapsed_days} days`}
            testID="weekly-briefing-logged-days"
          />
          {nutrition.targets_configured ? (
            <>
              <Line
                label="CALORIES"
                value={`${nutrition.avg_calories_kcal === null ? '—' : formatKcalValue(nutrition.avg_calories_kcal)} / ${nutrition.target_calories_kcal === null ? '—' : formatKcalValue(nutrition.target_calories_kcal)} kcal`}
                testID="weekly-briefing-calories"
              />
              <Line
                label="PROTEIN"
                value={`${nutrition.avg_protein_g === null ? '—' : formatMacroGrams(nutrition.avg_protein_g)} / ${nutrition.target_protein_g === null ? '—' : formatMacroGrams(nutrition.target_protein_g)}`}
                testID="weekly-briefing-protein"
              />
            </>
          ) : (
            <Button
              label="Set nutrition targets"
              variant="secondary"
              size="sm"
              testID="weekly-briefing-set-targets-button"
              onPress={() => open('/(app)/nutrition/targets')}
            />
          )}

          <PillarHeading label="RECOVERY" score={recovery.score} />
          {hasRecoveryData ? (
            <>
              <Line
                label="SLEEP"
                value={`${sleep.avg_minutes === null ? '—' : formatSleep(sleep.avg_minutes)} · ${sleep.days_count}/7 days`}
                testID="weekly-briefing-sleep"
              />
              <Line
                label="HRV"
                value={`${hrvValue} · ${hrv.days_count}/7 days`}
                testID="weekly-briefing-hrv"
              />
              <Line
                label="STEPS"
                value={`${steps.avg_steps === null ? '—' : formatSteps(steps.avg_steps)} / ${formatSteps(steps.daily_step_target)} · ${steps.days_count}/7 days`}
                testID="weekly-briefing-steps"
              />
            </>
          ) : (
            <Button
              label="Connect recovery data"
              variant="secondary"
              size="sm"
              testID="weekly-briefing-integrations-button"
              onPress={() => open('/(app)/profile/integrations')}
            />
          )}
        </ObservatoryCard>

        <ObservatoryCard code="OBS.03 // DAILY ALIGNMENT" testID="weekly-briefing-days">
          {data.days.map((day, index) => (
            <DayRow
              key={day.date}
              day={day}
              weekday={WEEKDAYS[index]}
              targetsConfigured={nutrition.targets_configured}
              open={open}
              onOpenHistory={openWorkoutsHistory}
              onOpenDiary={openDiary}
            />
          ))}
        </ObservatoryCard>
      </>
    );
  };

  return (
    <>
      <Button
        label="Targets"
        variant="secondary"
        size="sm"
        testID="weekly-briefing-targets-button"
        onPress={() => setEditingTargets(true)}
      />
      {editingTargets ? (
        <BriefingTargetsModal
          onClose={() => setEditingTargets(false)}
          onSaved={() => {
            setEditingTargets(false);
            void loadBriefing();
          }}
        />
      ) : null}

      <View style={styles.weekRow}>
        <Button
          label="←"
          accessibilityLabel="Previous week"
          variant="secondary"
          size="sm"
          disabled={!weekStart}
          testID="weekly-briefing-previous-button"
          onPress={() => changeWeek(-7)}
        />
        <Text testID="weekly-briefing-dates" style={[styles.value, { color: colors.inkPrimary }]}>
          {weekStart ? `${weekStart} .. ${stepIsoDate(weekStart, 6)}` : '—'}
        </Text>
        <Button
          label="→"
          accessibilityLabel="Next week"
          variant="secondary"
          size="sm"
          disabled={week === null}
          testID="weekly-briefing-next-button"
          onPress={() => changeWeek(7)}
        />
      </View>

      {error ? (
        <ErrorBanner message={error} onRetry={retry} testID="weekly-briefing-error" />
      ) : null}

      {loading && !briefing ? (
        <View style={styles.loadingRow} testID="weekly-briefing-loading">
          <ActivityIndicator size="small" color={colors.brandAmber} />
          <Text style={[styles.value, { color: colors.inkSecondary }]}>SYNCING BRIEFING...</Text>
        </View>
      ) : null}

      {briefing ? renderBriefing(briefing) : null}
    </>
  );
}

const styles = StyleSheet.create({
  weekRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  ring: {
    alignItems: 'center',
  },
  actions: {
    gap: 8,
  },
  day: {
    gap: 6,
    borderTopWidth: 1,
    paddingTop: 8,
  },
  wrapRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  link: {
    maxWidth: '100%',
    minHeight: 36,
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: 2,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  heading: {
    fontFamily: FONT_FAMILIES.monoSemiBold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.6,
    ...TABULAR_NUMS,
  },
  line: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
  },
  label: {
    fontFamily: FONT_FAMILIES.monoMedium,
    fontSize: 10,
    lineHeight: 16,
    letterSpacing: 0.6,
  },
  value: {
    flexShrink: 1,
    fontFamily: FONT_FAMILIES.monoRegular,
    fontSize: 12,
    lineHeight: 16,
    ...TABULAR_NUMS,
  },
});
