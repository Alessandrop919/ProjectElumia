// First Light read view of a saved session: US-0033 AC-4, AC-12.
// Loading, the requests, and the delete confirmation belong to the screen that renders it.
import type { WorkoutSessionDetailResponse, WorkoutSetResponse } from '@elumia/api-client';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/features/theme/ThemeProvider';
import { SetStars } from '@/ui/celestial/SetStars';
import { Button } from '@/ui/primitives/Button';
import { IconButton } from '@/ui/primitives/IconButton';
import { focusRing, NO_OUTLINE, useFocusVisible } from '@/ui/primitives/states';
import { useDockLayout } from '@/ui/shell/Dock';
import { Screen } from '@/ui/shell/Screen';
import { LINE_WIDTH, MIN_TOUCH_TARGET, RADIUS, SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

import { ExerciseArtwork } from './ExerciseArtwork';
import { formatShortDate } from './ExerciseHistorySection';
import { toSetStarGroups } from './set-star-groups';
import {
  formatDistance,
  formatDuration,
  formatVolume,
  formatWeight,
  type UnitSystem,
} from './units';

export interface SessionDetailViewProps {
  /** Of the whole screen. */
  testID?: string;
  session: WorkoutSessionDetailResponse;
  unitSystem: UnitSystem;
  /** Shows the record message, if the save that just ran set any record. */
  justSaved?: boolean;
  /** Why the last duplicate or delete failed. */
  mutationError?: string | null;
  onDismissMutationError?: () => void;
  /** Locks Back and every action while a request runs. */
  busy?: boolean;
  /** Shows the progress on `Duplicate`. */
  duplicating?: boolean;
  onBack: () => void;
  onEdit: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onSaveAsTemplate: () => void;
  onOpenExercise: (exerciseId: string) => void;
}

/** One block for each entry order, so an exercise that appears twice stays two blocks. */
function groupSets(sets: readonly WorkoutSetResponse[]): WorkoutSetResponse[][] {
  const groups = new Map<string, WorkoutSetResponse[]>();
  const sorted = [...sets].sort(
    (a, b) => a.entry_order - b.entry_order || a.set_number - b.set_number,
  );
  for (const row of sorted) {
    const key = `${row.entry_order}:${row.exercise_id}`;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return [...groups.values()];
}

function formatPerformedAt(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return isoString;
  }
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${formatShortDate(isoString)} · ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function setValue(set: WorkoutSetResponse, unitSystem: UnitSystem): string {
  if (set.modality === 'strength') {
    return `${formatWeight(set.weight_kg, unitSystem)} × ${set.reps ?? 0}`;
  }
  const duration = formatDuration(set.duration_seconds ?? 0);
  return set.distance_km != null && set.distance_km > 0
    ? `${duration} · ${formatDistance(set.distance_km, unitSystem)}`
    : duration;
}

/** What the record of a set was for. */
function recordValue(set: WorkoutSetResponse, unitSystem: UnitSystem): string {
  if (set.modality === 'strength') {
    return set.weight_kg != null && set.weight_kg > 0
      ? formatWeight(set.weight_kg, unitSystem)
      : `${set.reps ?? 0} reps`;
  }
  return set.distance_km != null && set.distance_km > 0
    ? formatDistance(set.distance_km, unitSystem)
    : formatDuration(set.duration_seconds ?? 0);
}

const countRecords = (count: number) => `${count} ${count === 1 ? 'record' : 'records'}`;

export function SessionDetailView({
  testID = 'workout-detail-screen',
  session,
  unitSystem,
  justSaved = false,
  mutationError,
  onDismissMutationError,
  busy = false,
  duplicating = false,
  onBack,
  onEdit,
  onDuplicate,
  onDelete,
  onSaveAsTemplate,
  onOpenExercise,
}: SessionDetailViewProps) {
  const { palette, derived, spectrum } = useTheme().firstLight;
  // The same switch as `Screen`: with two columns the summary moves beside the exercises.
  const wide = useDockLayout() === 'left';

  const blocks = groupSets(session.sets);
  const hasStrength = session.sets.some((set) => set.modality === 'strength');
  const hasCardio = session.sets.some((set) => set.modality === 'cardio');
  const secondary = [TYPE_ROLES.caption, { color: palette.inkSecondary }];

  const metrics = [
    {
      id: 'duration',
      label: 'Duration',
      value:
        session.duration_seconds != null ? formatDuration(session.duration_seconds) : '—',
    },
    {
      id: 'volume',
      label: 'Volume',
      value: hasStrength ? formatVolume(session.total_volume_kg, unitSystem) : '—',
    },
    {
      id: 'distance',
      label: 'Distance',
      value: hasCardio ? formatDistance(session.total_distance_km, unitSystem) : '—',
    },
  ];

  const summary = (
    <>
      <View testID="workout-detail-summary-card" style={styles.section}>
        <View style={styles.spread}>
          <Text
            accessibilityRole="header"
            style={[TYPE_ROLES.heading, { color: palette.ink }]}
          >
            Summary
          </Text>
          {session.pr_count > 0 ? (
            <Text
              testID="workout-detail-header-pr-tag"
              style={[TYPE_ROLES.label, { color: palette.ink }]}
            >
              {`★ ${countRecords(session.pr_count)}`}
            </Text>
          ) : null}
        </View>
        <Text testID="workout-detail-performed-at" style={secondary}>
          {formatPerformedAt(session.performed_at)}
        </Text>
        <View style={styles.metrics}>
          {metrics.map(({ id, label, value }) => (
            <View key={id} style={styles.metric}>
              <Text style={secondary}>{label}</Text>
              <Text
                testID={`workout-detail-${id}`}
                style={[TYPE_ROLES.value, { color: palette.ink }]}
              >
                {value}
              </Text>
            </View>
          ))}
        </View>
        {session.notes ? (
          <View>
            <Text style={secondary}>Notes</Text>
            <Text testID="workout-detail-notes" style={[TYPE_ROLES.body, { color: palette.ink }]}>
              {session.notes}
            </Text>
          </View>
        ) : null}
      </View>
      {blocks.length > 0 ? (
        <SetStars testID="workout-detail-set-stars" groups={toSetStarGroups(session)} />
      ) : null}
    </>
  );

  return (
    <Screen
      testID={testID}
      side={
        <>
          {wide ? summary : null}
          {/* Beside the actions, so it is in view when one of them fails. */}
          {mutationError ? (
            <View testID="workout-detail-mutation-error" style={styles.row}>
              <Text
                accessibilityRole="alert"
                testID="workout-detail-mutation-error-message"
                style={[TYPE_ROLES.body, styles.fill, { color: spectrum.dangerText }]}
              >
                {mutationError}
              </Text>
              <IconButton
                testID="workout-detail-mutation-error-dismiss"
                icon="close"
                label="Dismiss error"
                onPress={() => onDismissMutationError?.()}
              />
            </View>
          ) : null}
          <View testID="workout-detail-read-footer" style={styles.actions}>
            <Button
              testID="workout-detail-edit-button"
              label="Edit"
              disabled={busy}
              onPress={onEdit}
              style={styles.action}
            />
            <Button
              testID="workout-detail-duplicate-button"
              label="Duplicate"
              variant="secondary"
              loading={duplicating}
              disabled={busy}
              onPress={onDuplicate}
              style={styles.action}
            />
            <Button
              testID="workout-detail-save-as-template-button"
              label="Save as template"
              variant="secondary"
              disabled={busy}
              onPress={onSaveAsTemplate}
              style={styles.action}
            />
            <Button
              testID="workout-detail-delete-button"
              label="Delete"
              variant="danger"
              disabled={busy}
              onPress={onDelete}
              style={styles.action}
            />
          </View>
        </>
      }
    >
      <View style={styles.row}>
        <IconButton
          testID="workout-detail-back-button"
          icon="back"
          label="Back to history"
          disabled={busy}
          onPress={onBack}
        />
        <Text
          accessibilityRole="header"
          testID="workout-detail-title"
          style={[TYPE_ROLES.title, styles.fill, { color: palette.ink }]}
        >
          {session.title}
        </Text>
      </View>

      {justSaved && session.pr_count > 0 ? (
        <View
          testID="workout-detail-pr-banner"
          style={[styles.banner, { backgroundColor: derived.glass, borderColor: derived.lineStrong }]}
        >
          <Text
            testID="workout-detail-pr-banner-tag"
            aria-hidden
            style={[TYPE_ROLES.value, styles.bannerTag, { color: palette.ink }]}
          >
            {`★ ${session.pr_count}`}
          </Text>
          <Text style={[TYPE_ROLES.body, styles.fill, { color: palette.ink }]}>
            {session.pr_count === 1
              ? 'New personal record achieved in this session.'
              : `${session.pr_count} new personal records achieved in this session.`}
          </Text>
        </View>
      ) : null}

      {wide ? null : summary}

      {blocks.length > 0 ? (
        <View>
          {blocks.map((sets, index) => (
            <ExerciseBlock
              key={`${sets[0].entry_order}-${sets[0].exercise_id}`}
              sets={sets}
              index={index}
              unitSystem={unitSystem}
              onOpen={() => onOpenExercise(sets[0].exercise_id)}
            />
          ))}
        </View>
      ) : null}
    </Screen>
  );
}

function ExerciseBlock({
  sets,
  index,
  unitSystem,
  onOpen,
}: {
  sets: WorkoutSetResponse[];
  index: number;
  unitSystem: UnitSystem;
  onOpen: () => void;
}) {
  const { palette, derived } = useTheme().firstLight;
  const { focusVisible, focusProps } = useFocusVisible();
  const [exercise] = sets;
  const secondary = [TYPE_ROLES.caption, { color: palette.inkSecondary }];

  return (
    <View
      testID={`workout-detail-block-${index}`}
      style={[styles.block, { borderColor: derived.line }]}
    >
      <View style={styles.spread}>
        <Pressable
          testID={`workout-detail-block-link-${index}`}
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
            testID={`workout-detail-thumb-${index}`}
            slug={exercise.exercise_slug}
            muscleGroup={exercise.muscle_group}
            equipment={exercise.equipment}
          />
        </Pressable>
        {/* Beside the link, not in it: a screen reader reads a link as its label only. A tap
            here opens it too. */}
        <Pressable
          testID={`workout-detail-block-name-${index}`}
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
            {`${exercise.modality === 'strength' ? 'Strength' : 'Cardio'} · ${sets.length} ${
              sets.length === 1 ? 'set' : 'sets'
            }`}
          </Text>
        </Pressable>
        {sets.some((set) => set.is_pr) ? (
          <Text
            testID={`workout-detail-block-pr-${index}`}
            style={[TYPE_ROLES.label, { color: palette.ink }]}
          >
            ★ Record
          </Text>
        ) : null}
      </View>

      {sets.map((set, setIndex) => (
        <View key={set.id} testID={`workout-detail-set-${index}-${setIndex}`} style={styles.set}>
          <Text style={secondary}>{`Set ${set.set_number}`}</Text>
          <Text style={[TYPE_ROLES.body, styles.fill, { color: palette.ink }]}>
            {setValue(set, unitSystem)}
          </Text>
          {set.rpe != null ? <Text style={secondary}>{`RPE ${set.rpe}`}</Text> : null}
          {set.is_pr ? (
            <Text
              testID={`workout-detail-pr-badge-${index}-${setIndex}`}
              accessibilityLabel={`Personal record, ${recordValue(set, unitSystem)}`}
              style={[TYPE_ROLES.label, { color: palette.ink }]}
            >
              {`★ ${recordValue(set, unitSystem)}`}
            </Text>
          ) : null}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: SPACING.sm,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  fill: {
    flexGrow: 1,
    flexShrink: 1,
  },
  // Wraps at large text sizes instead of clipping.
  spread: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  metrics: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.lg,
  },
  metric: {
    flexGrow: 1,
  },
  bannerTag: {
    flexShrink: 0,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    padding: SPACING.lg,
    borderWidth: LINE_WIDTH,
    borderRadius: RADIUS.card,
  },
  block: {
    gap: SPACING.sm,
    paddingVertical: SPACING.lg,
    borderTopWidth: LINE_WIDTH,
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
  set: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: SPACING.md,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.md,
  },
  action: {
    flexGrow: 1,
  },
});
