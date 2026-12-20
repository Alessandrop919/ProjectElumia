import type { SavedMealSummaryResponse } from '@elumia/api-client';
import { applySavedMeal, listSavedMeals } from '@elumia/api-client';
import { type Href, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { Button } from '@/components/Button';
import { ErrorBanner, parseApiError } from '@/components/ErrorBanner';
import { FormField } from '@/components/FormField';
import { ObservatoryCard } from '@/components/ObservatoryCard';
import {
  formatKcal,
  formatMacroSummary,
  getLocalIsoDate,
  isMealSlot,
  isValidIsoDate,
  MEAL_SLOT_LABELS,
  MEAL_SLOTS,
  type MealSlot,
  stepIsoDate,
} from '@/features/nutrition/formatting';
import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES, TABULAR_NUMS } from '@/features/theme/tokens';
import { apiClient } from '@/lib/api';

const LOAD_ERROR = 'Unable to load saved meals. Check your connection and try again.';
const APPLY_ERROR = 'Unable to apply saved meal. Check your connection and try again.';

export interface SavedMealsPanelProps {
  /** Active diary date (`YYYY-MM-DD`) used as the default target date when applying a meal. */
  activeDate?: string;
  /** Pre-bound target date (`YYYY-MM-DD`) when opened from a diary slot's `Apply Meal` CTA. */
  applyDate?: string;
  /** Pre-bound target meal slot when opened from a diary slot's `Apply Meal` CTA. */
  applySlot?: MealSlot;
  /** Called when the user clears the diary slot apply target banner. */
  onClearApplyTarget?: () => void;
  /** Called after `applySavedMeal` succeeds with the applied `entry_date`. */
  onApplied?: (appliedDate: string) => void;
  testID?: string;
}

interface ApplySavedMealSheetProps {
  meal: SavedMealSummaryResponse;
  defaultDate: string;
  defaultSlot: MealSlot;
  onClose: () => void;
  onApplied: (appliedDate: string) => void;
}

function ApplySavedMealSheet({
  meal,
  defaultDate,
  defaultSlot,
  onClose,
  onApplied,
}: ApplySavedMealSheetProps) {
  const { colors, resolvedScheme } = useTheme();
  const isDark = resolvedScheme === 'dark';

  const [dateInput, setDateInput] = useState(defaultDate);
  const [mealSlot, setMealSlot] = useState<MealSlot>(defaultSlot);
  const [dateError, setDateError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submitLockRef = useRef(false);

  const stepDate = (deltaDays: number) => {
    const trimmed = dateInput.trim();
    const base = isValidIsoDate(trimmed) ? trimmed : defaultDate;
    setDateInput(stepIsoDate(base, deltaDays));
    if (dateError) {
      setDateError(null);
    }
    if (submitError) {
      setSubmitError(null);
    }
  };

  const handleApply = async () => {
    if (submitLockRef.current) {
      return;
    }

    const trimmedDate = dateInput.trim();
    if (!isValidIsoDate(trimmedDate)) {
      setDateError('Enter a valid date in YYYY-MM-DD format.');
      setSubmitError(null);
      return;
    }

    submitLockRef.current = true;
    setSubmitting(true);
    setDateError(null);
    setSubmitError(null);

    try {
      const result = await applySavedMeal({
        client: apiClient,
        path: { meal_id: meal.id },
        body: {
          entry_date: trimmedDate,
          meal_slot: mealSlot,
        },
      });

      if (result.response?.status === 401) {
        return;
      }

      if (result.data) {
        onApplied(trimmedDate);
        return;
      }

      const parsedErr = parseApiError(result.error, APPLY_ERROR);
      if (parsedErr.fieldErrors.entry_date) {
        setDateError(parsedErr.fieldErrors.entry_date);
      }
      setSubmitError(parsedErr.message);
    } catch (err) {
      setSubmitError(parseApiError(err, APPLY_ERROR).message);
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.backdrop}
    >
      <View
        style={[StyleSheet.absoluteFill, { backgroundColor: colors.recessed, opacity: 0.86 }]}
      />
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.cardWrapper}>
          <ObservatoryCard
            code="MLS.01 // APPLY MEAL"
            telemetry={`${meal.item_count} ${meal.item_count === 1 ? 'ITEM' : 'ITEMS'}`}
            testID="apply-saved-meal-modal"
          >
            <View style={styles.modalHeader}>
              <Text
                testID="apply-meal-name"
                style={[styles.mealName, { color: colors.inkPrimary }]}
              >
                {meal.name}
              </Text>
              <Text
                testID="apply-meal-macros"
                style={[styles.macroLine, { color: colors.inkSecondary }]}
              >
                {formatMacroSummary(meal.totals)}
              </Text>
              <Text style={[styles.hintText, { color: colors.inkMuted }]}>
                Copies {meal.item_count} independent {meal.item_count === 1 ? 'entry' : 'entries'}{' '}
                into your diary.
              </Text>
            </View>

            <View style={styles.dateGroup}>
              <FormField
                label="Target Date"
                variant="boxed"
                monospace
                placeholder="YYYY-MM-DD"
                helperText="Format: YYYY-MM-DD"
                value={dateInput}
                onChangeText={(text) => {
                  setDateInput(text);
                  if (dateError) {
                    setDateError(null);
                  }
                  if (submitError) {
                    setSubmitError(null);
                  }
                }}
                error={dateError}
                editable={!submitting}
                testID="apply-meal-date-input"
              />
              <View style={styles.dateStepperRow}>
                <Button
                  label="← Prev Day"
                  variant="ghost"
                  size="sm"
                  disabled={submitting}
                  testID="apply-meal-prev-date-button"
                  onPress={() => stepDate(-1)}
                />
                <Button
                  label="Next Day →"
                  variant="ghost"
                  size="sm"
                  disabled={submitting}
                  testID="apply-meal-next-date-button"
                  onPress={() => stepDate(1)}
                />
              </View>
            </View>

            <View style={styles.slotGroup}>
              <Text style={[styles.slotGroupLabel, { color: colors.inkSecondary }]}>Meal Slot</Text>
              <View style={styles.slotOptions}>
                {MEAL_SLOTS.map((slotMeta) => {
                  const selected = mealSlot === slotMeta.id;
                  return (
                    <Pressable
                      key={slotMeta.id}
                      accessibilityRole="radio"
                      accessibilityLabel={slotMeta.label}
                      accessibilityState={{ selected, disabled: submitting }}
                      disabled={submitting}
                      onPress={() => setMealSlot(slotMeta.id)}
                      testID={`apply-meal-slot-${slotMeta.id}`}
                      style={({ pressed }) => [
                        styles.slotChip,
                        {
                          borderColor: selected ? colors.brandAmber : colors.hairline,
                          backgroundColor: selected
                            ? colors.brandAmberTint
                            : pressed
                              ? colors.elevated
                              : colors.surface,
                        },
                        submitting && styles.disabled,
                      ]}
                    >
                      <Text
                        style={[
                          styles.slotChipText,
                          {
                            color: selected
                              ? isDark
                                ? colors.brandAmber
                                : colors.inkPrimary
                              : colors.inkSecondary,
                          },
                        ]}
                      >
                        {slotMeta.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <ErrorBanner
              message={submitError}
              onRetry={() => void handleApply()}
              testID="apply-meal-error"
            />

            <View style={styles.modalActions}>
              <Button
                label="Cancel"
                variant="ghost"
                disabled={submitting}
                testID="apply-meal-cancel-button"
                onPress={onClose}
              />
              <Button
                label="Apply to Diary"
                loading={submitting}
                testID="apply-meal-confirm-button"
                onPress={() => void handleApply()}
                style={styles.confirmButton}
              />
            </View>
          </ObservatoryCard>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/** Flat list of Saved Meals with detail navigation and date/slot diary application. */
export function SavedMealsPanel({
  activeDate,
  applyDate,
  applySlot,
  onClearApplyTarget,
  onApplied,
  testID = 'nutrition-panel-meals',
}: SavedMealsPanelProps) {
  const router = useRouter();
  const { colors } = useTheme();

  const [meals, setMeals] = useState<SavedMealSummaryResponse[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [applyingMeal, setApplyingMeal] = useState<SavedMealSummaryResponse | null>(null);

  const requestRef = useRef(0);

  const validActiveDate = activeDate && isValidIsoDate(activeDate) ? activeDate : undefined;
  const validApplyDate = applyDate && isValidIsoDate(applyDate) ? applyDate : undefined;
  const validApplySlot = isMealSlot(applySlot) ? applySlot : undefined;

  const defaultApplyDate = validApplyDate ?? validActiveDate ?? getLocalIsoDate();
  const defaultApplySlot: MealSlot = validApplySlot ?? 'breakfast';
  const hasApplyTarget = Boolean(validApplyDate || validApplySlot);

  const loadMeals = useCallback(async () => {
    const request = ++requestRef.current;
    try {
      const result = await listSavedMeals({
        client: apiClient,
      });

      if (request !== requestRef.current || result.response?.status === 401) {
        return;
      }

      if (result.data) {
        setMeals(result.data);
        setLoadError(null);
      } else {
        setLoadError(parseApiError(result.error, LOAD_ERROR).message);
      }
    } catch (err) {
      if (request === requestRef.current) {
        setLoadError(parseApiError(err, LOAD_ERROR).message);
      }
    } finally {
      if (request === requestRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void Promise.resolve().then(loadMeals);
    }, [loadMeals]),
  );

  const retryLoad = () => {
    setLoadError(null);
    setLoading(true);
    void loadMeals();
  };

  const openNewMeal = () => {
    router.push('/(app)/nutrition/saved-meals/new' as Href);
  };

  const handleClearApplyTarget = () => {
    if (onClearApplyTarget) {
      onClearApplyTarget();
    } else {
      router.setParams({ apply_date: undefined, apply_slot: undefined });
    }
  };

  const handleApplied = (appliedDate: string) => {
    setApplyingMeal(null);
    if (onApplied) {
      onApplied(appliedDate);
    } else {
      router.setParams({
        view: 'diary',
        date: appliedDate,
        apply_date: undefined,
        apply_slot: undefined,
      });
    }
  };

  return (
    <View testID={testID} style={styles.container}>
      <ObservatoryCard
        code="NUT.02 // SAVED MEALS"
        headerRight={
          <Button
            label="+ New Saved Meal"
            variant="primary"
            size="sm"
            testID="saved-meals-new-button"
            onPress={openNewMeal}
          />
        }
        testID="saved-meals-controls-card"
      >
        {hasApplyTarget ? (
          <View
            testID="saved-meals-apply-target-banner"
            style={[
              styles.targetBanner,
              {
                backgroundColor: colors.surface,
                borderColor: colors.hairline,
                borderLeftColor: colors.brandAmber,
              },
            ]}
          >
            <Text
              testID="saved-meals-apply-target-text"
              style={[styles.targetBannerText, { color: colors.inkPrimary }]}
            >
              {`Target slot: ${
                validApplySlot ? MEAL_SLOT_LABELS[validApplySlot] : 'Diary'
              } · ${defaultApplyDate}`}
            </Text>
            <Button
              label="Clear Target"
              variant="ghost"
              size="sm"
              testID="saved-meals-clear-target-button"
              onPress={handleClearApplyTarget}
            />
          </View>
        ) : (
          <Text style={[styles.hintText, { color: colors.inkSecondary }]}>
            Reusable multi-item templates apply as independent diary entries.
          </Text>
        )}
      </ObservatoryCard>

      <ErrorBanner
        message={loadError}
        onRetry={retryLoad}
        testID="saved-meals-load-error"
      />

      {loading && !meals ? (
        loadError ? null : (
          <View style={styles.loadingRow} testID="saved-meals-loading">
            <ActivityIndicator size="small" color={colors.brandAmber} />
            <Text style={[styles.hintText, { color: colors.inkSecondary }]}>
              SYNCING SAVED MEALS...
            </Text>
          </View>
        )
      ) : meals && meals.length === 0 ? (
        <ObservatoryCard code="MLS.00 // EMPTY" testID="saved-meals-empty">
          <Text style={[styles.emptyTitle, { color: colors.inkPrimary }]}>
            No saved meals yet
          </Text>
          <Text style={[styles.hintText, { color: colors.inkSecondary }]}>
            Build reusable multi-item meals or capture any diary slot with Save as Meal.
          </Text>
          <Button
            label="+ New Saved Meal"
            variant="secondary"
            size="sm"
            testID="saved-meals-empty-new-button"
            onPress={openNewMeal}
          />
        </ObservatoryCard>
      ) : (
        meals?.map((meal) => {
          const itemLabel = `${meal.item_count} ${meal.item_count === 1 ? 'item' : 'items'}`;
          return (
            <ObservatoryCard
              key={meal.id}
              code={`MLS // ${meal.item_count} ${meal.item_count === 1 ? 'ITEM' : 'ITEMS'}`}
              telemetry={formatKcal(meal.totals.calories_kcal)}
              testID={`saved-meal-card-${meal.id}`}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Open ${meal.name}, ${itemLabel}`}
                testID={`saved-meal-open-${meal.id}`}
                onPress={() => router.push(`/(app)/nutrition/saved-meals/${meal.id}` as Href)}
                style={({ pressed }) => [
                  styles.mealSummaryButton,
                  pressed && { backgroundColor: colors.elevated },
                ]}
              >
                <View style={styles.mealTitleRow}>
                  <Text
                    testID={`saved-meal-name-${meal.id}`}
                    style={[styles.mealName, { color: colors.inkPrimary }]}
                  >
                    {meal.name}
                  </Text>
                  <Text
                    testID={`saved-meal-count-${meal.id}`}
                    style={[styles.itemCount, { color: colors.inkMuted }]}
                  >
                    {itemLabel}
                  </Text>
                </View>
                <Text
                  testID={`saved-meal-macros-${meal.id}`}
                  style={[styles.macroLine, { color: colors.inkSecondary }]}
                >
                  {formatMacroSummary(meal.totals)}
                </Text>
              </Pressable>

              <View style={styles.cardActions}>
                <Button
                  label="Apply"
                  variant="primary"
                  size="sm"
                  testID={`saved-meal-apply-${meal.id}`}
                  onPress={() => setApplyingMeal(meal)}
                  style={styles.actionButton}
                />
                <Button
                  label="Edit"
                  variant="secondary"
                  size="sm"
                  testID={`saved-meal-edit-${meal.id}`}
                  onPress={() => router.push(`/(app)/nutrition/saved-meals/${meal.id}` as Href)}
                  style={styles.actionButton}
                />
              </View>
            </ObservatoryCard>
          );
        })
      )}

      <Modal
        visible={applyingMeal !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setApplyingMeal(null)}
      >
        {applyingMeal ? (
          <ApplySavedMealSheet
            key={`${applyingMeal.id}:${defaultApplyDate}:${defaultApplySlot}`}
            meal={applyingMeal}
            defaultDate={defaultApplyDate}
            defaultSlot={defaultApplySlot}
            onClose={() => setApplyingMeal(null)}
            onApplied={handleApplied}
          />
        ) : null}
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 12,
  },
  targetBanner: {
    borderWidth: 1,
    borderLeftWidth: 3,
    borderRadius: 2,
    paddingHorizontal: 10,
    paddingVertical: 8,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  targetBannerText: {
    fontFamily: FONT_FAMILIES.monoMedium,
    fontSize: 12,
    lineHeight: 16,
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
  emptyTitle: {
    fontFamily: FONT_FAMILIES.sansSemiBold,
    fontSize: 16,
    lineHeight: 22,
  },
  mealSummaryButton: {
    borderRadius: 2,
    gap: 4,
    paddingVertical: 2,
  },
  mealTitleRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 8,
  },
  mealName: {
    flex: 1,
    fontFamily: FONT_FAMILIES.sansSemiBold,
    fontSize: 16,
    lineHeight: 22,
  },
  itemCount: {
    fontFamily: FONT_FAMILIES.monoMedium,
    fontSize: 11,
    lineHeight: 16,
    ...TABULAR_NUMS,
  },
  macroLine: {
    fontFamily: FONT_FAMILIES.monoRegular,
    fontSize: 12,
    lineHeight: 17,
    ...TABULAR_NUMS,
  },
  cardActions: {
    flexDirection: 'row',
    gap: 10,
  },
  actionButton: {
    flex: 1,
  },
  backdrop: {
    flex: 1,
    justifyContent: 'center',
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 20,
  },
  cardWrapper: {
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
  },
  modalHeader: {
    gap: 4,
  },
  dateGroup: {
    gap: 6,
  },
  dateStepperRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  slotGroup: {
    gap: 6,
  },
  slotGroupLabel: {
    fontFamily: FONT_FAMILIES.sansMedium,
    fontSize: 13,
    lineHeight: 18,
  },
  slotOptions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  slotChip: {
    borderWidth: 1,
    borderRadius: 2,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minHeight: 36,
    justifyContent: 'center',
  },
  slotChipText: {
    fontFamily: FONT_FAMILIES.monoMedium,
    fontSize: 12,
    lineHeight: 16,
    ...TABULAR_NUMS,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
    paddingTop: 2,
  },
  confirmButton: {
    flex: 1,
  },
  disabled: {
    opacity: 0.55,
  },
});
