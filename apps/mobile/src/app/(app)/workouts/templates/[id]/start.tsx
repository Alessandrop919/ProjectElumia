import type { WorkoutTemplateDetailResponse } from '@elumia/api-client';
import { getWorkoutTemplate } from '@elumia/api-client';
import { type Href, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/features/auth/AuthProvider';
import { useTheme } from '@/features/theme/ThemeProvider';
import { startLiveWorkout } from '@/features/workouts/live-workout';
import { liveWorkoutStore } from '@/features/workouts/live-workout-store';
import { apiClient } from '@/lib/api';
import { parseApiError } from '@/lib/api-error';
import { EmptyState } from '@/ui/primitives/EmptyState';
import { IconButton } from '@/ui/primitives/IconButton';
import { LoadError } from '@/ui/primitives/LoadError';
import { Skeleton, SkeletonGroup } from '@/ui/primitives/Skeleton';
import { Screen } from '@/ui/shell/Screen';
import { SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

const LOAD_ERROR = 'Unable to load template. Check your connection and try again.';

export default function StartTemplateScreen() {
  const router = useRouter();
  const { palette } = useTheme().firstLight;
  const { me, session } = useAuth();
  const userId = session?.user.id;
  // Not known until `me` has loaded; the workout keeps the unit it starts with.
  const unitSystem = me ? (me.profile?.unit_system ?? 'metric') : undefined;
  const params = useLocalSearchParams<{ id: string }>();
  const templateId = (Array.isArray(params.id) ? params.id[0] : params.id) ?? '';

  const [template, setTemplate] = useState<WorkoutTemplateDetailResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  // Only the newest request may write state (retry).
  const requestRef = useRef(0);
  const leftRef = useRef(false);

  const load = useCallback(async () => {
    const request = ++requestRef.current;
    setLoadError(null);
    try {
      const result = await getWorkoutTemplate({
        client: apiClient,
        path: { template_id: templateId },
      });
      if (request !== requestRef.current || result.response?.status === 401) {
        return;
      }
      if (result.data) {
        setTemplate(result.data);
        return;
      }
      if (result.response?.status === 404) {
        setNotFound(true);
        return;
      }
      setLoadError(parseApiError(result.error, LOAD_ERROR).message);
    } catch (err) {
      if (request === requestRef.current) {
        setLoadError(parseApiError(err, LOAD_ERROR).message);
      }
    }
  }, [templateId]);

  useEffect(() => {
    // With a workout in progress the template is not needed.
    if (!userId || liveWorkoutStore.load(userId)) return;
    void Promise.resolve().then(load);
    return () => {
      requestRef.current += 1;
    };
  }, [load, userId]);

  // Only while focused: a late load must not replace a screen the user has moved to.
  useFocusEffect(
    useCallback(() => {
      if (!userId || leftRef.current) return;
      if (!liveWorkoutStore.load(userId)) {
        if (!template || !unitSystem) return;
        liveWorkoutStore.start(userId, startLiveWorkout({ unitSystem, template }, Date.now()));
      }
      leftRef.current = true;
      router.replace('/(app)/workouts/live' as Href);
    }, [router, template, unitSystem, userId]),
  );

  const leave = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(app)/workouts?view=templates' as Href);
    }
  };

  return (
    <Screen testID="template-start-screen">
      <View style={styles.header}>
        <IconButton testID="template-start-back-button" icon="back" label="Back" onPress={leave} />
        <Text
          accessibilityRole="header"
          style={[TYPE_ROLES.heading, styles.fill, { color: palette.ink }]}
        >
          Start template
        </Text>
      </View>

      <LoadError
        testID="template-start-load-error"
        message={loadError}
        onRetry={() => void load()}
      />

      {notFound ? (
        <EmptyState
          testID="template-start-not-found"
          title="Template not found"
          description="It may have been deleted."
        />
      ) : loadError ? null : (
        <SkeletonGroup
          testID="template-start-loading"
          label="Loading template"
          style={styles.skeleton}
        >
          <Skeleton height={120} />
          <Skeleton height={120} />
        </SkeletonGroup>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  skeleton: {
    gap: SPACING.lg,
  },
});
