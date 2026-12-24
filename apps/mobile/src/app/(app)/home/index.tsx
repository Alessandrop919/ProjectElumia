import type { WorkoutSummaryResponse } from '@elumia/api-client';
import { getWorkoutSummary } from '@elumia/api-client';
import { type Href, useFocusEffect, useNavigation, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { ElumiaLogo } from '@/components/ElumiaLogo';
import { ErrorBanner, parseApiError } from '@/components/ErrorBanner';
import { ObservatoryCard } from '@/components/ObservatoryCard';
import { ScreenContainer } from '@/components/ScreenContainer';
import { TelemetryTag } from '@/components/TelemetryTag';
import { UserAvatar } from '@/components/UserAvatar';
import { useAuth } from '@/features/auth/AuthProvider';
import { DailyNutritionCard } from '@/features/nutrition/DailyNutritionCard';
import { WeeklyAlignmentHeroCard } from '@/features/observatory/WeeklyAlignmentHeroCard';
import { useTheme } from '@/features/theme/ThemeProvider';
import {
  FONT_FAMILIES,
  getSpaceThemeMeta,
  TABULAR_NUMS,
  THEME_MODES,
} from '@/features/theme/tokens';
import { openHistory } from '@/features/workouts/open-history';
import { formatDistance, formatVolume, type UnitSystem } from '@/features/workouts/units';
import { apiClient } from '@/lib/api';

const SUMMARY_ERROR = 'Unable to load your weekly summary. Check your connection and try again.';

function WeeklySummaryCard({ unitSystem }: { unitSystem: UnitSystem }) {
  const router = useRouter();
  const navigation = useNavigation();
  const { colors } = useTheme();
  const [summary, setSummary] = useState<WorkoutSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestRef = useRef(0);

  const loadSummary = useCallback(async () => {
    const request = ++requestRef.current;
    try {
      const result = await getWorkoutSummary({ client: apiClient });
      if (request !== requestRef.current) {
        return;
      }
      if (result.data) {
        setSummary(result.data);
        setError(null);
      } else if (result.response?.status !== 401) {
        setError(parseApiError(result.error, SUMMARY_ERROR).message);
      }
    } catch (err) {
      if (request === requestRef.current) {
        setError(parseApiError(err, SUMMARY_ERROR).message);
      }
    } finally {
      if (request === requestRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void Promise.resolve().then(loadSummary);
    }, [loadSummary]),
  );

  const retry = () => {
    setError(null);
    setLoading(true);
    void loadSummary();
  };

  const isEmpty = summary != null && summary.sessions_count === 0;
  const valueColor = !summary || isEmpty ? colors.inkMuted : colors.inkPrimary;
  const metrics = [
    { key: 'sessions', label: 'SESSIONS', value: summary ? String(summary.sessions_count) : '—' },
    {
      key: 'volume',
      label: 'VOLUME',
      value: summary ? formatVolume(summary.total_volume_kg, unitSystem) : '—',
    },
    {
      key: 'distance',
      label: 'DISTANCE',
      value: summary ? formatDistance(summary.total_distance_km, unitSystem) : '—',
    },
  ];
  const lastSession = summary?.last_session ?? null;

  return (
    <ObservatoryCard
      code="SEC.02 // WEEKLY TELEMETRY"
      telemetry={summary ? `${summary.week_start_date} .. ${summary.week_end_date}` : undefined}
      testID="home-weekly-summary-card"
    >
      {error ? <ErrorBanner message={error} onRetry={retry} testID="home-weekly-error" /> : null}

      {loading && !summary ? (
        <View style={styles.loadingRow} testID="home-weekly-loading">
          <ActivityIndicator size="small" color={colors.brandAmber} />
          <Text style={[styles.hintText, { color: colors.inkSecondary }]}>
            SYNCING TELEMETRY...
          </Text>
        </View>
      ) : null}

      {summary ? (
        <View style={styles.tagRow}>
          {isEmpty ? (
            <TelemetryTag
              label="status"
              value="awaiting log"
              tone="muted"
              testID="home-weekly-status-tag"
            />
          ) : null}
          <TelemetryTag
            label="streak"
            value={`${summary.weekly_streak_weeks}w`}
            tone={summary.weekly_streak_weeks > 0 ? 'accent' : 'muted'}
            testID="home-weekly-streak-tag"
          />
          {summary.pr_count_this_week > 0 ? (
            <TelemetryTag
              label="pr"
              value={`★ ${summary.pr_count_this_week}`}
              tone="amber"
              testID="home-weekly-pr-tag"
            />
          ) : null}
        </View>
      ) : null}

      <View style={[styles.kpiGrid, { borderColor: colors.hairline }]}>
        {metrics.map((metric, index) => (
          <View
            key={metric.key}
            style={[
              styles.kpiCell,
              { backgroundColor: colors.surface },
              index > 0 && { borderLeftWidth: 1, borderLeftColor: colors.hairline },
            ]}
          >
            <Text style={[styles.kpiLabel, { color: colors.inkMuted }]}>{metric.label}</Text>
            <Text
              testID={`home-weekly-${metric.key}`}
              style={[styles.kpiValue, { color: valueColor }]}
            >
              {metric.value}
            </Text>
          </View>
        ))}
      </View>

      {isEmpty ? (
        <Text style={[styles.hintText, { color: colors.inkSecondary }]}>
          No sessions logged this week. Log one to start the signal.
        </Text>
      ) : null}

      {lastSession ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Open last session ${lastSession.title}`}
          testID="home-weekly-last-button"
          onPress={() => router.navigate(`/(app)/workouts/${lastSession.id}` as Href, { withAnchor: true })}
          style={({ pressed }) => [
            styles.lastRow,
            {
              borderColor: colors.hairline,
              backgroundColor: pressed ? colors.elevated : colors.surface,
            },
          ]}
        >
          <Text numberOfLines={1} style={[styles.lastText, { color: colors.inkPrimary }]}>
            {`LAST · ${lastSession.title}`}
          </Text>
          <Text style={[styles.lastText, { color: colors.brandAmber }]}>→</Text>
        </Pressable>
      ) : null}

      <View style={styles.actionRow}>
        <Button
          label="+ Log Workout"
          testID="home-log-workout-button"
          onPress={() => router.navigate('/(app)/workouts/new' as Href, { withAnchor: true })}
          style={styles.actionPrimary}
        />
        <Button
          label="History"
          variant="secondary"
          testID="home-history-button"
          onPress={() => openHistory(router, navigation.getParent()?.getState())}
        />
      </View>
    </ObservatoryCard>
  );
}

export default function HomeScreen() {
  const router = useRouter();
  const { me, session } = useAuth();
  const { themeMode, darkTheme, lightTheme, activeThemeId, colors } = useTheme();

  const profile = me?.profile ?? null;
  const displayName = profile?.display_name?.trim() || 'there';
  const email = session?.user?.email ?? null;

  const themeLabel =
    THEME_MODES.find((option) => option.id === themeMode)?.label ?? 'System';
  const activeThemeMeta = getSpaceThemeMeta(activeThemeId);
  const darkThemeMeta = getSpaceThemeMeta(darkTheme);
  const lightThemeMeta = getSpaceThemeMeta(lightTheme);
  const unitSystemLabel = profile?.unit_system === 'imperial' ? 'Imperial' : 'Metric';

  return (
    <ScreenContainer
      centered={false}
      header={<ElumiaLogo size={28} testID="home-logo" />}
      testID="home-screen"
    >
      <View style={styles.welcomeHeader}>
        <UserAvatar
          avatarUrl={profile?.avatar_url}
          displayName={profile?.display_name ?? ''}
          size={56}
          testID="home-avatar"
        />
        <View style={styles.welcomeTextGroup}>
          <Text
            accessibilityRole="header"
            testID="home-greeting"
            style={[styles.greetingText, { color: colors.inkPrimary }]}
          >
            Welcome back, {displayName}
          </Text>
          {email ? (
            <Text testID="home-email" style={[styles.emailText, { color: colors.inkSecondary }]}>
              {email}
            </Text>
          ) : null}
        </View>
      </View>

      <WeeklyAlignmentHeroCard />

      <DailyNutritionCard />

      <WeeklySummaryCard unitSystem={profile?.unit_system ?? 'metric'} />

      <ObservatoryCard
        code="SEC.03 // ACCOUNT & THEME"
        telemetry={activeThemeMeta.name.toUpperCase()}
        testID="home-preferences-card"
      >
        <View style={styles.summaryList}>
          <View style={[styles.summaryRow, { borderBottomColor: colors.hairline }]}>
            <Text style={[styles.summaryLabel, { color: colors.inkSecondary }]}>Locale</Text>
            <Text
              testID="home-pref-locale"
              style={[styles.summaryValue, { color: colors.inkPrimary }]}
            >
              {profile?.locale ?? 'en'}
            </Text>
          </View>

          <View style={[styles.summaryRow, { borderBottomColor: colors.hairline }]}>
            <Text style={[styles.summaryLabel, { color: colors.inkSecondary }]}>Timezone</Text>
            <Text
              testID="home-pref-timezone"
              style={[styles.summaryValue, { color: colors.inkPrimary }]}
            >
              {profile?.timezone ?? 'UTC'}
            </Text>
          </View>

          <View style={[styles.summaryRow, { borderBottomColor: colors.hairline }]}>
            <Text style={[styles.summaryLabel, { color: colors.inkSecondary }]}>Units</Text>
            <Text
              testID="home-pref-units"
              style={[styles.summaryValue, { color: colors.inkPrimary }]}
            >
              {unitSystemLabel}
            </Text>
          </View>

          <View style={[styles.summaryRow, { borderBottomColor: colors.hairline }]}>
            <Text style={[styles.summaryLabel, { color: colors.inkSecondary }]}>Theme mode</Text>
            <Text
              testID="home-pref-theme"
              style={[styles.summaryValue, { color: colors.inkPrimary }]}
            >
              {themeLabel}
            </Text>
          </View>

          <View style={[styles.summaryRow, { borderBottomColor: colors.hairline }]}>
            <Text style={[styles.summaryLabel, { color: colors.inkSecondary }]}>
              Dark observatory
            </Text>
            <View style={styles.themeValueRow}>
              <View
                testID="home-pref-dark-theme-dot"
                style={[
                  styles.themeSwatchDot,
                  {
                    backgroundColor: darkThemeMeta.colors.accentPrimary,
                    borderColor: colors.borderStrong,
                  },
                ]}
              />
              <Text
                testID="home-pref-dark-theme"
                style={[styles.summaryValue, { color: colors.inkPrimary }]}
              >
                {darkThemeMeta.name}
              </Text>
            </View>
          </View>

          <View style={[styles.summaryRow, styles.summaryRowLast]}>
            <Text style={[styles.summaryLabel, { color: colors.inkSecondary }]}>
              Light ephemeris
            </Text>
            <View style={styles.themeValueRow}>
              <View
                testID="home-pref-light-theme-dot"
                style={[
                  styles.themeSwatchDot,
                  {
                    backgroundColor: lightThemeMeta.colors.accentPrimary,
                    borderColor: colors.borderStrong,
                  },
                ]}
              />
              <Text
                testID="home-pref-light-theme"
                style={[styles.summaryValue, { color: colors.inkPrimary }]}
              >
                {lightThemeMeta.name}
              </Text>
            </View>
          </View>
        </View>

        <Button
          label="Customize profile & appearance"
          variant="secondary"
          family="wireframe"
          testID="home-open-profile-button"
          onPress={() => router.navigate('/(app)/profile')}
        />
      </ObservatoryCard>

    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  welcomeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  welcomeTextGroup: {
    flex: 1,
    gap: 4,
  },
  greetingText: {
    fontFamily: FONT_FAMILIES.sansSemiBold,
    fontSize: 22,
    lineHeight: 28,
  },
  emailText: {
    fontFamily: FONT_FAMILIES.monoRegular,
    fontSize: 13,
    lineHeight: 18,
    ...TABULAR_NUMS,
  },
  summaryList: {
    gap: 0,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    borderBottomWidth: 1,
    paddingVertical: 8,
  },
  summaryRowLast: {
    borderBottomWidth: 0,
  },
  summaryLabel: {
    fontFamily: FONT_FAMILIES.sansRegular,
    fontSize: 14,
    lineHeight: 20,
  },
  summaryValue: {
    fontFamily: FONT_FAMILIES.monoMedium,
    fontSize: 13,
    lineHeight: 18,
    ...TABULAR_NUMS,
  },
  themeValueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  themeSwatchDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 1,
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  hintText: {
    fontFamily: FONT_FAMILIES.sansRegular,
    fontSize: 13,
    lineHeight: 18,
  },
  tagRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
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
  kpiLabel: {
    fontFamily: FONT_FAMILIES.monoMedium,
    fontSize: 10,
    lineHeight: 14,
    letterSpacing: 0.6,
    ...TABULAR_NUMS,
  },
  kpiValue: {
    fontFamily: FONT_FAMILIES.monoSemiBold,
    fontSize: 15,
    lineHeight: 20,
    ...TABULAR_NUMS,
  },
  lastRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    minHeight: 40,
    borderWidth: 1,
    borderRadius: 2,
    paddingHorizontal: 10,
  },
  lastText: {
    flexShrink: 1,
    fontFamily: FONT_FAMILIES.monoMedium,
    fontSize: 13,
    lineHeight: 18,
    ...TABULAR_NUMS,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 10,
  },
  actionPrimary: {
    flex: 1,
  },
});
