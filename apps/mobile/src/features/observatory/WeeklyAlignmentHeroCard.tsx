import type { WeeklyObservatoryBriefingResponse } from '@elumia/api-client';
import { getWeeklyObservatoryBriefing } from '@elumia/api-client';
import { type Href, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { ErrorBanner, parseApiError } from '@/components/ErrorBanner';
import { ObservatoryCard } from '@/components/ObservatoryCard';
import { TelemetryTag } from '@/components/TelemetryTag';
import { AlignmentRing } from '@/features/observatory/AlignmentRing';
import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES, TABULAR_NUMS } from '@/features/theme/tokens';
import { apiClient } from '@/lib/api';

const BRIEFING_ERROR = 'Unable to load your weekly alignment. Check your connection and try again.';

function formatChange(delta: number | null): { label: string; value: string } {
  if (delta === null) {
    return { label: 'prev', value: 'n/a' };
  }
  return { label: 'delta', value: delta > 0 ? `+${delta}` : String(delta) };
}

export function WeeklyAlignmentHeroCard() {
  const router = useRouter();
  const { colors } = useTheme();
  const [briefing, setBriefing] = useState<WeeklyObservatoryBriefingResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestRef = useRef(0);

  const loadBriefing = useCallback(async () => {
    const request = ++requestRef.current;
    try {
      const result = await getWeeklyObservatoryBriefing({ client: apiClient });
      if (request !== requestRef.current) {
        return;
      }
      if (result.data) {
        setBriefing(result.data);
        setError(null);
      } else if (result.response?.status !== 401) {
        setError(parseApiError(result.error, BRIEFING_ERROR).message);
      }
    } catch (err) {
      if (request === requestRef.current) {
        setError(parseApiError(err, BRIEFING_ERROR).message);
      }
    } finally {
      if (request === requestRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void Promise.resolve().then(loadBriefing);
    }, [loadBriefing]),
  );

  const retry = () => {
    setError(null);
    setLoading(true);
    void loadBriefing();
  };

  const pillars = briefing
    ? [
        { key: 'train', label: 'TRAIN', ...briefing.training },
        { key: 'fuel', label: 'FUEL', ...briefing.nutrition },
        { key: 'recov', label: 'RECOV', ...briefing.recovery },
      ]
    : [];
  const formula = pillars
    .filter((pillar) => pillar.score !== null)
    .map((pillar) => `${pillar.effective_weight_pct}% ${pillar.label}`)
    .join(' · ');

  return (
    <ObservatoryCard
      code="OBS.00 // WEEKLY ALIGNMENT"
      telemetry={briefing ? `${briefing.week_start_date} .. ${briefing.week_end_date}` : undefined}
      testID="home-alignment-card"
    >
      {error ? <ErrorBanner message={error} onRetry={retry} testID="home-alignment-error" /> : null}

      {loading && !briefing ? (
        <View style={styles.loadingRow} testID="home-alignment-loading">
          <ActivityIndicator size="small" color={colors.brandAmber} />
          <Text style={[styles.hintText, { color: colors.inkSecondary }]}>
            SYNCING ALIGNMENT...
          </Text>
        </View>
      ) : null}

      {briefing ? (
        <Pressable
          accessibilityRole="button"
          accessibilityHint="Opens the weekly briefing"
          testID="home-alignment-open-button"
          onPress={() => router.navigate('/(app)/home/weekly-briefing' as Href)}
          style={({ pressed }) => [styles.content, pressed && { backgroundColor: colors.elevated }]}
        >
          <View style={styles.summaryRow}>
            <AlignmentRing
              score={briefing.alignment_score}
              delta={briefing.delta_vs_previous_week}
              testID="home-alignment-ring"
            />
            <View style={styles.tags}>
              <TelemetryTag
                {...formatChange(briefing.delta_vs_previous_week)}
                tone={briefing.delta_vs_previous_week === null ? 'muted' : 'accent'}
                testID="home-alignment-change-tag"
              />
              {briefing.is_current_week ? (
                <TelemetryTag
                  label="status"
                  value="in progress"
                  tone="amber"
                  testID="home-alignment-status-tag"
                />
              ) : null}
            </View>
          </View>

          {pillars.map((pillar) => (
            <View key={pillar.key} style={styles.pillarRow}>
              <Text style={[styles.pillarLabel, { color: colors.inkMuted }]}>{pillar.label}</Text>
              <View style={[styles.track, { backgroundColor: colors.hairline }]}>
                <View
                  testID={`home-alignment-${pillar.key}-bar`}
                  style={[
                    styles.fill,
                    { backgroundColor: colors.brandAmber, width: `${pillar.score ?? 0}%` },
                  ]}
                />
              </View>
              <Text
                testID={`home-alignment-${pillar.key}`}
                style={[
                  styles.pillarValue,
                  { color: pillar.score === null ? colors.inkMuted : colors.inkPrimary },
                ]}
              >
                {pillar.score === null
                  ? 'N/A'
                  : `${pillar.score} · ${pillar.effective_weight_pct}%`}
              </Text>
            </View>
          ))}

          {briefing.alignment_score === null ? (
            <Text
              testID="home-alignment-empty"
              style={[styles.hintText, { color: colors.inkSecondary }]}
            >
              No data for this week yet. Log a workout or a meal to start the score.
            </Text>
          ) : null}

          {formula ? (
            <Text
              testID="home-alignment-formula"
              style={[styles.footnote, { color: colors.inkSecondary }]}
            >
              {`FORMULA · ${formula}`}
            </Text>
          ) : null}
          <Text
            testID="home-alignment-targets"
            style={[styles.footnote, { color: colors.inkSecondary }]}
          >
            {`TARGETS · ${briefing.training.weekly_workout_target} workouts/week · ${briefing.recovery.steps.daily_step_target} steps/day`}
          </Text>
        </Pressable>
      ) : null}
    </ObservatoryCard>
  );
}

const styles = StyleSheet.create({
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
  content: {
    gap: 12,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  tags: {
    flex: 1,
    gap: 8,
  },
  pillarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  pillarLabel: {
    width: 44,
    fontFamily: FONT_FAMILIES.monoMedium,
    fontSize: 10,
    lineHeight: 14,
    letterSpacing: 0.6,
  },
  track: {
    flex: 1,
    height: 4,
  },
  fill: {
    height: 4,
  },
  pillarValue: {
    minWidth: 78,
    textAlign: 'right',
    fontFamily: FONT_FAMILIES.monoMedium,
    fontSize: 12,
    lineHeight: 16,
    ...TABULAR_NUMS,
  },
  footnote: {
    fontFamily: FONT_FAMILIES.monoRegular,
    fontSize: 11,
    lineHeight: 16,
    ...TABULAR_NUMS,
  },
});
