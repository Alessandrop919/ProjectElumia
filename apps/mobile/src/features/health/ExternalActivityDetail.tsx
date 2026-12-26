// First Light external activity detail: US-0033 AC-10, AC-11, AC-12.
import { type ExternalActivityResponse, getExternalActivity } from '@elumia/api-client';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/features/auth/AuthProvider';
import { useTheme } from '@/features/theme/ThemeProvider';
import { formatDistance, formatDuration } from '@/features/workouts/units';
import { apiClient } from '@/lib/api';
import { parseApiError } from '@/lib/api-error';
import { IconButton } from '@/ui/primitives/IconButton';
import { LoadError } from '@/ui/primitives/LoadError';
import { Skeleton, SkeletonGroup } from '@/ui/primitives/Skeleton';
import { Screen } from '@/ui/shell/Screen';
import { LINE_WIDTH, MIN_TOUCH_TARGET, RADIUS, SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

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
  const { palette } = useTheme().firstLight;
  return (
    <View style={styles.row}>
      <Text style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}>{label}</Text>
      <Text testID={testID} style={[TYPE_ROLES.body, { color: palette.ink }]}>
        {value}
      </Text>
    </View>
  );
}

/** Read-only: it deliberately offers no edit, duplicate, save-as-template or delete action. */
export function ExternalActivityDetail() {
  const router = useRouter();
  const { me } = useAuth();
  const { palette, derived } = useTheme().firstLight;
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
    <Screen testID="external-activity-screen">
      <View style={styles.header}>
        <IconButton
          testID="external-activity-back"
          icon="back"
          label="Back to workouts"
          onPress={() => router.back()}
        />
        <Text
          accessibilityRole="header"
          style={[TYPE_ROLES.heading, styles.title, { color: palette.ink }]}
        >
          {activity ? getActivityLabel(activity.activity_type) : 'Activity'}
        </Text>
      </View>

      <LoadError testID="external-activity-error" message={error} onRetry={() => void load()} />

      {!activity && !error ? (
        <SkeletonGroup
          testID="external-activity-loading"
          label="Loading activity"
          style={styles.skeletons}
        >
          <Skeleton height={MIN_TOUCH_TARGET} />
          <Skeleton height={240} />
        </SkeletonGroup>
      ) : null}

      {activity ? (
        <View
          testID="external-activity-card"
          style={[styles.card, { backgroundColor: derived.glass, borderColor: derived.lineStrong }]}
        >
          <View testID="external-activity-source">
            <Text
              testID="external-activity-source-text"
              style={[TYPE_ROLES.label, { color: palette.ink }]}
            >
              {SAMSUNG_HEALTH_LABEL}
            </Text>
          </View>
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
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  title: { flex: 1 },
  skeletons: { gap: SPACING.md },
  card: {
    padding: SPACING.lg,
    gap: SPACING.md,
    borderRadius: RADIUS.card,
    borderWidth: LINE_WIDTH,
  },
  // Wraps at large text sizes instead of clipping.
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
});
