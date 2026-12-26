import type {
  WorkoutSessionCreateRequest,
  WorkoutTemplateDetailResponse,
} from '@elumia/api-client';
import { createWorkout } from '@elumia/api-client';
import { type Href, Stack, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { BackHandler, Platform } from 'react-native';

import { useAuth } from '@/features/auth/AuthProvider';
import { WorkoutEditorView } from '@/features/workouts/WorkoutEditorView';
import { apiClient } from '@/lib/api';
import { parseApiError } from '@/lib/api-error';
import { Dialog } from '@/ui/primitives/Dialog';

export interface WorkoutLoggerProps {
  /** Pre-fills the form; the saved session then records the template as its origin. */
  template?: WorkoutTemplateDetailResponse;
}

export function WorkoutLogger({ template }: WorkoutLoggerProps) {
  const router = useRouter();
  const { me } = useAuth();
  const unitSystem = me?.profile?.unit_system ?? 'metric';

  const [submitting, setSubmitting] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const inFlightRef = useRef(false);
  const navigatingRef = useRef(false);
  const [dirty, setDirty] = useState(false);
  const [discardVisible, setDiscardVisible] = useState(false);

  useEffect(() => {
    // react-native-web has no BackHandler and logs an error when it is used.
    if (Platform.OS === 'web') {
      return;
    }
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      // A save in flight: swallow Back, there is nothing safe to offer yet.
      if (inFlightRef.current) {
        return true;
      }
      if (!dirty || navigatingRef.current) {
        return false;
      }
      setDiscardVisible(true);
      return true;
    });
    return () => subscription.remove();
  }, [dirty]);

  const handleSubmit = async (payload: WorkoutSessionCreateRequest) => {
    if (inFlightRef.current || navigatingRef.current) {
      return;
    }

    inFlightRef.current = true;
    setSubmitting(true);
    setBannerError(null);

    try {
      const result = await createWorkout({
        client: apiClient,
        body: payload,
      });

      if (result.data) {
        navigatingRef.current = true;
        router.replace(`/(app)/workouts/${result.data.id}?saved=1` as Href);
        return;
      }

      if (result.response?.status === 401) {
        return;
      }

      const parsed = parseApiError(
        result.error,
        'Unable to save workout. Check your connection and try again.',
      );
      setBannerError(parsed.message);
    } catch (err) {
      const parsed = parseApiError(
        err,
        'Unable to save workout. Check your connection and try again.',
      );
      setBannerError(parsed.message);
    } finally {
      if (!navigatingRef.current) {
        inFlightRef.current = false;
        setSubmitting(false);
      }
    }
  };

  const leave = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(app)/home' as Href);
    }
  };

  const handleBack = () => {
    if (dirty) {
      setDiscardVisible(true);
      return;
    }
    leave();
  };

  return (
    <>
      <Stack.Screen options={{ gestureEnabled: !dirty }} />

      <WorkoutEditorView
        testID="new-workout-screen"
        title="Log Workout"
        backTestID="new-workout-back-button"
        onBack={handleBack}
        template={template}
        unitSystem={unitSystem}
        submitting={submitting}
        bannerError={bannerError}
        onDismissBannerError={() => setBannerError(null)}
        onSubmit={handleSubmit}
        onDirtyChange={setDirty}
      />

      <Dialog
        testID="workout-discard-changes"
        visible={discardVisible}
        title="Discard this workout?"
        message="What you entered has not been saved."
        cancelLabel="Keep editing"
        confirmLabel="Discard"
        onCancel={() => setDiscardVisible(false)}
        onConfirm={() => {
          setDiscardVisible(false);
          leave();
        }}
      />
    </>
  );
}
