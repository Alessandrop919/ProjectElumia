import type {
  NutritionDiaryDayResponse,
  NutritionDiaryEntryResponse,
  NutritionMealSlotResponse,
} from '@elumia/api-client';
import { getNutritionDiaryDay } from '@elumia/api-client';
import { type Href, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { ErrorBanner, parseApiError } from '@/components/ErrorBanner';
import { ObservatoryCard } from '@/components/ObservatoryCard';
import { EditDiaryEntryModal } from '@/features/nutrition/EditDiaryEntryModal';
import {
  formatKcalValue,
  formatMacroSummary,
  formatMacroValue,
  formatQuantityGrams,
  isValidIsoDate,
  MEAL_SLOTS,
  type MealSlot,
  roundNutritionValue,
  stepIsoDate,
} from '@/features/nutrition/formatting';
import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES, TABULAR_NUMS } from '@/features/theme/tokens';
import { apiClient } from '@/lib/api';

const LOAD_ERROR = 'Unable to load nutrition diary. Check your connection and try again.';

export interface DiaryPanelProps {
  initialDate?: string;
  onDateChange?: (nextDate: string) => void;
  onApplyMeal?: (date: string, slot: MealSlot) => void;
  testID?: string;
}

function emptySlot(slot: MealSlot): NutritionMealSlotResponse {
  return {
    meal_slot: slot,
    entries: [],
    subtotal: {
      calories_kcal: 0,
      protein_g: 0,
      carbs_g: 0,
      fat_g: 0,
    },
  };
}

function formatKcalDelta(consumed: number, target: number): { text: string; isOver: boolean } {
  const diff = Math.round(target - consumed);
  if (diff >= 0) {
    return { text: `${diff} left`, isOver: false };
  }
  return { text: `+${Math.abs(diff)} over`, isOver: true };
}

function formatMacroDelta(consumed: number, target: number): { text: string; isOver: boolean } {
  const diff = roundNutritionValue(target - consumed, 1);
  if (diff >= 0) {
    return { text: `${formatMacroValue(diff)}g left`, isOver: false };
  }
  return { text: `+${formatMacroValue(Math.abs(diff))}g over`, isOver: true };
}

export function DiaryPanel({
  initialDate,
  onDateChange,
  onApplyMeal,
  testID = 'nutrition-panel-diary',
}: DiaryPanelProps) {
  const router = useRouter();
  const { colors } = useTheme();

  const validInitialDate = initialDate && isValidIsoDate(initialDate) ? initialDate : undefined;
  const [prevInitialDate, setPrevInitialDate] = useState<string | undefined>(validInitialDate);
  const [dateSelection, setDateSelection] = useState<string | undefined>(undefined);
  if (prevInitialDate !== validInitialDate) {
    setPrevInitialDate(validInitialDate);
    setDateSelection(undefined);
  }
  const requestedDate = dateSelection ?? validInitialDate;

  const [day, setDay] = useState<NutritionDiaryDayResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editingEntry, setEditingEntry] = useState<NutritionDiaryEntryResponse | null>(null);

  const requestRef = useRef(0);

  const loadDay = useCallback(async () => {
    const request = ++requestRef.current;
    try {
      const result = await getNutritionDiaryDay({
        client: apiClient,
        query: requestedDate ? { date: requestedDate } : undefined,
      });

      if (request !== requestRef.current) {
        return;
      }

      if (result.data) {
        setDay(result.data);
        setError(null);
      } else if (result.response?.status !== 401) {
        setError(parseApiError(result.error, LOAD_ERROR).message);
      }
    } catch (err) {
      if (request === requestRef.current) {
        setError(parseApiError(err, LOAD_ERROR).message);
      }
    } finally {
      if (request === requestRef.current) {
        setLoading(false);
      }
    }
  }, [requestedDate]);

  useFocusEffect(
    useCallback(() => {
      void Promise.resolve().then(loadDay);
    }, [loadDay]),
  );

  const retryLoad = () => {
    setError(null);
    setLoading(true);
    void loadDay();
  };

  const selectDate = (nextDate: string) => {
    setError(null);
    setLoading(true);
    setDateSelection(nextDate);
    onDateChange?.(nextDate);
  };

  const activeDate = requestedDate ?? day?.date;
  const isToday = Boolean(day && day.date === day.today_date);
  const showJumpToToday = Boolean(day && day.date !== day.today_date);

  const targets = day?.targets_configured ? day.targets : null;
  const targetsConfigured = Boolean(day?.targets_configured && targets);
  const consumed = day?.consumed;

  const kcalRatio =
    targets && targets.calories_kcal > 0 && consumed
      ? consumed.calories_kcal / targets.calories_kcal
      : 0;
  const kcalOverLimit = kcalRatio > 1.1;

  const metrics = [
    {
      key: 'kcal',
      label: 'KCAL',
      consumedLabel: consumed ? formatKcalValue(consumed.calories_kcal) : '—',
      targetLabel: targets ? `/ ${targets.calories_kcal}` : '—',
      delta:
        targets && consumed ? formatKcalDelta(consumed.calories_kcal, targets.calories_kcal) : null,
      ratio: kcalRatio,
      hasTarget: Boolean(targets && targets.calories_kcal > 0),
      barColor: kcalOverLimit ? colors.warn : colors.brandAmber,
    },
    {
      key: 'protein',
      label: 'PROTEIN',
      consumedLabel: consumed ? `${formatMacroValue(consumed.protein_g)}g` : '—',
      targetLabel: targets ? `/ ${formatMacroValue(targets.protein_g)}g` : '—',
      delta: targets && consumed ? formatMacroDelta(consumed.protein_g, targets.protein_g) : null,
      ratio: targets && targets.protein_g > 0 && consumed ? consumed.protein_g / targets.protein_g : 0,
      hasTarget: Boolean(targets && targets.protein_g > 0),
      barColor: colors.accentPrimary,
    },
    {
      key: 'carbs',
      label: 'CARBS',
      consumedLabel: consumed ? `${formatMacroValue(consumed.carbs_g)}g` : '—',
      targetLabel: targets ? `/ ${formatMacroValue(targets.carbs_g)}g` : '—',
      delta: targets && consumed ? formatMacroDelta(consumed.carbs_g, targets.carbs_g) : null,
      ratio: targets && targets.carbs_g > 0 && consumed ? consumed.carbs_g / targets.carbs_g : 0,
      hasTarget: Boolean(targets && targets.carbs_g > 0),
      barColor: colors.accentSecondary,
    },
    {
      key: 'fat',
      label: 'FAT',
      consumedLabel: consumed ? `${formatMacroValue(consumed.fat_g)}g` : '—',
      targetLabel: targets ? `/ ${formatMacroValue(targets.fat_g)}g` : '—',
      delta: targets && consumed ? formatMacroDelta(consumed.fat_g, targets.fat_g) : null,
      ratio: targets && targets.fat_g > 0 && consumed ? consumed.fat_g / targets.fat_g : 0,
      hasTarget: Boolean(targets && targets.fat_g > 0),
      barColor: colors.inkSecondary,
    },
  ];

  const handleApplyMeal = (date: string, slot: MealSlot) => {
    if (onApplyMeal) {
      onApplyMeal(date, slot);
    } else {
      router.setParams({ view: 'meals', apply_date: date, apply_slot: slot });
    }
  };

  return (
    <View testID={testID} style={styles.container}>
      <View
        testID="diary-date-navigator"
        style={[
          styles.dateBar,
          {
            backgroundColor: colors.surface,
            borderColor: colors.hairline,
          },
        ]}
      >
        <View style={styles.dateBarRow}>
          <Button
            label="← Prev"
            variant="ghost"
            size="sm"
            disabled={!activeDate}
            accessibilityLabel="Previous day"
            testID="diary-prev-date-button"
            onPress={() => {
              if (activeDate) {
                selectDate(stepIsoDate(activeDate, -1));
              }
            }}
          />

          <Text
            testID="diary-date-label"
            style={[styles.dateLabel, { color: colors.inkPrimary }]}
            numberOfLines={1}
          >
            {day ? (isToday ? `TODAY · ${day.date}` : day.date) : (requestedDate ?? '—')}
          </Text>

          <Button
            label="Next →"
            variant="ghost"
            size="sm"
            disabled={!activeDate}
            accessibilityLabel="Next day"
            testID="diary-next-date-button"
            onPress={() => {
              if (activeDate) {
                selectDate(stepIsoDate(activeDate, 1));
              }
            }}
          />
        </View>

        {showJumpToToday && day ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Jump to Today (${day.today_date})`}
            testID="diary-jump-today-button"
            onPress={() => selectDate(day.today_date)}
            style={({ pressed }) => [
              styles.jumpChip,
              {
                borderColor: colors.brandAmber,
                backgroundColor: pressed ? colors.elevated : colors.brandAmberTint,
              },
            ]}
          >
            <Text style={[styles.jumpChipText, { color: colors.inkPrimary }]}>
              Jump to Today
            </Text>
          </Pressable>
        ) : null}
      </View>

      <ErrorBanner message={error} onRetry={retryLoad} testID="diary-error" />

      {loading && !day ? (
        <View style={styles.loadingRow} testID="diary-loading">
          <ActivityIndicator size="small" color={colors.brandAmber} />
          <Text style={[styles.hintText, { color: colors.inkSecondary }]}>
            SYNCING DIARY...
          </Text>
        </View>
      ) : null}

      {day ? (
        <>
          <ObservatoryCard
            code="NUT.01 // DAILY INTAKE"
            telemetry={day.timezone}
            headerRight={
              targetsConfigured ? (
                <Button
                  label="Targets"
                  variant="secondary"
                  size="sm"
                  testID="diary-targets-button"
                  onPress={() => router.push('/(app)/nutrition/targets' as Href)}
                />
              ) : undefined
            }
            testID="diary-intake-card"
          >
            <View style={[styles.kpiGrid, { borderColor: colors.hairline }]}>
              {metrics.map((metric, index) => {
                const fillPct =
                  targetsConfigured && metric.hasTarget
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
                      testID={`diary-intake-${metric.key}`}
                      style={[styles.kpiValue, { color: colors.inkPrimary }]}
                      numberOfLines={1}
                    >
                      {metric.consumedLabel}
                    </Text>
                    <Text
                      testID={`diary-intake-${metric.key}-target`}
                      style={[styles.kpiTarget, { color: colors.inkMuted }]}
                      numberOfLines={1}
                    >
                      {metric.targetLabel}
                    </Text>
                    <Text
                      testID={`diary-intake-${metric.key}-delta`}
                      style={[
                        styles.kpiDelta,
                        { color: metric.delta?.isOver ? colors.warn : colors.inkSecondary },
                      ]}
                      numberOfLines={1}
                    >
                      {metric.delta ? metric.delta.text : '—'}
                    </Text>
                    <View
                      style={[styles.progressTrack, { backgroundColor: colors.hairline }]}
                      testID={`diary-intake-${metric.key}-track`}
                    >
                      <View
                        testID={`diary-intake-${metric.key}-bar`}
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

            {!targetsConfigured ? (
              <View
                testID="diary-unconfigured-targets-banner"
                style={[
                  styles.unconfiguredBanner,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.hairline,
                    borderLeftColor: colors.brandAmber,
                  },
                ]}
              >
                <Text style={[styles.unconfiguredText, { color: colors.inkSecondary }]}>
                  Daily calorie and macro targets are not configured yet.
                </Text>
                <Button
                  label="Configure Targets"
                  variant="secondary"
                  size="sm"
                  testID="diary-configure-targets-button"
                  onPress={() => router.push('/(app)/nutrition/targets' as Href)}
                />
              </View>
            ) : null}
          </ObservatoryCard>

          {MEAL_SLOTS.map((slotMeta) => {
            const slotData =
              day.slots.find((item) => item.meal_slot === slotMeta.id) ?? emptySlot(slotMeta.id);

            return (
              <ObservatoryCard
                key={slotMeta.id}
                code={slotMeta.code}
                telemetry={formatMacroSummary(slotData.subtotal)}
                testID={`diary-slot-${slotMeta.id}`}
              >
                {slotData.entries.length === 0 ? (
                  <Text
                    testID={`diary-slot-${slotMeta.id}-empty`}
                    style={[styles.emptySlotText, { color: colors.inkMuted }]}
                  >
                    No foods logged in {slotMeta.label.toLowerCase()}.
                  </Text>
                ) : (
                  <View style={[styles.entriesList, { borderColor: colors.hairline }]}>
                    {slotData.entries.map((entry, entryIndex) => {
                      const sourceBadge = entry.source_type === 'custom' ? '[custom]' : '[off]';
                      return (
                        <Pressable
                          key={entry.id}
                          accessibilityRole="button"
                          accessibilityLabel={`Edit ${entry.food_name}, ${formatQuantityGrams(
                            entry.quantity_g,
                          )}`}
                          testID={`diary-entry-${entry.id}`}
                          onPress={() => setEditingEntry(entry)}
                          style={({ pressed }) => [
                            styles.entryRow,
                            entryIndex > 0 && {
                              borderTopWidth: 1,
                              borderTopColor: colors.hairline,
                            },
                            {
                              backgroundColor: pressed ? colors.elevated : colors.surface,
                            },
                          ]}
                        >
                          <View style={styles.entryTitleRow}>
                            <View style={styles.entryIdentity}>
                              <Text
                                style={[styles.entryName, { color: colors.inkPrimary }]}
                                numberOfLines={1}
                              >
                                {entry.food_name}
                              </Text>
                              {entry.brand ? (
                                <Text
                                  style={[styles.entryBrand, { color: colors.inkSecondary }]}
                                  numberOfLines={1}
                                >
                                  {entry.brand}
                                </Text>
                              ) : null}
                            </View>
                            <Text
                              testID={`diary-entry-${entry.id}-source`}
                              style={[styles.sourceBadge, { color: colors.inkMuted }]}
                            >
                              {sourceBadge}
                            </Text>
                          </View>

                          <View style={styles.entryMetaRow}>
                            <Text
                              testID={`diary-entry-${entry.id}-quantity`}
                              style={[styles.entryQuantity, { color: colors.brandAmber }]}
                            >
                              {formatQuantityGrams(entry.quantity_g)}
                            </Text>
                            <Text
                              testID={`diary-entry-${entry.id}-macros`}
                              style={[styles.entryMacros, { color: colors.inkSecondary }]}
                            >
                              {formatMacroSummary(entry.consumed)}
                            </Text>
                          </View>
                        </Pressable>
                      );
                    })}
                  </View>
                )}

                <View style={styles.slotActions}>
                  <Button
                    label="+ Add Food"
                    size="sm"
                    testID={`diary-slot-${slotMeta.id}-add-food`}
                    onPress={() =>
                      router.push(
                        `/(app)/nutrition/lookup?date=${day.date}&slot=${slotMeta.id}` as Href,
                      )
                    }
                  />
                  <Button
                    label="Apply Meal"
                    variant="secondary"
                    size="sm"
                    testID={`diary-slot-${slotMeta.id}-apply-meal`}
                    onPress={() => handleApplyMeal(day.date, slotMeta.id)}
                  />
                  {slotData.entries.length > 0 ? (
                    <Button
                      label="Save as Meal"
                      variant="ghost"
                      size="sm"
                      testID={`diary-slot-${slotMeta.id}-save-meal`}
                      onPress={() =>
                        router.push(
                          `/(app)/nutrition/saved-meals/new?from_date=${day.date}&from_slot=${slotMeta.id}` as Href,
                        )
                      }
                    />
                  ) : null}
                </View>
              </ObservatoryCard>
            );
          })}
        </>
      ) : null}

      <EditDiaryEntryModal
        visible={Boolean(editingEntry)}
        entry={editingEntry}
        onClose={() => setEditingEntry(null)}
        onSaved={() => {
          setEditingEntry(null);
          void loadDay();
        }}
        onDeleted={() => {
          setEditingEntry(null);
          void loadDay();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 14,
  },
  dateBar: {
    borderWidth: 1,
    borderRadius: 2,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 8,
  },
  dateBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  dateLabel: {
    flex: 1,
    textAlign: 'center',
    fontFamily: FONT_FAMILIES.monoSemiBold,
    fontSize: 13,
    lineHeight: 18,
    ...TABULAR_NUMS,
  },
  jumpChip: {
    alignSelf: 'center',
    borderWidth: 1,
    borderRadius: 2,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  jumpChipText: {
    fontFamily: FONT_FAMILIES.monoMedium,
    fontSize: 11,
    lineHeight: 14,
    ...TABULAR_NUMS,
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
    gap: 2,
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
    lineHeight: 14,
    ...TABULAR_NUMS,
  },
  kpiDelta: {
    fontFamily: FONT_FAMILIES.monoRegular,
    fontSize: 10,
    lineHeight: 14,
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
  unconfiguredBanner: {
    borderWidth: 1,
    borderLeftWidth: 3,
    borderRadius: 2,
    padding: 12,
    gap: 10,
    alignItems: 'flex-start',
  },
  unconfiguredText: {
    fontFamily: FONT_FAMILIES.sansRegular,
    fontSize: 13,
    lineHeight: 18,
  },
  emptySlotText: {
    fontFamily: FONT_FAMILIES.sansRegular,
    fontSize: 13,
    lineHeight: 18,
  },
  entriesList: {
    borderWidth: 1,
    borderRadius: 2,
    overflow: 'hidden',
  },
  entryRow: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 4,
  },
  entryTitleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  entryIdentity: {
    flex: 1,
    gap: 1,
  },
  entryName: {
    fontFamily: FONT_FAMILIES.sansMedium,
    fontSize: 14,
    lineHeight: 19,
  },
  entryBrand: {
    fontFamily: FONT_FAMILIES.sansRegular,
    fontSize: 12,
    lineHeight: 16,
  },
  sourceBadge: {
    fontFamily: FONT_FAMILIES.monoMedium,
    fontSize: 11,
    lineHeight: 16,
    ...TABULAR_NUMS,
  },
  entryMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  entryQuantity: {
    fontFamily: FONT_FAMILIES.monoSemiBold,
    fontSize: 12,
    lineHeight: 16,
    ...TABULAR_NUMS,
  },
  entryMacros: {
    fontFamily: FONT_FAMILIES.monoRegular,
    fontSize: 12,
    lineHeight: 16,
    ...TABULAR_NUMS,
  },
  slotActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
});
