// Weekly Briefing pillars (US-0031 AC-5): the score and details of each pillar, and the actions for
// missing data. The data comes by props; the section asks for nothing.
import type { BriefingDayResponse, WeeklyObservatoryBriefingResponse } from '@elumia/api-client';
import type { ReactNode } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { formatKcalValue, formatMacroGrams } from '@/features/nutrition/formatting';
import { sleepText } from '@/features/observatory/week-text';
import { useTheme } from '@/features/theme/ThemeProvider';
import { MetricIcon } from '@/features/workouts/SessionOverview';
import { formatDistance, formatVolume, type UnitSystem } from '@/features/workouts/units';
import { Button } from '@/ui/primitives/Button';
import { Icon, type IconName } from '@/ui/primitives/Icon';
import { BREAKPOINTS, LINE_WIDTH, SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

/** The part of a briefing that the section reads. */
export type PillarsData = Pick<
  WeeklyObservatoryBriefingResponse,
  'training' | 'nutrition' | 'recovery'
> & {
  days: { recovery: Pick<BriefingDayResponse['recovery'], 'hrv_ms' | 'sleep_minutes' | 'steps'> }[];
};

export interface PillarsSectionProps {
  data: PillarsData;
  unitSystem: UnitSystem;
  /** Offered only without nutrition targets. */
  onSetTargets: () => void;
  /** Offered only without any watch data. */
  onConnectRecovery: () => void;
}

// Narrow screens keep the four training details two by two.
const HALF = '40%';
const STAT_BASIS = 96;

const count = (value: number) => Math.round(value).toLocaleString('en-US');

function Pillar({
  name,
  icon,
  score,
  children,
}: {
  name: string;
  icon: IconName;
  score: number | null;
  children: ReactNode;
}) {
  const { palette, derived } = useTheme().firstLight;
  return (
    <View style={[styles.pillar, { borderTopColor: derived.line }]}>
      <View style={styles.heading}>
        {/* Decorative: the name is beside it. */}
        <View testID={`weekly-briefing-${name.toLowerCase()}-icon`} style={styles.pillarIcon}>
          <Icon name={icon} color={palette.inkSecondary} />
        </View>
        <Text
          accessibilityRole="header"
          style={[TYPE_ROLES.heading, styles.name, { color: palette.ink }]}
        >
          {name}
        </Text>
        <Text
          testID={`weekly-briefing-${name.toLowerCase()}-score`}
          style={
            score === null
              ? [TYPE_ROLES.caption, { color: palette.inkSecondary }]
              : [TYPE_ROLES.heading, { color: palette.ink }]
          }
        >
          {score ?? 'No score'}
        </Text>
      </View>
      {children}
    </View>
  );
}

/** A name, or its icon, and a value; screen readers hear them as one. */
function Stat({
  id,
  name,
  icon,
  value,
  note,
  basis = STAT_BASIS,
}: {
  id: string;
  name: string;
  /** Shown in place of the name. */
  icon?: ReactNode;
  value: string;
  note?: string;
  basis?: number | typeof HALF;
}) {
  const { palette } = useTheme().firstLight;
  const caption = [TYPE_ROLES.caption, { color: palette.inkSecondary }];
  return (
    <View
      accessible
      aria-label={[name, value, note].filter(Boolean).join(', ')}
      testID={`weekly-briefing-${id}`}
      style={[styles.stat, { flexBasis: basis }]}
    >
      {icon ? <View style={styles.statIcon}>{icon}</View> : <Text style={caption}>{name}</Text>}
      <Text style={[TYPE_ROLES.value, { color: palette.ink }]}>{value}</Text>
      {note !== undefined && <Text style={caption}>{note}</Text>}
    </View>
  );
}

export function PillarsSection({
  data,
  unitSystem,
  onSetTargets,
  onConnectRecovery,
}: PillarsSectionProps) {
  const { palette } = useTheme().firstLight;
  const { width } = useWindowDimensions();
  const basis = width >= BREAKPOINTS.wide ? STAT_BASIS : HALF;
  const { training, nutrition, recovery } = data;
  const { sleep, hrv, steps } = recovery;
  const targets = nutrition.targets_configured;
  // days_count counts scored days only: uncounted steps or HRV without a baseline are still data.
  const hasRecoveryData =
    sleep.days_count + hrv.days_count + steps.days_count > 0 ||
    data.days.some(
      ({ recovery: day }) =>
        day.hrv_ms !== null || day.sleep_minutes !== null || day.steps !== null,
    );
  const ofDays = (days: number) => `${days} of 7 days`;

  return (
    <View testID="weekly-briefing-pillars" style={styles.section}>
      <Pillar name="Training" icon="lift" score={training.score}>
        <View style={styles.stats}>
          <Stat
            id="sessions"
            name="Sessions"
            value={`${training.sessions_count} of ${training.weekly_workout_target}`}
            basis={basis}
          />
          <Stat
            id="volume"
            name="Volume"
            icon={<MetricIcon name="volume" />}
            value={formatVolume(training.total_volume_kg, unitSystem)}
            basis={basis}
          />
          <Stat
            id="distance"
            name="Distance"
            icon={<MetricIcon name="distance" />}
            value={formatDistance(training.total_distance_km, unitSystem)}
            basis={basis}
          />
          <Stat id="pr" name="Records" value={String(training.pr_count)} basis={basis} />
        </View>
      </Pillar>

      <Pillar name="Nutrition" icon="food" score={nutrition.score}>
        {/* Without targets and without a logged day, only the action is left. */}
        {(targets || nutrition.logged_days > 0) && (
          <View style={styles.stats}>
            <Stat
              id="logged-days"
              name="Days logged"
              value={`${nutrition.logged_days} of ${nutrition.elapsed_days}`}
            />
            {targets && nutrition.avg_calories_kcal !== null && (
              <Stat
                id="calories"
                name="Calories"
                icon={<MetricIcon name="calories" />}
                value={formatKcalValue(nutrition.avg_calories_kcal)}
                note={
                  nutrition.target_calories_kcal === null
                    ? 'kcal'
                    : `of ${formatKcalValue(nutrition.target_calories_kcal)} kcal`
                }
              />
            )}
            {targets && nutrition.avg_protein_g !== null && (
              <Stat
                id="protein"
                name="Protein"
                icon={
                  <Icon name="protein" size={16} color={palette.inkSecondary} label="Protein" />
                }
                value={formatMacroGrams(nutrition.avg_protein_g)}
                note={
                  nutrition.target_protein_g === null
                    ? undefined
                    : `of ${formatMacroGrams(nutrition.target_protein_g)}`
                }
              />
            )}
          </View>
        )}
        {!targets && (
          <Button
            testID="weekly-briefing-set-targets-button"
            variant="secondary"
            label="Set nutrition targets"
            onPress={onSetTargets}
            style={styles.action}
          />
        )}
      </Pillar>

      <Pillar name="Recovery" icon="sleep" score={recovery.score}>
        {hasRecoveryData ? (
          <View style={styles.stats}>
            {sleep.avg_minutes !== null && (
              <Stat
                id="sleep"
                name="Sleep"
                value={sleepText(sleep.avg_minutes).replace(' sleep', '')}
                note={ofDays(sleep.days_count)}
              />
            )}
            {hrv.score === null ? (
              <Stat
                id="hrv"
                name="HRV"
                value={
                  data.days.some((day) => day.recovery.hrv_ms !== null)
                    ? 'Baseline building'
                    : 'No HRV this week'
                }
                note={ofDays(hrv.days_count)}
              />
            ) : (
              hrv.avg_ms !== null && (
                <Stat
                  id="hrv"
                  name="HRV"
                  value={`${Math.round(hrv.avg_ms)} ms`}
                  note={
                    hrv.baseline_ms === null
                      ? ofDays(hrv.days_count)
                      : `baseline ${Math.round(hrv.baseline_ms)} ms, ${ofDays(hrv.days_count)}`
                  }
                />
              )
            )}
            {steps.avg_steps !== null && (
              <Stat
                id="steps"
                name="Steps"
                value={count(steps.avg_steps)}
                note={`of ${count(steps.daily_step_target)}, ${ofDays(steps.days_count)}`}
              />
            )}
          </View>
        ) : (
          <Button
            testID="weekly-briefing-integrations-button"
            variant="secondary"
            label="Connect recovery data"
            onPress={onConnectRecovery}
            style={styles.action}
          />
        )}
      </Pillar>
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: SPACING.md,
  },
  pillar: {
    gap: SPACING.md,
    borderTopWidth: LINE_WIDTH,
    paddingTop: SPACING.lg,
    paddingBottom: SPACING.sm,
  },
  heading: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    columnGap: SPACING.md,
  },
  name: {
    flexGrow: 1,
  },
  pillarIcon: {
    alignSelf: 'center',
  },
  // As tall as a caption, so the values of all details stay level.
  statIcon: {
    height: TYPE_ROLES.caption.lineHeight,
    justifyContent: 'center',
    alignItems: 'flex-start',
  },
  // Wraps, so large text goes on a new line instead of being cut.
  stats: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.lg,
  },
  stat: {
    flexGrow: 1,
    flexShrink: 1,
  },
  action: {
    alignSelf: 'flex-start',
  },
});
