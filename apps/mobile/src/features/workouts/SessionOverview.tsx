// First Light workout session overview: US-0043 AC-1.
import type { WorkoutSessionDetailResponse } from '@elumia/api-client';
import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/features/theme/ThemeProvider';
import { LINE_WIDTH, RADIUS, SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

import { buildSessionOverview } from './session-overview';
import type { UnitSystem } from './units';

export interface SessionOverviewProps {
  session: WorkoutSessionDetailResponse;
  unitSystem: UnitSystem;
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
            <Text
              testID={`${testID}-records`}
              accessibilityLabel={overview.recordsLabel ?? undefined}
              style={[TYPE_ROLES.label, primaryColor]}
            >
              {overview.recordsText}
            </Text>
          ) : null}
        </View>
      ) : null}

      {overview.mainMetric ? (
        <View
          testID={`${testID}-main`}
          accessible
          accessibilityLabel={overview.mainMetric.accessibilityLabel}
          style={styles.mainMetric}
        >
          <Text style={[TYPE_ROLES.caption, secondaryColor]}>{overview.mainMetric.label}</Text>
          <Text testID={`${testID}-main-value`} style={[TYPE_ROLES.display, primaryColor]}>
            {overview.mainMetric.value}
          </Text>
        </View>
      ) : null}

      {overview.metrics.length > 0 ? (
        <View testID={`${testID}-metrics`} style={styles.metrics}>
          {overview.metrics.map((metric) => (
            <View
              key={metric.id}
              testID={`${testID}-metric-${metric.id}`}
              accessible
              accessibilityLabel={metric.accessibilityLabel}
              style={styles.metric}
            >
              <Text style={[TYPE_ROLES.caption, secondaryColor]}>{metric.label}</Text>
              <Text testID={`${testID}-${metric.id}`} style={[TYPE_ROLES.value, primaryColor]}>
                {metric.value}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      {overview.muscleGroups.length > 0 ? (
        <View
          testID={`${testID}-muscle-groups`}
          accessibilityLabel="Muscle groups"
          style={[styles.musclesSection, { borderTopColor: derived.line }]}
        >
          <View style={styles.muscles}>
            {overview.muscleGroups.map((group) => {
              const setsText = `${group.setCount} ${group.setCount === 1 ? 'set' : 'sets'}`;
              return (
                <View
                  key={group.muscleGroup}
                  testID={`${testID}-muscle-${group.muscleGroup}`}
                  accessible
                  accessibilityLabel={`${group.label}, ${setsText}`}
                  style={[styles.musclePill, { borderColor: derived.line }]}
                >
                  <Text style={[TYPE_ROLES.caption, primaryColor]}>
                    {group.label}
                    <Text style={secondaryColor}>{` · ${setsText}`}</Text>
                  </Text>
                </View>
              );
            })}
          </View>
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
  mainMetric: {
    gap: SPACING.xs,
  },
  metrics: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.lg,
  },
  metric: {
    flexGrow: 1,
  },
  musclesSection: {
    paddingTop: SPACING.md,
    borderTopWidth: LINE_WIDTH,
  },
  muscles: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  musclePill: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
    borderWidth: LINE_WIDTH,
    borderRadius: RADIUS.pill,
  },
});
