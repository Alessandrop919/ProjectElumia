// First Light workout session overview: US-0043 AC-1, AC-4, AC-5, AC-6.
import type { WorkoutSessionDetailResponse } from '@elumia/api-client';
import { type Href, router } from 'expo-router';
import { Fragment, useEffect, useRef, useState } from 'react';
import { type StyleProp, StyleSheet, Text, type TextStyle, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue } from 'react-native-reanimated';

import { useTheme } from '@/features/theme/ThemeProvider';
import { MuscleFigure } from '@/ui/figures/MuscleFigure';
import { moveTo } from '@/ui/motion';
import { Icon } from '@/ui/primitives/Icon';
import { TextLink } from '@/ui/primitives/TextLink';
import { LINE_WIDTH, RADIUS, SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

import { buildSessionOverview, type SessionOverviewMuscleGroup } from './session-overview';
import type { UnitSystem } from './units';

// Matches `SetStars`: a star that lights up shrinks from this scale to 1.
const IGNITE_SCALE = 2.6;

export interface RecordStarProps {
  animate: boolean;
  style?: StyleProp<TextStyle>;
  testID?: string;
  accessibilityLabel?: string;
}

/**
 * Displays a record star (`★`) that lights up once when `animate` is true
 * using `SELECTION_TIMING` from `ui/motion.ts`, or starts lit immediately
 * when opened later or when reduced motion is enabled.
 */
export function RecordStar({
  animate,
  style,
  testID,
  accessibilityLabel,
}: RecordStarProps) {
  const reduceMotion = useReducedMotion();
  const hasAnimatedRef = useRef(false);
  const [settled, setSettled] = useState(!animate || reduceMotion);
  const light = useSharedValue(settled ? 1 : 0);

  useEffect(() => {
    if (!animate || reduceMotion || hasAnimatedRef.current) {
      return;
    }
    hasAnimatedRef.current = true;
    light.set(0);
    light.set(moveTo(1, 'selection'));
    setSettled(true);
  }, [animate, reduceMotion, light]);

  const animatedStyle = useAnimatedStyle(() => {
    const value = reduceMotion ? 1 : light.get();
    return {
      opacity: value,
      transform: [{ scale: IGNITE_SCALE - (IGNITE_SCALE - 1) * value }],
    };
  });

  return (
    <Animated.Text
      testID={testID}
      accessibilityLabel={accessibilityLabel}
      style={[style, animatedStyle]}
    >
      ★
    </Animated.Text>
  );
}

// One icon per metric, the same on every workout screen: DESIGN_SYSTEM.md Section 7.1.
const METRIC_NAMES = {
  duration: 'Duration',
  volume: 'Volume',
  distance: 'Distance',
  calories: 'Calories',
} as const;

export type MetricIconName = keyof typeof METRIC_NAMES;

const isMetricIcon = (id: string): id is MetricIconName => id in METRIC_NAMES;

export function MetricIcon({ name, size = 16 }: { name: MetricIconName; size?: number }) {
  const { palette } = useTheme().firstLight;
  return <Icon name={name} size={size} color={palette.inkSecondary} label={METRIC_NAMES[name]} />;
}

export interface MetricPart {
  /** Omit for text that is not one of the four metrics. */
  icon?: MetricIconName;
  text: string;
}

/**
 * One wrapping text of values separated by `·`, each metric behind its icon. The icons sit
 * inside the text, so the line still reads and wraps as one.
 */
export function MetricLine({
  parts,
  style,
}: {
  parts: readonly MetricPart[];
  style: StyleProp<TextStyle>;
}) {
  return (
    <Text style={style}>
      {parts.map((part, index) => (
        <Fragment key={index}>
          {index > 0 ? ' · ' : null}
          {part.icon ? (
            <View style={styles.inlineIcon}>
              <MetricIcon name={part.icon} />
            </View>
          ) : null}
          {part.text}
        </Fragment>
      ))}
    </Text>
  );
}

/** Each muscle group as its figure, with its name and number of sets. */
export function MuscleGroupList({
  groups,
  figureSize,
  testID,
}: {
  groups: readonly SessionOverviewMuscleGroup[];
  figureSize: number;
  /** Prefix of each group's `testID`. */
  testID: string;
}) {
  const { palette, derived } = useTheme().firstLight;

  return (
    <View style={styles.muscles}>
      {groups.map((group) => {
        const setsText = `${group.setCount} ${group.setCount === 1 ? 'set' : 'sets'}`;
        return (
          <View
            key={group.muscleGroup}
            testID={`${testID}-muscle-${group.muscleGroup}`}
            accessible
            accessibilityLabel={`${group.label}, ${setsText}`}
            style={[styles.musclePill, { borderColor: derived.line }]}
          >
            <MuscleFigure group={group.muscleGroup} size={figureSize} />
            <Text style={[TYPE_ROLES.caption, styles.shrink, { color: palette.ink }]}>
              {group.label}
              <Text style={{ color: palette.inkSecondary }}>{` · ${setsText}`}</Text>
            </Text>
          </View>
        );
      })}
    </View>
  );
}

export interface SessionOverviewProps {
  session: WorkoutSessionDetailResponse;
  unitSystem: UnitSystem;
  /** Animates the record star lighting up once right after saving; defaults to `false`. */
  justSaved?: boolean;
  /** Prefix for overview elements; defaults to `session-overview`. */
  testID?: string;
}

/**
 * Displays the session's high-level report header: timestamp, records tag,
 * one primary number with quieter secondary metrics, and muscle groups sorted by sets.
 */
export function SessionOverview({
  session,
  unitSystem,
  justSaved = false,
  testID = 'session-overview',
}: SessionOverviewProps) {
  const { palette, derived } = useTheme().firstLight;
  const overview = buildSessionOverview(session, unitSystem);
  const secondaryColor = { color: palette.inkSecondary };
  const primaryColor = { color: palette.ink };

  return (
    <View
      testID={testID}
      style={[styles.card, { backgroundColor: derived.glass, borderColor: derived.line }]}
    >
      <Text accessibilityRole="header" style={styles.hidden}>
        Session overview
      </Text>

      {overview.performedAtText || overview.recordsText ? (
        <View style={styles.headerRow}>
          {overview.performedAtText ? (
            <Text
              testID={`${testID}-performed-at`}
              accessibilityLabel={overview.performedAtLabel}
              style={[TYPE_ROLES.caption, styles.performedAt, secondaryColor]}
            >
              {overview.performedAtText}
            </Text>
          ) : null}
          {overview.recordsText ? (
            <View
              testID={`${testID}-records`}
              accessible
              accessibilityLabel={overview.recordsLabel ?? undefined}
              style={styles.recordsRow}
            >
              <RecordStar
                animate={justSaved}
                testID={`${testID}-records-star`}
                style={[TYPE_ROLES.label, primaryColor]}
              />
              <Text style={[TYPE_ROLES.label, primaryColor]}>
                {` ${overview.recordsText.replace(/^★\s*/, '')}`}
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}

      {overview.mainMetric ? (
        <View style={styles.mainSection}>
          <View
            testID={`${testID}-main`}
            accessible
            accessibilityLabel={overview.mainMetric.accessibilityLabel}
            style={styles.mainMetric}
          >
            {isMetricIcon(overview.mainMetric.id) ? null : (
              <Text style={[TYPE_ROLES.caption, secondaryColor]}>{overview.mainMetric.label}</Text>
            )}
            <View style={styles.symbol}>
              {isMetricIcon(overview.mainMetric.id) ? (
                <MetricIcon name={overview.mainMetric.id} size={22} />
              ) : null}
              <Text
                testID={`${testID}-main-value`}
                style={[TYPE_ROLES.display, styles.shrink, primaryColor]}
              >
                {overview.mainMetric.value}
              </Text>
            </View>
          </View>
          {overview.volumeComparison ? (
            <Text
              testID={`${testID}-volume-comparison`}
              accessibilityLabel={overview.volumeComparison.accessibilityLabel}
              style={[TYPE_ROLES.caption, primaryColor]}
            >
              {overview.volumeComparison.deltaText}
              <Text style={secondaryColor}> vs previous</Text>
            </Text>
          ) : null}
        </View>
      ) : null}

      {overview.metrics.length > 0 || overview.calories?.kind === 'estimate' ? (
        <View testID={`${testID}-metrics`} style={styles.metrics}>
          {overview.metrics.map((metric) => (
            <View
              key={metric.id}
              testID={`${testID}-metric-${metric.id}`}
              accessible
              accessibilityLabel={metric.accessibilityLabel}
              style={styles.metric}
            >
              {isMetricIcon(metric.id) ? null : (
                <Text style={[TYPE_ROLES.caption, secondaryColor]}>{metric.label}</Text>
              )}
              <View style={styles.symbol}>
                {isMetricIcon(metric.id) ? <MetricIcon name={metric.id} /> : null}
                <Text
                  testID={`${testID}-${metric.id}`}
                  style={[TYPE_ROLES.value, styles.shrink, primaryColor]}
                >
                  {metric.value}
                </Text>
              </View>
            </View>
          ))}
          {overview.calories?.kind === 'estimate' ? (
            <View
              testID={`${testID}-calories`}
              accessible
              accessibilityLabel={overview.calories.accessibilityLabel}
              style={styles.metric}
            >
              <View style={styles.symbol}>
                <MetricIcon name="calories" />
                <Text
                  testID={`${testID}-calories-value`}
                  style={[TYPE_ROLES.value, styles.shrink, primaryColor]}
                >
                  {overview.calories.value}
                  <Text style={[TYPE_ROLES.caption, secondaryColor]}>
                    {` · ${overview.calories.qualifier}`}
                  </Text>
                </Text>
              </View>
            </View>
          ) : null}
        </View>
      ) : null}

      {overview.calories?.kind === 'missing_weight' ? (
        <View testID={`${testID}-calories-missing-weight`} style={styles.caloriesPrompt}>
          <Text style={[TYPE_ROLES.caption, secondaryColor]}>
            Add your body weight to estimate calories burned.
          </Text>
          <View style={styles.caloriesPromptLink}>
            <TextLink
              testID={`${testID}-add-weight-link`}
              label="Add body weight"
              accessibilityLabel="Add body weight"
              onPress={() => router.push('/(app)/profile/body' as Href)}
            />
          </View>
        </View>
      ) : null}

      {overview.muscleGroups.length > 0 ? (
        <View
          testID={`${testID}-muscle-groups`}
          accessibilityLabel="Muscle groups"
          style={[styles.musclesSection, { borderTopColor: derived.line }]}
        >
          <MuscleGroupList groups={overview.muscleGroups} figureSize={40} testID={testID} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: SPACING.md,
    padding: SPACING.lg,
    borderWidth: LINE_WIDTH,
    borderRadius: RADIUS.card,
  },
  hidden: {
    position: 'absolute',
    width: 1,
    height: 1,
    overflow: 'hidden',
  },
  headerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  performedAt: {
    flexShrink: 1,
  },
  recordsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  mainSection: {
    gap: SPACING.xs,
  },
  mainMetric: {
    gap: SPACING.xs,
  },
  metrics: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-end',
    gap: SPACING.lg,
  },
  metric: {
    flexGrow: 1,
    flexShrink: 1,
  },
  // A fixed box: margins of a view inside a text are not reliable on every platform.
  // An inline view rests on the text baseline: move it down to the centre of the letters.
  inlineIcon: {
    width: 20,
    height: 16,
    transform: [{ translateY: 3 }],
  },
  symbol: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
    gap: SPACING.xs,
  },
  shrink: {
    flexShrink: 1,
  },
  caloriesPrompt: {
    gap: SPACING.xs,
  },
  caloriesPromptLink: {
    alignSelf: 'flex-start',
  },
  musclesSection: {
    paddingTop: SPACING.md,
    borderTopWidth: LINE_WIDTH,
  },
  muscles: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    flexShrink: 1,
    gap: SPACING.sm,
  },
  musclePill: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
    gap: SPACING.xs,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
    borderWidth: LINE_WIDTH,
    borderRadius: RADIUS.pill,
  },
});
