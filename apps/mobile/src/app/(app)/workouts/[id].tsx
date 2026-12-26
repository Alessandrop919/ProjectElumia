import type {
  WorkoutSessionDetailResponse,
  WorkoutSessionWriteRequest,
} from '@elumia/api-client';
import {
  deleteWorkout,
  duplicateWorkout,
  getWorkout,
  updateWorkout,
} from '@elumia/api-client';
import { type Href, Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Platform, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/features/auth/AuthProvider';
import { useTheme } from '@/features/theme/ThemeProvider';
import { SessionDetailView } from '@/features/workouts/SessionDetailView';
import { WorkoutEditorView } from '@/features/workouts/WorkoutEditorView';
import { apiClient } from '@/lib/api';
import { parseApiError } from '@/lib/api-error';
import { BottomSheet } from '@/ui/primitives/BottomSheet';
import { Button } from '@/ui/primitives/Button';
import { Dialog } from '@/ui/primitives/Dialog';
import { IconButton } from '@/ui/primitives/IconButton';
import { LoadError } from '@/ui/primitives/LoadError';
import { Skeleton, SkeletonGroup } from '@/ui/primitives/Skeleton';
import { Screen } from '@/ui/shell/Screen';
import { LINE_WIDTH, RADIUS, SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

const LOAD_ERROR = 'Unable to load workout session. Check your connection and try again.';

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
  const { palette, derived } = useTheme().firstLight;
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
        } else if (result.response?.status === 401) {
          return;
        } else {
          setLoadError(parseApiError(result.error, LOAD_ERROR).message);
        }
        setLoading(false);
      } catch (err) {
        if (isCancelled()) {
          return;
        }
        setLoadError(parseApiError(err, LOAD_ERROR).message);
        setLoading(false);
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

  const renderContent = () => {
    if (!session) {
      return (
        <Screen testID="workout-detail-screen">
          <View style={styles.header}>
            <IconButton
              testID="workout-detail-back-button"
              icon="back"
              label="Back to history"
              onPress={handleBackAction}
            />
            <Text
              accessibilityRole="header"
              style={[TYPE_ROLES.heading, styles.fill, { color: palette.ink }]}
            >
              Workout session
            </Text>
          </View>

          <LoadError
            testID="workout-detail-load-error"
            message={loadError}
            onRetry={handleRetryLoad}
          />

          {loading ? (
            <SkeletonGroup
              testID="workout-detail-loading"
              label="Loading workout session"
              style={styles.skeleton}
            >
              <Skeleton width="60%" height={20} />
              <Skeleton height={96} />
              <Skeleton height={140} />
              <Skeleton height={140} />
            </SkeletonGroup>
          ) : null}
        </Screen>
      );
    }

    if (isEditing) {
      return (
        <WorkoutEditorView
          testID="workout-detail-screen"
          title="Edit Workout"
          backTestID="workout-detail-back-button"
          backLabel={isClonedDraft ? 'Back to history' : 'Cancel editing'}
          backDisabled={isMutating}
          onBack={handleBackAction}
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
                  { backgroundColor: derived.glass, borderColor: derived.lineStrong },
                ]}
              >
                <Text style={[TYPE_ROLES.body, styles.clonedMessage, { color: palette.ink }]}>
                  Session duplicated · Edit below or Discard
                </Text>
                <Button
                  testID="workout-cloned-discard-button"
                  label="Discard"
                  variant="danger"
                  size="sm"
                  loading={deleting}
                  disabled={isMutating}
                  onPress={() => void handleDelete()}
                />
              </View>
            ) : undefined
          }
        />
      );
    }

    return (
      <SessionDetailView
        session={session}
        unitSystem={unitSystem}
        justSaved={justSaved}
        mutationError={mutationError}
        onDismissMutationError={() => setMutationError(null)}
        busy={isMutating}
        duplicating={duplicating}
        onBack={handleBackAction}
        onEdit={() => {
          setMutationError(null);
          changeEditing(true);
        }}
        onDuplicate={() => void handleDuplicate()}
        onDelete={() => setDeleteConfirmVisible(true)}
        onSaveAsTemplate={() =>
          router.push(
            `/(app)/workouts/templates/new?from_session=${encodeURIComponent(session.id)}` as Href,
          )
        }
        onOpenExercise={(exerciseId) =>
          router.push(`/(app)/workouts/insights/${exerciseId}` as Href)
        }
      />
    );
  };

  return (
    <>
      <Stack.Screen
        options={{
          gestureEnabled: !(Boolean(session) && isEditing && (isClonedDraft || dirty)),
        }}
      />

      {renderContent()}

      <Dialog
        testID="workout-discard-changes"
        visible={discardVisible}
        title="Discard your changes?"
        message="The saved session stays as it was."
        cancelLabel="Keep editing"
        confirmLabel="Discard"
        onCancel={() => setDiscardVisible(false)}
        onConfirm={() => {
          setDiscardVisible(false);
          setMutationError(null);
          changeEditing(false);
        }}
      />

      <Dialog
        testID="workout-delete-confirm-modal"
        visible={deleteConfirmVisible}
        title="Delete workout session?"
        message="This permanently removes the session and its sets. Personal records will recalculate automatically."
        cancelLabel="Cancel"
        confirmLabel="Delete"
        onCancel={() => {
          if (!deleting) {
            setDeleteConfirmVisible(false);
          }
        }}
        onConfirm={() => void handleDelete()}
      />

      {/* Closing the sheet means continue editing: US-0033 decision 2. */}
      <BottomSheet
        testID="workout-clone-back-guard-modal"
        visible={cloneBackGuardVisible}
        label="Leave duplicated session?"
        dismissible={!deleting}
        onClose={() => setCloneBackGuardVisible(false)}
      >
        <Text accessibilityRole="header" style={[TYPE_ROLES.heading, { color: palette.ink }]}>
          Leave duplicated session?
        </Text>
        <Text style={[TYPE_ROLES.body, { color: palette.inkSecondary }]}>
          Choose whether to keep this duplicated session, discard it permanently, or continue
          editing.
        </Text>
        <Button
          testID="clone-guard-continue"
          label="Continue editing"
          disabled={deleting}
          onPress={() => setCloneBackGuardVisible(false)}
        />
        <Button
          testID="clone-guard-keep"
          label="Keep as-is"
          variant="secondary"
          disabled={deleting}
          onPress={() => {
            setCloneBackGuardVisible(false);
            navigateToHistory();
          }}
        />
        <Button
          testID="clone-guard-discard"
          label="Discard clone"
          variant="danger"
          loading={deleting}
          disabled={deleting}
          onPress={() => void handleDelete()}
        />
      </BottomSheet>
    </>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  fill: {
    flex: 1,
  },
  skeleton: {
    gap: SPACING.lg,
  },
  // The button wraps under the message at large text sizes.
  clonedBanner: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: SPACING.md,
    padding: SPACING.lg,
    borderWidth: LINE_WIDTH,
    borderRadius: RADIUS.card,
  },
  clonedMessage: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 180,
  },
});
