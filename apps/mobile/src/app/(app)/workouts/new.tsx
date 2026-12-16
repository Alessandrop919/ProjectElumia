import type { WorkoutSessionWriteRequest } from '@elumia/api-client';
import { createWorkout } from '@elumia/api-client';
import { type Href, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/Button';
import { parseApiError } from '@/components/ErrorBanner';
import { useAuth } from '@/features/auth/AuthProvider';
import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES, TABULAR_NUMS } from '@/features/theme/tokens';
import { WorkoutEditor } from '@/features/workouts/WorkoutEditor';
import { apiClient } from '@/lib/api';

export default function NewWorkoutScreen() {
  const router = useRouter();
  const { me } = useAuth();
  const { colors } = useTheme();
  const unitSystem = me?.profile?.unit_system ?? 'metric';

  const [submitting, setSubmitting] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const inFlightRef = useRef(false);
  const navigatingRef = useRef(false);

  const handleSubmit = async (payload: WorkoutSessionWriteRequest) => {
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

  return (
    <SafeAreaView
      testID="new-workout-screen"
      style={[styles.safeArea, { backgroundColor: colors.void }]}
    >
      <View style={[styles.topBar, { borderBottomColor: colors.hairline }]}>
        <View style={styles.topBarInner}>
          <Button
            label="← Back"
            variant="ghost"
            size="sm"
            disabled={submitting}
            testID="new-workout-back-button"
            onPress={() => router.back()}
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
        unitSystem={unitSystem}
        submitting={submitting}
        bannerError={bannerError}
        onDismissBannerError={() => setBannerError(null)}
        onSubmit={handleSubmit}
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
