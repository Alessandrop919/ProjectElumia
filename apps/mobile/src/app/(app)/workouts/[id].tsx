import type {
  WorkoutSessionDetailResponse,
  WorkoutSessionWriteRequest,
  WorkoutSetResponse,
} from '@elumia/api-client';
import {
  deleteWorkout,
  duplicateWorkout,
  getWorkout,
  updateWorkout,
} from '@elumia/api-client';
import { type Href, Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/Button';
import { ErrorBanner, parseApiError } from '@/components/ErrorBanner';
import { ObservatoryCard } from '@/components/ObservatoryCard';
import { TelemetryTag } from '@/components/TelemetryTag';
import { useAuth } from '@/features/auth/AuthProvider';
import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES, TABULAR_NUMS } from '@/features/theme/tokens';
import { ConfirmModal } from '@/features/workouts/ConfirmModal';
import {
  buildConstellationSeriesFromSets,
  ConstellationChart,
} from '@/features/workouts/ConstellationChart';
import {
  ExerciseArtworkThumbnail,
  getSeriesColor,
} from '@/features/workouts/exercise-artwork';
import {
  formatDistance,
  formatDuration,
  formatVolume,
  formatWeight,
} from '@/features/workouts/units';
import { WorkoutEditor } from '@/features/workouts/WorkoutEditor';
import { apiClient } from '@/lib/api';

interface DetailExerciseGroup {
  entryOrder: number;
  exerciseId: string;
  exerciseSlug: string | null;
  exerciseName: string;
  modality: 'strength' | 'cardio';
  muscleGroup: WorkoutSetResponse['muscle_group'];
  equipment: WorkoutSetResponse['equipment'];
  sets: WorkoutSetResponse[];
}

function groupDetailSets(sets: readonly WorkoutSetResponse[]): DetailExerciseGroup[] {
  const sorted = [...sets].sort((a, b) =>
    a.entry_order !== b.entry_order
      ? a.entry_order - b.entry_order
      : a.set_number - b.set_number,
  );

  const grouped = new Map<string, DetailExerciseGroup>();
  for (const row of sorted) {
    const key = `${row.entry_order}:${row.exercise_id}`;
    let group = grouped.get(key);
    if (!group) {
      group = {
        entryOrder: row.entry_order,
        exerciseId: row.exercise_id,
        exerciseSlug: row.exercise_slug,
        exerciseName: row.exercise_name,
        modality: row.modality,
        muscleGroup: row.muscle_group,
        equipment: row.equipment,
        sets: [],
      };
      grouped.set(key, group);
    }
    group.sets.push(row);
  }

  return Array.from(grouped.values()).sort((a, b) => a.entryOrder - b.entryOrder);
}

function formatSessionTimestamp(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return isoString;
  }
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} · ${hh}:${min}`;
}

export default function WorkoutDetailScreen() {
  const params = useLocalSearchParams<{
    id?: string;
    mode?: string;
    saved?: string;
    editing?: string;
  }>();
  const sessionId =
    typeof params.id === 'string'
      ? params.id
      : Array.isArray(params.id)
        ? (params.id[0] ?? '')
        : '';
  const initialEditMode = params.mode === 'edit';
  const initialJustSaved = params.saved === '1';

  return (
    <WorkoutDetailContent
      key={`${sessionId}:${params.saved ?? ''}`}
      sessionId={sessionId}
      initialEditMode={initialEditMode}
      initialJustSaved={initialJustSaved}
      hasStaleEditingMarker={params.editing === '1' && !initialEditMode}
    />
  );
}

interface WorkoutDetailContentProps {
  sessionId: string;
  initialEditMode: boolean;
  initialJustSaved: boolean;
  hasStaleEditingMarker: boolean;
}

function WorkoutDetailContent({
  sessionId,
  initialEditMode,
  initialJustSaved,
  hasStaleEditingMarker,
}: WorkoutDetailContentProps) {
  const router = useRouter();
  const { me } = useAuth();
  const { colors } = useTheme();
  const unitSystem = me?.profile?.unit_system ?? 'metric';

  const [session, setSession] = useState<WorkoutSessionDetailResponse | null>(null);
  const [loading, setLoading] = useState(Boolean(sessionId));
  const [loadError, setLoadError] = useState<string | null>(
    sessionId ? null : 'Workout session ID is missing.',
  );

  const [isEditing, setIsEditing] = useState(initialEditMode);
  const [isClonedDraft, setIsClonedDraft] = useState(initialEditMode);
  const [justSaved, setJustSaved] = useState(initialJustSaved);

  const [saving, setSaving] = useState(false);
  const [duplicating, setDuplicating] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [mutationError, setMutationError] = useState<string | null>(null);

  const [deleteConfirmVisible, setDeleteConfirmVisible] = useState(false);
  const [cloneBackGuardVisible, setCloneBackGuardVisible] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [discardVisible, setDiscardVisible] = useState(false);

  const actionInFlightRef = useRef(false);
  const navigatingRef = useRef(false);

  const isMutating = saving || duplicating || deleting;

  // `editing` tells Home's History shortcut that an open edit must not be discarded. It is not
  // `mode=edit`, which marks a fresh clone and offers to delete it.
  const changeEditing = useCallback(
    (next: boolean) => {
      setIsEditing(next);
      router.setParams(next ? { editing: '1' } : { editing: undefined, mode: undefined });
    },
    [router],
  );

  // A reload keeps `editing` in the URL but reopens read-only. Only the value at mount is stale.
  // It is cleared once loading ends: at mount the navigator can ignore `setParams`.
  const staleEditingRef = useRef(hasStaleEditingMarker);
  useEffect(() => {
    if (!loading && staleEditingRef.current) {
      staleEditingRef.current = false;
      router.setParams({ editing: undefined });
    }
  }, [loading, router]);

  const fetchSessionRequest = useCallback(
    async (isCancelled: () => boolean = () => false) => {
      if (!sessionId) {
        return;
      }

      try {
        const result = await getWorkout({
          client: apiClient,
          path: { session_id: sessionId },
        });
        if (isCancelled()) {
          return;
        }

        if (result.data) {
          setSession(result.data);
          return;
        }

        if (result.response?.status === 401) {
          return;
        }

        const parsed = parseApiError(
          result.error,
          'Unable to load workout session. Check your connection and try again.',
        );
        setLoadError(parsed.message);
      } catch (err) {
        if (isCancelled()) {
          return;
        }
        const parsed = parseApiError(
          err,
          'Unable to load workout session. Check your connection and try again.',
        );
        setLoadError(parsed.message);
      } finally {
        if (!isCancelled()) {
          setLoading(false);
        }
      }
    },
    [sessionId],
  );

  const handleRetryLoad = useCallback(() => {
    if (!sessionId) {
      return;
    }
    setLoading(true);
    setLoadError(null);
    void fetchSessionRequest();
  }, [fetchSessionRequest, sessionId]);

  useEffect(() => {
    if (!sessionId) {
      return;
    }
    let cancelled = false;
    void Promise.resolve().then(() => fetchSessionRequest(() => cancelled));
    return () => {
      cancelled = true;
    };
  }, [fetchSessionRequest, sessionId]);

  const navigateToHistory = useCallback(() => {
    // dismissTo reuses the History below this screen; replace would stack a second one.
    router.dismissTo('/(app)/workouts?view=history' as Href);
  }, [router]);

  const handleBackAction = useCallback(() => {
    if (isMutating || navigatingRef.current) {
      return;
    }
    if (session && isEditing && isClonedDraft) {
      setCloneBackGuardVisible(true);
      return;
    }
    if (session && isEditing) {
      if (dirty) {
        setDiscardVisible(true);
        return;
      }
      setMutationError(null);
      changeEditing(false);
      return;
    }
    navigateToHistory();
  }, [changeEditing, dirty, isClonedDraft, isEditing, isMutating, navigateToHistory, session]);

  useEffect(() => {
    // react-native-web has no BackHandler and logs an error when it is used.
    if (Platform.OS === 'web') {
      return;
    }
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (session && isEditing && isClonedDraft) {
        if (!isMutating && !navigatingRef.current) {
          setCloneBackGuardVisible(true);
        }
        return true;
      }
      if (session && isEditing && dirty) {
        if (!isMutating && !navigatingRef.current) {
          setDiscardVisible(true);
        }
        return true;
      }
      return false;
    });
    return () => {
      subscription.remove();
    };
  }, [dirty, isClonedDraft, isEditing, isMutating, session]);

  const handleUpdate = async (payload: WorkoutSessionWriteRequest) => {
    if (!session || actionInFlightRef.current) {
      return;
    }

    actionInFlightRef.current = true;
    setSaving(true);
    setMutationError(null);

    try {
      const result = await updateWorkout({
        client: apiClient,
        path: { session_id: session.id },
        body: payload,
      });

      if (result.data) {
        setSession(result.data);
        changeEditing(false);
        setIsClonedDraft(false);
        setJustSaved(true);
        return;
      }

      if (result.response?.status === 401) {
        return;
      }

      const parsed = parseApiError(
        result.error,
        'Unable to update workout. Check your connection and try again.',
      );
      setMutationError(parsed.message);
    } catch (err) {
      const parsed = parseApiError(
        err,
        'Unable to update workout. Check your connection and try again.',
      );
      setMutationError(parsed.message);
    } finally {
      actionInFlightRef.current = false;
      setSaving(false);
    }
  };

  const handleDuplicate = async () => {
    if (!session || actionInFlightRef.current || navigatingRef.current) {
      return;
    }

    actionInFlightRef.current = true;
    setDuplicating(true);
    setMutationError(null);

    try {
      const result = await duplicateWorkout({
        client: apiClient,
        path: { session_id: session.id },
        body: {},
      });

      if (result.data) {
        navigatingRef.current = true;
        router.replace(`/(app)/workouts/${result.data.id}?mode=edit` as Href);
        return;
      }

      if (result.response?.status === 401) {
        return;
      }

      const parsed = parseApiError(
        result.error,
        'Unable to duplicate workout. Check your connection and try again.',
      );
      setMutationError(parsed.message);
    } catch (err) {
      const parsed = parseApiError(
        err,
        'Unable to duplicate workout. Check your connection and try again.',
      );
      setMutationError(parsed.message);
    } finally {
      if (!navigatingRef.current) {
        actionInFlightRef.current = false;
        setDuplicating(false);
      }
    }
  };

  const handleDelete = async () => {
    if (!session || actionInFlightRef.current || navigatingRef.current) {
      return;
    }

    actionInFlightRef.current = true;
    setDeleting(true);
    setMutationError(null);

    try {
      const result = await deleteWorkout({
        client: apiClient,
        path: { session_id: session.id },
      });

      if (result.response?.status === 401) {
        return;
      }

      if (result.error) {
        const parsed = parseApiError(
          result.error,
          'Unable to delete workout. Check your connection and try again.',
        );
        setMutationError(parsed.message);
        setDeleteConfirmVisible(false);
        setCloneBackGuardVisible(false);
        return;
      }

      navigatingRef.current = true;
      setDeleteConfirmVisible(false);
      setCloneBackGuardVisible(false);
      navigateToHistory();
    } catch (err) {
      const parsed = parseApiError(
        err,
        'Unable to delete workout. Check your connection and try again.',
      );
      setMutationError(parsed.message);
      setDeleteConfirmVisible(false);
      setCloneBackGuardVisible(false);
    } finally {
      if (!navigatingRef.current) {
        actionInFlightRef.current = false;
        setDeleting(false);
      }
    }
  };

  const constellationSeries = useMemo(
    () => (session ? buildConstellationSeriesFromSets(session.sets) : []),
    [session],
  );

  const exerciseGroups = useMemo(
    () => (session ? groupDetailSets(session.sets) : []),
    [session],
  );

  const hasStrength = Boolean(session?.sets.some((set) => set.modality === 'strength'));
  const hasCardio = Boolean(session?.sets.some((set) => set.modality === 'cardio'));

  return (
    <SafeAreaView
      testID="workout-detail-screen"
      style={[styles.safeArea, { backgroundColor: colors.void }]}
    >
      <Stack.Screen
        options={{
          gestureEnabled: !(Boolean(session) && isEditing && (isClonedDraft || dirty)),
        }}
      />
      <View style={[styles.topBar, { borderBottomColor: colors.hairline }]}>
        <View style={styles.topBarInner}>
          <Button
            label={isEditing && !isClonedDraft ? '← Cancel' : '← History'}
            variant="ghost"
            size="sm"
            disabled={isMutating}
            testID="workout-detail-back-button"
            onPress={handleBackAction}
          />

          <View style={styles.topBarSpacer} />

          {session && !isEditing ? (
            <Button
              label="Delete"
              variant="danger"
              size="sm"
              disabled={isMutating}
              testID="workout-detail-delete-button"
              onPress={() => setDeleteConfirmVisible(true)}
            />
          ) : null}
        </View>
      </View>

      {loading ? (
        <View style={styles.centerState} testID="workout-detail-loading">
          <ActivityIndicator size="small" color={colors.brandAmber} />
          <Text style={[styles.loadingText, { color: colors.inkSecondary }]}>
            LOADING SESSION TELEMETRY...
          </Text>
        </View>
      ) : loadError || !session ? (
        <View style={styles.errorState}>
          <ErrorBanner
            message={loadError ?? 'Workout session not found.'}
            onRetry={handleRetryLoad}
            testID="workout-detail-load-error"
          />
        </View>
      ) : isEditing ? (
        <WorkoutEditor
          mode="edit"
          unitSystem={unitSystem}
          initialSession={session}
          submitting={saving}
          bannerError={mutationError}
          onDismissBannerError={() => setMutationError(null)}
          onSubmit={handleUpdate}
          onDirtyChange={setDirty}
          topSlot={
            isClonedDraft ? (
              <View
                testID="workout-cloned-banner"
                style={[
                  styles.clonedBanner,
                  {
                    backgroundColor: colors.brandAmberTint,
                    borderColor: colors.brandAmber,
                  },
                ]}
              >
                <View style={styles.clonedBannerText}>
                  <TelemetryTag label="clone" value="draft" tone="amber" />
                  <Text style={[styles.clonedMessage, { color: colors.inkPrimary }]}>
                    Session duplicated · Edit below or Discard
                  </Text>
                </View>
                <Button
                  label="Discard"
                  variant="danger"
                  size="sm"
                  loading={deleting}
                  disabled={isMutating}
                  testID="workout-cloned-discard-button"
                  onPress={() => void handleDelete()}
                />
              </View>
            ) : undefined
          }
        />
      ) : (
        <>
          <ScrollView contentContainerStyle={styles.scrollContent}>
            <View style={styles.contentColumn}>
              {mutationError ? (
                <ErrorBanner
                  message={mutationError}
                  onDismiss={() => setMutationError(null)}
                  testID="workout-detail-mutation-error"
                />
              ) : null}

              {justSaved && session.pr_count > 0 ? (
                <View
                  testID="workout-detail-pr-banner"
                  style={[
                    styles.prBanner,
                    {
                      backgroundColor: colors.brandAmberTint,
                      borderColor: colors.brandAmber,
                    },
                  ]}
                >
                  <TelemetryTag
                    label="pr"
                    value={`★ ${session.pr_count}`}
                    tone="amber"
                    testID="workout-detail-pr-banner-tag"
                  />
                  <Text style={[styles.prBannerText, { color: colors.inkPrimary }]}>
                    {session.pr_count === 1
                      ? 'New personal record achieved in this session.'
                      : `${session.pr_count} new personal records achieved in this session.`}
                  </Text>
                </View>
              ) : null}

              <ObservatoryCard
                code="SEC.01 // SESSION DETAIL"
                telemetry={formatSessionTimestamp(session.performed_at)}
                testID="workout-detail-summary-card"
                headerRight={
                  session.pr_count > 0 ? (
                    <TelemetryTag
                      label="pr"
                      value={`★ ${session.pr_count}`}
                      tone="amber"
                      testID="workout-detail-header-pr-tag"
                    />
                  ) : undefined
                }
              >
                <Text
                  accessibilityRole="header"
                  testID="workout-detail-title"
                  style={[styles.sessionTitle, { color: colors.inkPrimary }]}
                >
                  {session.title}
                </Text>

                <View style={[styles.kpiGrid, { borderColor: colors.hairline }]}>
                  <View style={[styles.kpiCell, { backgroundColor: colors.surface }]}>
                    <Text style={[styles.kpiLabel, { color: colors.inkMuted }]}>DURATION</Text>
                    <Text
                      testID="workout-detail-duration"
                      style={[styles.kpiValue, { color: colors.inkPrimary }]}
                    >
                      {session.duration_seconds != null
                        ? formatDuration(session.duration_seconds)
                        : '—'}
                    </Text>
                  </View>

                  <View
                    style={[
                      styles.kpiCell,
                      styles.kpiCellBorder,
                      { backgroundColor: colors.surface, borderLeftColor: colors.hairline },
                    ]}
                  >
                    <Text style={[styles.kpiLabel, { color: colors.inkMuted }]}>VOLUME</Text>
                    <Text
                      testID="workout-detail-volume"
                      style={[styles.kpiValue, { color: colors.inkPrimary }]}
                    >
                      {hasStrength ? formatVolume(session.total_volume_kg, unitSystem) : '—'}
                    </Text>
                  </View>

                  <View
                    style={[
                      styles.kpiCell,
                      styles.kpiCellBorder,
                      { backgroundColor: colors.surface, borderLeftColor: colors.hairline },
                    ]}
                  >
                    <Text style={[styles.kpiLabel, { color: colors.inkMuted }]}>DISTANCE</Text>
                    <Text
                      testID="workout-detail-distance"
                      style={[styles.kpiValue, { color: colors.inkPrimary }]}
                    >
                      {hasCardio ? formatDistance(session.total_distance_km, unitSystem) : '—'}
                    </Text>
                  </View>
                </View>

                {session.notes ? (
                  <View style={[styles.notesBox, { borderTopColor: colors.hairline }]}>
                    <Text style={[styles.notesLabel, { color: colors.inkMuted }]}>NOTES</Text>
                    <Text
                      testID="workout-detail-notes"
                      style={[styles.notesText, { color: colors.inkSecondary }]}
                    >
                      {session.notes}
                    </Text>
                  </View>
                ) : null}
              </ObservatoryCard>

              <Button
                label="Save as template"
                variant="secondary"
                disabled={isMutating}
                testID="workout-detail-save-as-template-button"
                onPress={() =>
                  router.push(
                    `/(app)/workouts/templates/new?from_session=${encodeURIComponent(session.id)}` as Href,
                  )
                }
              />

              <ConstellationChart
                series={constellationSeries}
                variant="extended"
                testID="workout-detail-constellation"
              />

              {exerciseGroups.map((group, groupIndex) => {
                const blockNumber = String(groupIndex + 1).padStart(2, '0');
                const seriesColor = getSeriesColor(colors, groupIndex);
                const groupHasPr = group.sets.some((set) => set.is_pr);

                return (
                  <ObservatoryCard
                    key={`${group.entryOrder}-${group.exerciseId}`}
                    code={`BLK.${blockNumber} // ${group.exerciseName}`}
                    testID={`workout-detail-block-${groupIndex}`}
                    headerRight={
                      groupHasPr ? (
                        <TelemetryTag label="pr" value="★" tone="amber" />
                      ) : undefined
                    }
                  >
                    <Pressable
                      accessibilityRole="link"
                      accessibilityLabel={`Open insights for ${group.exerciseName}`}
                      testID={`workout-detail-block-link-${groupIndex}`}
                      onPress={() =>
                        router.push(`/(app)/workouts/insights/${group.exerciseId}` as never)
                      }
                      style={styles.blockMetaRow}
                    >
                      <ExerciseArtworkThumbnail
                        slug={group.exerciseSlug}
                        muscleGroup={group.muscleGroup}
                        equipment={group.equipment}
                        accentColor={seriesColor}
                        size={36}
                        testID={`workout-detail-thumb-${groupIndex}`}
                      />
                      <View style={styles.blockMetaText}>
                        <Text style={[styles.blockName, { color: colors.inkPrimary }]}>
                          {group.exerciseName}
                        </Text>
                        <Text style={[styles.blockSub, { color: colors.inkMuted }]}>
                          {`${group.modality.toUpperCase()} · ${group.sets.length} ${
                            group.sets.length === 1 ? 'SET' : 'SETS'
                          }`}
                        </Text>
                      </View>
                    </Pressable>

                    <View style={styles.setList}>
                      {group.sets.map((setRow, setIdx) => {
                        const primaryMetric =
                          setRow.modality === 'strength'
                            ? `${formatWeight(setRow.weight_kg, unitSystem)} × ${setRow.reps ?? 0}`
                            : setRow.distance_km != null && setRow.distance_km > 0
                              ? `${formatDuration(setRow.duration_seconds ?? 0)} · ${formatDistance(
                                  setRow.distance_km,
                                  unitSystem,
                                )}`
                              : formatDuration(setRow.duration_seconds ?? 0);

                        const prBadgeValue =
                          setRow.modality === 'strength'
                            ? setRow.weight_kg != null && setRow.weight_kg > 0
                              ? `★ ${formatWeight(setRow.weight_kg, unitSystem)}`
                              : `★ ${setRow.reps ?? 0} reps`
                            : setRow.distance_km != null && setRow.distance_km > 0
                              ? `★ ${formatDistance(setRow.distance_km, unitSystem)}`
                              : `★ ${formatDuration(setRow.duration_seconds ?? 0)}`;

                        return (
                          <View
                            key={setRow.id}
                            testID={`workout-detail-set-${groupIndex}-${setIdx}`}
                            style={[
                              styles.detailSetRow,
                              setIdx > 0 && {
                                borderTopWidth: 1,
                                borderTopColor: colors.hairline,
                              },
                            ]}
                          >
                            <Text style={[styles.detailSetNum, { color: colors.inkMuted }]}>
                              {`S${setRow.set_number}`}
                            </Text>
                            <Text style={[styles.detailSetMetric, { color: colors.inkPrimary }]}>
                              {primaryMetric}
                            </Text>
                            {setRow.rpe != null ? (
                              <Text style={[styles.detailSetRpe, { color: colors.inkSecondary }]}>
                                {`RPE ${setRow.rpe}`}
                              </Text>
                            ) : null}
                            {setRow.is_pr ? (
                              <TelemetryTag
                                label="pr"
                                value={prBadgeValue}
                                tone="amber"
                                testID={`workout-detail-pr-badge-${groupIndex}-${setIdx}`}
                              />
                            ) : null}
                          </View>
                        );
                      })}
                    </View>
                  </ObservatoryCard>
                );
              })}
            </View>
          </ScrollView>

          <View
            testID="workout-detail-read-footer"
            style={[
              styles.stickyFooter,
              {
                backgroundColor: colors.surface,
                borderTopColor: colors.hairline,
              },
            ]}
          >
            <View style={styles.footerColumn}>
              <Button
                label="Edit"
                variant="primary"
                disabled={isMutating}
                testID="workout-detail-edit-button"
                onPress={() => {
                  setMutationError(null);
                  changeEditing(true);
                }}
                style={styles.footerBtn}
              />
              <Button
                label="Duplicate"
                variant="secondary"
                loading={duplicating}
                disabled={isMutating}
                testID="workout-detail-duplicate-button"
                onPress={() => void handleDuplicate()}
                style={styles.footerBtn}
              />
            </View>
          </View>
        </>
      )}

      <ConfirmModal
        visible={discardVisible}
        code="GUARD // UNSAVED INPUT"
        title="Discard your changes?"
        body="The saved session stays as it was."
        cancelLabel="Keep editing"
        confirmLabel="Discard"
        testIDPrefix="workout-discard-changes"
        onCancel={() => setDiscardVisible(false)}
        onConfirm={() => {
          setDiscardVisible(false);
          setMutationError(null);
          changeEditing(false);
        }}
      />

      <Modal
        visible={deleteConfirmVisible}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!deleting) {
            setDeleteConfirmVisible(false);
          }
        }}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: colors.recessed, opacity: 0.86 },
            ]}
          />
          <View style={styles.modalCardWrapper}>
            <ObservatoryCard
              code="CONFIRM // DELETE"
              telemetry="IRREVERSIBLE"
              testID="workout-delete-confirm-modal"
            >
              <Text style={[styles.modalTitle, { color: colors.inkPrimary }]}>
                Delete workout session?
              </Text>
              <Text style={[styles.modalBody, { color: colors.inkSecondary }]}>
                This permanently removes the session and its sets. Personal records will recalculate automatically.
              </Text>
              <View style={styles.modalActions}>
                <Button
                  label="Cancel"
                  variant="ghost"
                  size="sm"
                  disabled={deleting}
                  testID="workout-delete-cancel-button"
                  onPress={() => setDeleteConfirmVisible(false)}
                  style={styles.footerBtn}
                />
                <Button
                  label="Delete"
                  variant="danger"
                  size="sm"
                  loading={deleting}
                  disabled={deleting}
                  testID="workout-delete-confirm-button"
                  onPress={() => void handleDelete()}
                  style={styles.footerBtn}
                />
              </View>
            </ObservatoryCard>
          </View>
        </View>
      </Modal>

      <Modal
        visible={cloneBackGuardVisible}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!deleting) {
            setCloneBackGuardVisible(false);
          }
        }}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: colors.recessed, opacity: 0.86 },
            ]}
          />
          <View style={styles.modalCardWrapper}>
            <ObservatoryCard
              code="GUARD // CLONED DRAFT"
              telemetry="UNSAVED CLONE"
              testID="workout-clone-back-guard-modal"
            >
              <Text style={[styles.modalTitle, { color: colors.inkPrimary }]}>
                Leave duplicated session?
              </Text>
              <Text style={[styles.modalBody, { color: colors.inkSecondary }]}>
                Choose whether to keep this duplicated session, discard it permanently, or continue editing.
              </Text>
              <View style={styles.modalStack}>
                <Button
                  label="Continue editing"
                  variant="primary"
                  size="sm"
                  disabled={deleting}
                  testID="clone-guard-continue"
                  onPress={() => setCloneBackGuardVisible(false)}
                />
                <Button
                  label="Keep as-is"
                  variant="secondary"
                  size="sm"
                  disabled={deleting}
                  testID="clone-guard-keep"
                  onPress={() => {
                    setCloneBackGuardVisible(false);
                    navigateToHistory();
                  }}
                />
                <Button
                  label="Discard clone"
                  variant="danger"
                  size="sm"
                  loading={deleting}
                  disabled={deleting}
                  testID="clone-guard-discard"
                  onPress={() => void handleDelete()}
                />
              </View>
            </ObservatoryCard>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  topBar: {
    borderBottomWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  topBarInner: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  topBarSpacer: {
    flex: 1,
  },
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    padding: 24,
  },
  loadingText: {
    fontFamily: FONT_FAMILIES.monoMedium,
    fontSize: 12,
    lineHeight: 16,
    ...TABULAR_NUMS,
  },
  errorState: {
    padding: 16,
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 24,
  },
  contentColumn: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    gap: 14,
  },
  clonedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    borderWidth: 1,
    borderRadius: 2,
    padding: 10,
  },
  clonedBannerText: {
    flex: 1,
    gap: 4,
  },
  clonedMessage: {
    fontFamily: FONT_FAMILIES.sansMedium,
    fontSize: 13,
    lineHeight: 18,
  },
  prBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 2,
    padding: 12,
  },
  prBannerText: {
    flex: 1,
    fontFamily: FONT_FAMILIES.sansMedium,
    fontSize: 13,
    lineHeight: 18,
  },
  sessionTitle: {
    fontFamily: FONT_FAMILIES.sansSemiBold,
    fontSize: 20,
    lineHeight: 26,
  },
  kpiGrid: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: 2,
    overflow: 'hidden',
  },
  kpiCell: {
    flex: 1,
    paddingHorizontal: 10,
    paddingVertical: 9,
    gap: 3,
  },
  kpiCellBorder: {
    borderLeftWidth: 1,
  },
  kpiLabel: {
    fontFamily: FONT_FAMILIES.monoMedium,
    fontSize: 10,
    lineHeight: 14,
    letterSpacing: 0.6,
    ...TABULAR_NUMS,
  },
  kpiValue: {
    fontFamily: FONT_FAMILIES.monoSemiBold,
    fontSize: 13,
    lineHeight: 18,
    ...TABULAR_NUMS,
  },
  notesBox: {
    borderTopWidth: 1,
    paddingTop: 10,
    gap: 4,
  },
  notesLabel: {
    fontFamily: FONT_FAMILIES.monoMedium,
    fontSize: 10,
    lineHeight: 14,
    letterSpacing: 0.6,
    ...TABULAR_NUMS,
  },
  notesText: {
    fontFamily: FONT_FAMILIES.sansRegular,
    fontSize: 13,
    lineHeight: 19,
  },
  blockMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  blockMetaText: {
    flex: 1,
    gap: 2,
  },
  blockName: {
    fontFamily: FONT_FAMILIES.sansSemiBold,
    fontSize: 15,
    lineHeight: 20,
  },
  blockSub: {
    fontFamily: FONT_FAMILIES.monoRegular,
    fontSize: 11,
    lineHeight: 15,
    ...TABULAR_NUMS,
  },
  setList: {
    gap: 0,
  },
  detailSetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    flexWrap: 'wrap',
  },
  detailSetNum: {
    width: 28,
    fontFamily: FONT_FAMILIES.monoSemiBold,
    fontSize: 12,
    lineHeight: 16,
    ...TABULAR_NUMS,
  },
  detailSetMetric: {
    flex: 1,
    fontFamily: FONT_FAMILIES.monoMedium,
    fontSize: 13,
    lineHeight: 18,
    ...TABULAR_NUMS,
  },
  detailSetRpe: {
    fontFamily: FONT_FAMILIES.monoRegular,
    fontSize: 12,
    lineHeight: 16,
    ...TABULAR_NUMS,
  },
  stickyFooter: {
    borderTopWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  footerColumn: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    flexDirection: 'row',
    gap: 10,
  },
  footerBtn: {
    flex: 1,
  },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: 20,
  },
  modalCardWrapper: {
    width: '100%',
    maxWidth: 420,
    alignSelf: 'center',
  },
  modalTitle: {
    fontFamily: FONT_FAMILIES.sansSemiBold,
    fontSize: 17,
    lineHeight: 22,
  },
  modalBody: {
    fontFamily: FONT_FAMILIES.sansRegular,
    fontSize: 14,
    lineHeight: 20,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
    paddingTop: 4,
  },
  modalStack: {
    gap: 8,
    paddingTop: 4,
  },
});
