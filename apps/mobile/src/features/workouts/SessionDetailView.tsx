// First Light session report view: US-0043 AC-1, AC-2, AC-4, AC-8.
// Loading, the requests, and the delete confirmation belong to the screen that renders it.
import type { WorkoutSessionDetailResponse, WorkoutSetResponse } from '@elumia/api-client';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/features/theme/ThemeProvider';
import { Button } from '@/ui/primitives/Button';
import { IconButton } from '@/ui/primitives/IconButton';
import { useDockLayout } from '@/ui/shell/Dock';
import { Screen } from '@/ui/shell/Screen';
import { LINE_WIDTH, RADIUS, SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

import { SessionExerciseCard, type SessionExerciseCardProps } from './SessionExerciseCard';
import { SessionOverview } from './SessionOverview';
import type { UnitSystem } from './units';

export interface SessionDetailViewProps {
  /** Of the whole screen. */
  testID?: string;
  session: WorkoutSessionDetailResponse;
  unitSystem: UnitSystem;
  /** Animates record stars once and announces new records politely right after saving. */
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
  /** Replaces the trend history API request on each exercise card (for showcase or tests). */
  loadHistory?: SessionExerciseCardProps['loadHistory'];
}

/** One block for each entry order, so an exercise that appears twice stays two cards. */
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
  loadHistory,
}: SessionDetailViewProps) {
  const { palette, derived, spectrum } = useTheme().firstLight;
  // The same switch as `Screen`: with two columns the overview moves beside the exercises.
  const wide = useDockLayout() === 'left';

  const announcedRef = useRef(false);
  const [recordsAnnouncement, setRecordsAnnouncement] = useState('');
  const prCount =
    Number.isFinite(session.pr_count) && session.pr_count > 0 ? Math.trunc(session.pr_count) : 0;
  const recordsMessage =
    prCount > 0 ? `${prCount} new ${prCount === 1 ? 'personal record' : 'personal records'}` : '';

  useEffect(() => {
    if (!justSaved || prCount === 0 || announcedRef.current) {
      return;
    }
    announcedRef.current = true;
    setRecordsAnnouncement(recordsMessage);
    // iOS has no live regions; web and Android announce the live region below.
    if (Platform.OS === 'ios') {
      AccessibilityInfo.announceForAccessibilityWithOptions(recordsMessage, { queue: true });
    }
  }, [justSaved, prCount, recordsMessage]);

  const blocks = groupSets(session.sets);

  const overview = (
    <View testID="workout-detail-overview" style={styles.section}>
      <SessionOverview session={session} unitSystem={unitSystem} justSaved={justSaved} />
      {session.notes ? (
        <View
          style={[
            styles.notesCard,
            { backgroundColor: derived.glass, borderColor: derived.line },
          ]}
        >
          <Text style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}>Notes</Text>
          <Text testID="workout-detail-notes" style={[TYPE_ROLES.body, { color: palette.ink }]}>
            {session.notes}
          </Text>
        </View>
      ) : null}
    </View>
  );

  return (
    <Screen
      testID={testID}
      side={
        <>
          {wide ? overview : null}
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
      <View
        testID="workout-detail-records-announcement-region"
        collapsable={false}
        role="status"
        aria-live="polite"
        style={styles.hidden}
      >
        <Text testID="workout-detail-records-announcement">{recordsAnnouncement}</Text>
      </View>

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

      {wide ? null : overview}

      {blocks.length > 0 ? (
        <View testID="workout-detail-exercises" style={styles.section}>
          {blocks.map((sets, index) => (
            <SessionExerciseCard
              key={`${sets[0].entry_order}-${sets[0].exercise_id}`}
              testID={`workout-detail-block-${index}`}
              sets={sets}
              performedAt={session.performed_at}
              unitSystem={unitSystem}
              justSaved={justSaved}
              loadHistory={loadHistory}
              onOpen={() => onOpenExercise(sets[0].exercise_id)}
            />
          ))}
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  hidden: {
    position: 'absolute',
    width: 1,
    height: 1,
    overflow: 'hidden',
  },
  section: {
    gap: SPACING.lg,
  },
  notesCard: {
    gap: SPACING.xs,
    padding: SPACING.lg,
    borderWidth: LINE_WIDTH,
    borderRadius: RADIUS.card,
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
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.md,
  },
  action: {
    flexGrow: 1,
  },
});
