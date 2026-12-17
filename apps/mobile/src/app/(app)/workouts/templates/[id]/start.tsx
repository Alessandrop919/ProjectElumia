import type { WorkoutTemplateDetailResponse } from '@elumia/api-client';
import { getWorkoutTemplate } from '@elumia/api-client';
import { type Href, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/Button';
import { ErrorBanner, parseApiError } from '@/components/ErrorBanner';
import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES } from '@/features/theme/tokens';
import { WorkoutLogger } from '@/features/workouts/WorkoutLogger';
import { apiClient } from '@/lib/api';

const LOAD_ERROR = 'Unable to load template. Check your connection and try again.';

export default function StartTemplateScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const params = useLocalSearchParams<{ id: string }>();
  const templateId = (Array.isArray(params.id) ? params.id[0] : params.id) ?? '';

  const [template, setTemplate] = useState<WorkoutTemplateDetailResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  // Only the newest request may write state (retry).
  const requestRef = useRef(0);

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
    void Promise.resolve().then(load);
    return () => {
      requestRef.current += 1;
    };
  }, [load]);

  // The editor builds its rows once: it is mounted only after the template has loaded.
  if (template) {
    return <WorkoutLogger template={template} />;
  }

  const leave = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(app)/workouts?view=templates' as Href);
    }
  };

  return (
    <SafeAreaView
      testID="template-start-screen"
      style={[styles.safeArea, { backgroundColor: colors.void }]}
    >
      <View style={[styles.topBar, { borderBottomColor: colors.hairline }]}>
        <View style={styles.topBarInner}>
          <Button
            label="← Back"
            variant="ghost"
            size="sm"
            testID="template-start-back-button"
            onPress={leave}
          />
        </View>
      </View>

      {notFound ? (
        <View style={styles.state} testID="template-start-not-found">
          <Text style={[styles.title, { color: colors.inkPrimary }]}>Template not found</Text>
          <Text style={[styles.body, { color: colors.inkSecondary }]}>
            It may have been deleted.
          </Text>
        </View>
      ) : loadError ? (
        <View style={styles.state}>
          <ErrorBanner
            message={loadError}
            onRetry={() => void load()}
            testID="template-start-load-error"
          />
        </View>
      ) : (
        <View style={styles.state} testID="template-start-loading">
          <ActivityIndicator size="small" color={colors.brandAmber} />
        </View>
      )}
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
  },
  state: {
    flex: 1,
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: 16,
  },
  title: {
    fontFamily: FONT_FAMILIES.sansSemiBold,
    fontSize: 16,
    lineHeight: 22,
  },
  body: {
    fontFamily: FONT_FAMILIES.sansRegular,
    fontSize: 13,
    lineHeight: 18,
  },
});
