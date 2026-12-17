import { type ExternalActivityResponse, getExternalActivity } from '@elumia/api-client';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { ErrorBanner, parseApiError } from '@/components/ErrorBanner';
import { ObservatoryCard } from '@/components/ObservatoryCard';
import { ScreenContainer } from '@/components/ScreenContainer';
import { TelemetryTag } from '@/components/TelemetryTag';
import { useAuth } from '@/features/auth/AuthProvider';
import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES, TABULAR_NUMS } from '@/features/theme/tokens';
import { formatDistance, formatDuration } from '@/features/workouts/units';
import { apiClient } from '@/lib/api';

import { getActivityLabel, SAMSUNG_HEALTH_LABEL } from './activity-labels';
import { formatOffsetDateTime } from './format-offset-time';

const LOAD_ERROR = 'Unable to load this activity. Check your connection and try again.';
const EMPTY = '—';

function formatOffset(minutes: number): string {
  const sign = minutes < 0 ? '-' : '+';
  const abs = Math.abs(minutes);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `UTC${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

function Row({ label, value, testID }: { label: string; value: string; testID: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.row}>
      <Text style={[styles.label, { color: colors.inkMuted }]}>{label}</Text>
      <Text style={[styles.value, { color: colors.inkPrimary }]} testID={testID}>
        {value}
      </Text>
    </View>
  );
}

/** Read-only: it deliberately offers no edit, duplicate, save-as-template or delete action. */
export function ExternalActivityDetail() {
  const router = useRouter();
  const { me } = useAuth();
  const { id } = useLocalSearchParams<{ id: string }>();
  const unitSystem = me?.profile?.unit_system ?? 'metric';
  const [activity, setActivity] = useState<ExternalActivityResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const requestRef = useRef(0);

  const load = useCallback(async () => {
    const request = ++requestRef.current;
    setError(null);
    try {
      const result = await getExternalActivity({ client: apiClient, path: { record_id: id } });
      if (request !== requestRef.current) {
        return;
      }
      if (result.data) {
        setActivity(result.data);
      } else if (result.response?.status !== 401) {
        setError(parseApiError(result.error, LOAD_ERROR).message);
      }
    } catch (err) {
      if (request === requestRef.current) {
        setError(parseApiError(err, LOAD_ERROR).message);
      }
    }
  }, [id]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const number = (value: number | null, suffix = '') =>
    value == null ? EMPTY : `${value}${suffix}`;

  return (
    <ScreenContainer
      centered={false}
      title={activity ? getActivityLabel(activity.activity_type) : 'Activity'}
      testID="external-activity-screen"
    >
      <Button
        label="Back"
        variant="ghost"
        size="sm"
        testID="external-activity-back"
        onPress={() => router.back()}
        style={styles.back}
      />

      <ErrorBanner message={error} onRetry={() => void load()} testID="external-activity-error" />

      {!activity && !error ? (
        <ActivityIndicator testID="external-activity-loading" size="small" />
      ) : null}

      {activity ? (
        <ObservatoryCard
          code="EXTERNAL ACTIVITY"
          testID="external-activity-card"
          headerRight={
            <TelemetryTag
              value={SAMSUNG_HEALTH_LABEL}
              tone="accent"
              testID="external-activity-source"
            />
          }
        >
          <Row
            label="Type"
            value={getActivityLabel(activity.activity_type)}
            testID="external-activity-type"
          />
          <Row
            label="Samsung type code"
            value={String(activity.source_type_code)}
            testID="external-activity-type-code"
          />
          <Row
            label="Start"
            value={formatOffsetDateTime(activity.start_at, activity.utc_offset_minutes)}
            testID="external-activity-start"
          />
          <Row
            label="End"
            value={formatOffsetDateTime(activity.end_at, activity.utc_offset_minutes)}
            testID="external-activity-end"
          />
          <Row
            label="Time offset"
            value={formatOffset(activity.utc_offset_minutes)}
            testID="external-activity-offset"
          />
          <Row
            label="Duration"
            value={
              activity.duration_seconds == null ? EMPTY : formatDuration(activity.duration_seconds)
            }
            testID="external-activity-duration"
          />
          <Row
            label="Distance"
            value={
              activity.distance_km == null ? EMPTY : formatDistance(activity.distance_km, unitSystem)
            }
            testID="external-activity-distance"
          />
          <Row
            label="Calories"
            value={number(activity.calories_kcal, ' kcal')}
            testID="external-activity-calories"
          />
          <Row
            label="Heart rate avg"
            value={number(activity.heart_rate_avg, ' bpm')}
            testID="external-activity-hr-avg"
          />
          <Row
            label="Heart rate min"
            value={number(activity.heart_rate_min, ' bpm')}
            testID="external-activity-hr-min"
          />
          <Row
            label="Heart rate max"
            value={number(activity.heart_rate_max, ' bpm')}
            testID="external-activity-hr-max"
          />
        </ObservatoryCard>
      ) : null}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  back: { alignSelf: 'flex-start' },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  label: {
    fontFamily: FONT_FAMILIES.sansRegular,
    fontSize: 13,
    lineHeight: 18,
  },
  value: {
    fontFamily: FONT_FAMILIES.monoMedium,
    fontSize: 13,
    lineHeight: 18,
    ...TABULAR_NUMS,
  },
});
