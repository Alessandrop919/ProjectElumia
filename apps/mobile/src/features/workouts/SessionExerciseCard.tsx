// First Light exercise section of a saved session report: US-0043 AC-2, AC-3, AC-4, AC-7.
import type { WorkoutSetResponse } from '@elumia/api-client';
import { Fragment } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/features/theme/ThemeProvider';
import { focusRing, NO_OUTLINE, useFocusVisible } from '@/ui/primitives/states';
import { LINE_WIDTH, MIN_TOUCH_TARGET, RADIUS, SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

import { ExerciseArtwork } from './ExerciseArtwork';
import { ExerciseTrendSection, type ExerciseTrendSectionProps } from './ExerciseTrendSection';
import { MetricIcon, type MetricPart, RecordStar } from './SessionOverview';
import { formatDistance, formatDuration, formatWeight, type UnitSystem } from './units';

export interface SessionExerciseCardProps {
  /** Sets for one exercise block in this session. */
  sets: readonly WorkoutSetResponse[];
  /** Session `performed_at` ISO timestamp; bounds the trend up to and including this session. */
  performedAt: string;
  unitSystem: UnitSystem;
  /** Animates record stars lighting up once right after saving; defaults to `false`. */
  justSaved?: boolean;
  /** Opens Exercise Insights for this exercise. */
  onOpen: () => void;
  /** Replaces the trend history API request (for showcase or tests). */
  loadHistory?: ExerciseTrendSectionProps['loadHistory'];
  /** Prefix for card elements; defaults to `session-exercise-card`. */
  testID?: string;
}

interface CompactSetItem {
  id: string;
  /** Joined by ` / ` on screen. */
  parts: MetricPart[];
  isPr: boolean;
  rpeText: string | null;
}

const isWeightedStrengthSet = (set: WorkoutSetResponse): boolean =>
  set.modality === 'strength' &&
  set.weight_kg != null &&
  Number.isFinite(set.weight_kg) &&
  set.weight_kg > 0;

function formatCompactSetValue(
  set: WorkoutSetResponse,
  nextSet: WorkoutSetResponse | undefined,
  unitSystem: UnitSystem,
): MetricPart[] {
  if (set.modality === 'strength') {
    if (isWeightedStrengthSet(set)) {
      const formatted = formatWeight(set.weight_kg, unitSystem);
      const spaceIndex = formatted.indexOf(' ');
      const weightText = spaceIndex >= 0 ? formatted.slice(0, spaceIndex) : formatted;
      const weightUnit = spaceIndex >= 0 ? formatted.slice(spaceIndex + 1) : '';
      // Share the unit at the end of a contiguous run of weighted sets (`8 × 80 · 6 × 85 kg`).
      const includeUnit = !nextSet || !isWeightedStrengthSet(nextSet);
      const unitSuffix = includeUnit && weightUnit ? ` ${weightUnit}` : '';
      return [
        {
          text:
            set.reps != null
              ? `${set.reps} × ${weightText}${unitSuffix}`
              : `${weightText}${unitSuffix}`,
        },
      ];
    }
    return [{ text: set.reps != null ? `${set.reps} × BW` : 'BW' }];
  }

  const hasDistance =
    set.distance_km != null && Number.isFinite(set.distance_km) && set.distance_km > 0;
  const hasDuration =
    set.duration_seconds != null &&
    Number.isFinite(set.duration_seconds) &&
    set.duration_seconds >= 0;

  const parts: MetricPart[] = [];
  // A zero duration shows only when there is no distance.
  if (hasDuration && (set.duration_seconds! > 0 || !hasDistance)) {
    parts.push({ icon: 'duration', text: formatDuration(set.duration_seconds!) });
  }
  if (hasDistance) {
    parts.push({ icon: 'distance', text: formatDistance(set.distance_km!, unitSystem) });
  }
  return parts.length > 0 ? parts : [{ text: '—' }];
}

function buildCompactSets(
  sets: readonly WorkoutSetResponse[],
  unitSystem: UnitSystem,
): CompactSetItem[] {
  return sets.map((set, index) => ({
    id: set.id,
    parts: formatCompactSetValue(set, sets[index + 1], unitSystem),
    isPr: set.is_pr,
    rpeText: set.rpe != null && Number.isFinite(set.rpe) ? `RPE ${set.rpe}` : null,
  }));
}

/**
 * Displays one exercise block in the session report: artwork, Exercise Insights link,
 * compact wrapping sets with record stars and RPE, and an independent compact trend.
 */
export function SessionExerciseCard({
  sets,
  performedAt,
  unitSystem,
  justSaved = false,
  onOpen,
  loadHistory,
  testID = 'session-exercise-card',
}: SessionExerciseCardProps) {
  const { palette, derived } = useTheme().firstLight;
  const { focusVisible, focusProps } = useFocusVisible();

  if (sets.length === 0) {
    return null;
  }

  const sortedSets = [...sets].sort((a, b) => a.set_number - b.set_number);
  const [exercise] = sortedSets;
  const compactSets = buildCompactSets(sortedSets, unitSystem);
  const secondary = [TYPE_ROLES.caption, { color: palette.inkSecondary }];

  return (
    <View
      testID={testID}
      style={[styles.card, { backgroundColor: derived.glass, borderColor: derived.line }]}
    >
      <View style={styles.spread}>
        <Pressable
          testID={`${testID}-link`}
          accessibilityRole="link"
          accessibilityLabel={`Open insights for ${exercise.exercise_name}`}
          onPress={onOpen}
          {...focusProps}
          style={({ pressed }) => [
            styles.link,
            pressed && { backgroundColor: derived.pressed },
            focusVisible && focusRing(palette.ink),
          ]}
        >
          <ExerciseArtwork
            testID={`${testID}-artwork`}
            slug={exercise.exercise_slug}
            muscleGroup={exercise.muscle_group}
            equipment={exercise.equipment}
          />
        </Pressable>
        {/* Beside the link, not in it: a screen reader reads a link as its label only. A tap
            here opens it too. */}
        <Pressable
          testID={`${testID}-name`}
          accessible={false}
          focusable={false}
          tabIndex={-1}
          onPress={onOpen}
          style={styles.identity}
        >
          <Text accessibilityRole="header" style={[TYPE_ROLES.heading, { color: palette.ink }]}>
            {exercise.exercise_name}
          </Text>
          <Text style={secondary}>
            {`${exercise.modality === 'strength' ? 'Strength' : 'Cardio'} · ${sortedSets.length} ${
              sortedSets.length === 1 ? 'set' : 'sets'
            }`}
          </Text>
        </Pressable>
        {sortedSets.some((set) => set.is_pr) ? (
          <View
            testID={`${testID}-pr`}
            accessible
            accessibilityLabel="Personal record"
            style={styles.recordBadge}
          >
            <RecordStar
              animate={justSaved}
              testID={`${testID}-pr-star`}
              style={[TYPE_ROLES.label, { color: palette.ink }]}
            />
            <Text style={[TYPE_ROLES.label, { color: palette.ink }]}>{' Record'}</Text>
          </View>
        ) : null}
      </View>

      <View testID={`${testID}-sets`} style={styles.setsRow}>
        {compactSets.map((item, index) => (
          <View key={item.id} testID={`${testID}-set-${index}`} style={styles.setChip}>
            {item.parts.map((part, partIndex) => (
              <Fragment key={partIndex}>
                {partIndex > 0 ? (
                  <Text style={[TYPE_ROLES.body, { color: palette.ink }]}>{' / '}</Text>
                ) : null}
                {part.icon ? (
                  <View style={styles.setIcon}>
                    <MetricIcon name={part.icon} />
                  </View>
                ) : null}
                <Text style={[TYPE_ROLES.body, { color: palette.ink }]}>{part.text}</Text>
              </Fragment>
            ))}
            {item.isPr ? (
              <>
                <Text style={[TYPE_ROLES.label, { color: palette.ink }]}>{' '}</Text>
                <RecordStar
                  animate={justSaved}
                  testID={`${testID}-set-pr-${index}`}
                  accessibilityLabel="Personal record"
                  style={[TYPE_ROLES.label, { color: palette.ink }]}
                />
              </>
            ) : null}
            {item.rpeText ? (
              <Text testID={`${testID}-set-rpe-${index}`} style={secondary}>
                {` ${item.rpeText}`}
              </Text>
            ) : null}
            {index < compactSets.length - 1 ? (
              <Text style={secondary}>{' · '}</Text>
            ) : null}
          </View>
        ))}
      </View>

      {/* shortcut: one trend request per exercise section instead of a batched endpoint;
          upgrade trigger: if sessions with many exercises hit rate limits or noticeable latency,
          add a batch exercise-history endpoint. */}
      <ExerciseTrendSection
        key={`${exercise.exercise_id}-${performedAt}`}
        exerciseId={exercise.exercise_id}
        name={exercise.exercise_name}
        modality={exercise.modality}
        unitSystem={unitSystem}
        until={performedAt}
        compact
        testID={`${testID}-trend`}
        loadHistory={loadHistory}
      />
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
  // Wraps at large text sizes instead of clipping.
  spread: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  link: {
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: MIN_TOUCH_TARGET,
    minHeight: MIN_TOUCH_TARGET,
    borderRadius: RADIUS.control,
    ...NO_OUTLINE,
  },
  // The basis makes the record mark wrap under the name instead of squeezing it.
  identity: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 160,
    minHeight: MIN_TOUCH_TARGET,
    justifyContent: 'center',
  },
  recordBadge: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  setsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
  },
  setChip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    flexShrink: 1,
    alignItems: 'baseline',
  },
  setIcon: {
    alignSelf: 'center',
    marginRight: SPACING.xs,
  },
});
