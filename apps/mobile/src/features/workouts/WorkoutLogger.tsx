import type {
  WorkoutSessionCreateRequest,
  WorkoutTemplateDetailResponse,
} from '@elumia/api-client';
import { createWorkout } from '@elumia/api-client';
import { type Href, Stack, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { BackHandler, Platform, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/Button';
import { parseApiError } from '@/components/ErrorBanner';
import { useAuth } from '@/features/auth/AuthProvider';
import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES, TABULAR_NUMS } from '@/features/theme/tokens';
import { ConfirmModal } from '@/features/workouts/ConfirmModal';
import { WorkoutEditor } from '@/features/workouts/WorkoutEditor';
import { apiClient } from '@/lib/api';

export interface WorkoutLoggerProps {
  /** Pre-fills the form; the saved session then records the template as its origin. */
  template?: WorkoutTemplateDetailResponse;
}

export function WorkoutLogger({ template }: WorkoutLoggerProps) {
  const router = useRouter();
  const { me } = useAuth();
  const { colors } = useTheme();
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
    <SafeAreaView
      testID="new-workout-screen"
      style={[styles.safeArea, { backgroundColor: colors.void }]}
    >
      <Stack.Screen options={{ gestureEnabled: !dirty }} />
      <View style={[styles.topBar, { borderBottomColor: colors.hairline }]}>
        <View style={styles.topBarInner}>
          <Button
            label="← Back"
            variant="ghost"
            size="sm"
            disabled={submitting}
            testID="new-workout-back-button"
            onPress={handleBack}
          />
          <View style={styles.titleBlock}>
            <Text style={[styles.kicker, { color: colors.inkMuted }]}>
              LOGGER // HYBRID SESSION
            </Text>
            <Text accessibilityRole="header" style={[styles.title, { color: colors.inkPrimary }]}>
              Log Workout
            </Text>
          </View>
        </View>
      </View>

      <WorkoutEditor
        mode="create"
        template={template}
        unitSystem={unitSystem}
        submitting={submitting}
        bannerError={bannerError}
        onDismissBannerError={() => setBannerError(null)}
        onSubmit={handleSubmit}
        onDirtyChange={setDirty}
      />

      <ConfirmModal
        visible={discardVisible}
        code="GUARD // UNSAVED INPUT"
        title="Discard this workout?"
        body="What you entered has not been saved."
        cancelLabel="Keep editing"
        confirmLabel="Discard"
        testIDPrefix="workout-discard-changes"
        onCancel={() => setDiscardVisible(false)}
        onConfirm={() => {
          setDiscardVisible(false);
          leave();
        }}
      />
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
    gap: 12,
  },
  titleBlock: {
    flex: 1,
    gap: 2,
  },
  kicker: {
    fontFamily: FONT_FAMILIES.monoMedium,
    fontSize: 10,
    lineHeight: 14,
    letterSpacing: 0.7,
    ...TABULAR_NUMS,
  },
  title: {
    fontFamily: FONT_FAMILIES.sansSemiBold,
    fontSize: 18,
    lineHeight: 24,
  },
});
