import type { NutritionDailySummaryResponse } from '@elumia/api-client';
import { getNutritionDailySummary } from '@elumia/api-client';
import { type Href, useFocusEffect, useNavigation, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { ErrorBanner, parseApiError } from '@/components/ErrorBanner';
import { ObservatoryCard } from '@/components/ObservatoryCard';
import { TelemetryTag } from '@/components/TelemetryTag';
import { formatMacroValue } from '@/features/nutrition/formatting';
import { openNutritionDiary } from '@/features/nutrition/open-nutrition-diary';
import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES, TABULAR_NUMS } from '@/features/theme/tokens';
import { apiClient } from '@/lib/api';

const NUTRITION_SUMMARY_ERROR =
  'Unable to load daily nutrition. Check your connection and try again.';

export function DailyNutritionCard() {
  const router = useRouter();
  const navigation = useNavigation();
  const { colors } = useTheme();
  const [summary, setSummary] = useState<NutritionDailySummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestRef = useRef(0);

  const loadSummary = useCallback(async () => {
    const request = ++requestRef.current;
    try {
      const result = await getNutritionDailySummary({ client: apiClient });
      if (request !== requestRef.current) {
        return;
      }
      if (result.data) {
        setSummary(result.data);
        setError(null);
      } else if (result.response?.status !== 401) {
        setError(parseApiError(result.error, NUTRITION_SUMMARY_ERROR).message);
      }
    } catch (err) {
      if (request === requestRef.current) {
        setError(parseApiError(err, NUTRITION_SUMMARY_ERROR).message);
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

  const targets = summary?.targets_configured ? summary.targets : null;
  const targetsConfigured = Boolean(summary?.targets_configured && targets);
  const consumed = summary?.consumed;
  const kcalRatio =
    targets && targets.calories_kcal > 0 && consumed
      ? consumed.calories_kcal / targets.calories_kcal
      : 0;
  const kcalOnTarget = kcalRatio >= 0.9 && kcalRatio <= 1.1;
  const kcalOverLimit = kcalRatio > 1.1;

  const metrics = [
    {
      key: 'kcal',
      label: 'KCAL',
      consumed: consumed ? Math.round(consumed.calories_kcal) : null,
      target: targets ? targets.calories_kcal : null,
      targetLabel: targets ? String(targets.calories_kcal) : null,
      ratio: targets && targets.calories_kcal > 0 && consumed
        ? consumed.calories_kcal / targets.calories_kcal
        : 0,
      barColor: kcalOverLimit ? colors.warn : colors.brandAmber,
    },
    {
      key: 'protein',
      label: 'PROTEIN',
      consumed: consumed ? Math.round(consumed.protein_g) : null,
      target: targets ? targets.protein_g : null,
      targetLabel: targets ? `${formatMacroValue(targets.protein_g)}g` : null,
      ratio: targets && targets.protein_g > 0 && consumed
        ? consumed.protein_g / targets.protein_g
        : 0,
      barColor: colors.accentPrimary,
    },
    {
      key: 'carbs',
      label: 'CARBS',
      consumed: consumed ? Math.round(consumed.carbs_g) : null,
      target: targets ? targets.carbs_g : null,
      targetLabel: targets ? `${formatMacroValue(targets.carbs_g)}g` : null,
      ratio: targets && targets.carbs_g > 0 && consumed
        ? consumed.carbs_g / targets.carbs_g
        : 0,
      barColor: colors.accentSecondary,
    },
    {
      key: 'fat',
      label: 'FAT',
      consumed: consumed ? Math.round(consumed.fat_g) : null,
      target: targets ? targets.fat_g : null,
      targetLabel: targets ? `${formatMacroValue(targets.fat_g)}g` : null,
      ratio: targets && targets.fat_g > 0 && consumed
        ? consumed.fat_g / targets.fat_g
        : 0,
      barColor: colors.inkSecondary,
    },
  ];

  const isUnconfigured = summary?.targets_configured === false;
  const valueColor = !summary ? colors.inkMuted : colors.inkPrimary;

  return (
    <ObservatoryCard
      code="SEC.01 // DAILY NUTRITION"
      telemetry={summary ? summary.date : undefined}
      testID="home-daily-nutrition-card"
    >
      {error ? <ErrorBanner message={error} onRetry={retry} testID="home-nutrition-error" /> : null}

      {loading && !summary ? (
        <View style={styles.loadingRow} testID="home-nutrition-loading">
          <ActivityIndicator size="small" color={colors.brandAmber} />
          <Text style={[styles.hintText, { color: colors.inkSecondary }]}>
            SYNCING NUTRITION...
          </Text>
        </View>
      ) : null}

      {summary ? (
        <View style={styles.tagRow}>
          {!targetsConfigured ? (
            <TelemetryTag
              label="targets"
              value="unconfigured"
              tone="muted"
              testID="home-nutrition-targets-tag"
            />
          ) : (
            <>
              <TelemetryTag
                label="kcal"
                value={`${Math.round(summary.consumed.calories_kcal)} / ${targets!.calories_kcal}`}
                tone={kcalOnTarget ? 'amber' : 'accent'}
                testID="home-nutrition-kcal-tag"
              />
              <TelemetryTag
                label="entries"
                value={String(summary.entry_count)}
                tone={summary.entry_count > 0 ? 'accent' : 'muted'}
                testID="home-nutrition-entries-tag"
              />
            </>
          )}
        </View>
      ) : null}

      <View style={[styles.kpiGrid, { borderColor: colors.hairline }]}>
        {metrics.map((metric, index) => {
          const fillPct =
            summary && targetsConfigured && metric.target != null && metric.target > 0
              ? Math.max(0, Math.min(100, metric.ratio * 100))
              : 0;

          return (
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
                testID={`home-nutrition-${metric.key}`}
                style={[styles.kpiValue, { color: valueColor }]}
                numberOfLines={1}
              >
                {metric.consumed !== null ? String(metric.consumed) : '—'}
              </Text>
              <Text
                testID={`home-nutrition-${metric.key}-target`}
                style={[styles.kpiTarget, { color: colors.inkMuted }]}
                numberOfLines={1}
              >
                {summary && metric.targetLabel ? `/ ${metric.targetLabel}` : '—'}
              </Text>
              <View
                style={[styles.progressTrack, { backgroundColor: colors.hairline }]}
                testID={`home-nutrition-${metric.key}-track`}
              >
                <View
                  testID={`home-nutrition-${metric.key}-bar`}
                  style={[
                    styles.progressFill,
                    {
                      backgroundColor: metric.barColor,
                      width: `${fillPct}%`,
                    },
                  ]}
                />
              </View>
            </View>
          );
        })}
      </View>

      <View style={styles.actionRow}>
        <Button
          label="+ Log Food"
          testID="home-log-food-button"
          onPress={() =>
            router.navigate('/(app)/nutrition/lookup?slot=breakfast' as Href, { withAnchor: true })
          }
          style={styles.actionPrimary}
        />
        {isUnconfigured ? (
          <Button
            label="Set Targets"
            variant="secondary"
            testID="home-set-targets-button"
            onPress={() =>
              router.navigate('/(app)/nutrition/targets' as Href, { withAnchor: true })
            }
          />
        ) : (
          <Button
            label="Diary"
            variant="secondary"
            testID="home-nutrition-diary-button"
            onPress={() => openNutritionDiary(router, navigation.getParent()?.getState())}
          />
        )}
      </View>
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
    paddingHorizontal: 8,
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
  kpiTarget: {
    fontFamily: FONT_FAMILIES.monoRegular,
    fontSize: 11,
    lineHeight: 15,
    ...TABULAR_NUMS,
  },
  progressTrack: {
    height: 2,
    borderRadius: 1,
    overflow: 'hidden',
    marginTop: 2,
  },
  progressFill: {
    height: 2,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 10,
  },
  actionPrimary: {
    flex: 1,
  },
});
