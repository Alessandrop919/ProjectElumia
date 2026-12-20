import type { SavedMealDetailResponse } from '@elumia/api-client';
import { applySavedMeal, deleteSavedMeal, getSavedMeal, updateSavedMeal } from '@elumia/api-client';
import { type Href, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { ScreenContainer } from '@/components/ScreenContainer';
import { firstRouteParam } from '@/features/nutrition/CustomFoodForm';
import {
  formatMacroSummary,
  getLocalIsoDate,
  isMealSlot,
  isValidIsoDate,
  MEAL_SLOTS,
  type MealSlot,
  stepIsoDate,
} from '@/features/nutrition/formatting';
import {
  navigateBackToSavedMeals,
  SavedMealEditor,
  savedMealItemFromResponse,
  savedMealScreenHeaderStyles,
  type SavedMealSubmitPayload,
  useSavedMealDiscardGuard,
} from '@/features/nutrition/SavedMealEditor';
import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES, TABULAR_NUMS } from '@/features/theme/tokens';
import { ConfirmModal } from '@/features/workouts/ConfirmModal';
import { apiClient } from '@/lib/api';

const LOAD_ERROR = 'Unable to load saved meal. Check your connection and try again.';
const NOT_FOUND_ERROR = 'Saved meal not found.';
const SAVE_ERROR = 'Unable to save meal changes. Check your connection and try again.';
const DELETE_ERROR = 'Unable to delete saved meal. Check your connection and try again.';
const APPLY_ERROR = 'Unable to apply saved meal. Check your connection and try again.';

interface ApplySavedMealModalProps {
  meal: SavedMealDetailResponse;
  defaultDate: string;
  defaultSlot: MealSlot;
  onClose: () => void;
  onApplied: (appliedDate: string) => void;
}

function ApplySavedMealModal({
  meal,
  defaultDate,
  defaultSlot,
  onClose,
  onApplied,
}: ApplySavedMealModalProps) {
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
      style={styles.modalBackdrop}
    >
      <View
        style={[StyleSheet.absoluteFill, { backgroundColor: colors.recessed, opacity: 0.86 }]}
      />
      <ScrollView
        contentContainerStyle={styles.modalScroll}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.modalCardWrapper}>
          <ObservatoryCard
            code="MLS.01 // APPLY MEAL"
            telemetry={`${meal.item_count} ${meal.item_count === 1 ? 'ITEM' : 'ITEMS'}`}
            testID="apply-saved-meal-modal"
          >
            <View style={styles.modalHeader}>
              <Text testID="apply-meal-name" style={[styles.mealName, { color: colors.inkPrimary }]}>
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

export default function SavedMealDetailScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const params = useLocalSearchParams<{
    id?: string | string[];
    date?: string | string[];
    slot?: string | string[];
  }>();

  const mealId = firstRouteParam(params.id).trim();
  const rawDate = firstRouteParam(params.date).trim();
  const rawSlot = firstRouteParam(params.slot).trim();
  const defaultApplyDate = isValidIsoDate(rawDate) ? rawDate : getLocalIsoDate();
  const defaultApplySlot: MealSlot = isMealSlot(rawSlot) ? rawSlot : 'breakfast';

  const [meal, setMeal] = useState<SavedMealDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [dirty, setDirty] = useState(false);
  const [deleteConfirmVisible, setDeleteConfirmVisible] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [applyVisible, setApplyVisible] = useState(false);

  const requestRef = useRef(0);
  const deleteLockRef = useRef(false);

  const loadMeal = useCallback(async () => {
    const request = ++requestRef.current;

    if (!mealId) {
      setMeal(null);
      setLoadError(NOT_FOUND_ERROR);
      setLoading(false);
      return;
    }

    try {
      const result = await getSavedMeal({
        client: apiClient,
        path: { meal_id: mealId },
      });

      if (request !== requestRef.current || result.response?.status === 401) {
        return;
      }

      if (result.data) {
        setMeal(result.data);
        setLoadError(null);
      } else if (result.response?.status === 404) {
        setMeal(null);
        setLoadError(NOT_FOUND_ERROR);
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
  }, [mealId]);

  useEffect(() => {
    void Promise.resolve().then(loadMeal);
  }, [loadMeal]);

  const retryLoad = () => {
    setLoadError(null);
    setLoading(true);
    void loadMeal();
  };

  const goBack = useCallback(() => navigateBackToSavedMeals(router), [router]);

  const { requestLeave, discardModal } = useSavedMealDiscardGuard({
    dirty,
    busy: deleting,
    onDiscard: goBack,
  });

  const initialItems = useMemo(
    () => (meal ? meal.items.map(savedMealItemFromResponse) : []),
    [meal],
  );

  const handleSave = (payload: SavedMealSubmitPayload) => {
    if (!meal) {
      return Promise.resolve({ error: { error: { message: NOT_FOUND_ERROR } } });
    }
    return updateSavedMeal({
      client: apiClient,
      path: { meal_id: meal.id },
      body: {
        name: payload.name,
        items: payload.items,
      },
    });
  };

  const handleConfirmDelete = async () => {
    setDeleteConfirmVisible(false);
    if (!meal || deleteLockRef.current) {
      return;
    }

    deleteLockRef.current = true;
    setDeleting(true);
    setDeleteError(null);

    try {
      const result = await deleteSavedMeal({
        client: apiClient,
        path: { meal_id: meal.id },
      });

      if (result.response?.status === 401) {
        return;
      }

      if (result.response?.ok) {
        goBack();
        return;
      }

      setDeleteError(parseApiError(result.error, DELETE_ERROR).message);
    } catch (err) {
      setDeleteError(parseApiError(err, DELETE_ERROR).message);
    } finally {
      deleteLockRef.current = false;
      setDeleting(false);
    }
  };

  const handleApplied = (appliedDate: string) => {
    setApplyVisible(false);
    router.replace(`/(app)/nutrition?view=diary&date=${appliedDate}` as Href);
  };

  return (
    <ScreenContainer centered={false} testID="saved-meal-detail-screen">
      {discardModal}

      <View style={savedMealScreenHeaderStyles.header}>
        <Button
          label="← Back"
          variant="ghost"
          size="sm"
          disabled={deleting}
          testID="saved-meal-back-button"
          onPress={requestLeave}
        />
        <View style={savedMealScreenHeaderStyles.titleBlock}>
          <Text style={[savedMealScreenHeaderStyles.kicker, { color: colors.inkMuted }]}>
            NUTRITION // SAVED MEAL
          </Text>
          <Text
            accessibilityRole="header"
            style={[savedMealScreenHeaderStyles.title, { color: colors.inkPrimary }]}
            numberOfLines={1}
          >
            {meal ? meal.name : 'Saved Meal'}
          </Text>
        </View>
      </View>

      {loadError ? (
        <ErrorBanner
          message={loadError}
          onRetry={retryLoad}
          testID="saved-meal-detail-load-error"
        />
      ) : null}

      {loading && !meal ? (
        loadError ? null : (
          <View style={savedMealScreenHeaderStyles.loadingRow} testID="saved-meal-detail-loading">
            <ActivityIndicator size="small" color={colors.brandAmber} />
            <Text style={[savedMealScreenHeaderStyles.hintText, { color: colors.inkSecondary }]}>
              SYNCING SAVED MEAL...
            </Text>
          </View>
        )
      ) : meal ? (
        <>
          <ObservatoryCard
            code="MLS // ACTIONS"
            telemetry={`${meal.item_count} ${meal.item_count === 1 ? 'ITEM' : 'ITEMS'}`}
            testID="saved-meal-actions-card"
          >
            <View style={styles.actionRow}>
              <Button
                label="Apply"
                variant="primary"
                size="sm"
                disabled={deleting}
                testID="saved-meal-detail-apply-button"
                onPress={() => setApplyVisible(true)}
                style={styles.actionButton}
              />
              <Button
                label="Delete Meal"
                variant="danger"
                size="sm"
                loading={deleting}
                disabled={deleting}
                testID="saved-meal-detail-delete-button"
                onPress={() => setDeleteConfirmVisible(true)}
                style={styles.actionButton}
              />
            </View>
            <ErrorBanner
              message={deleteError}
              onDismiss={() => setDeleteError(null)}
              testID="saved-meal-delete-error"
            />
          </ObservatoryCard>

          <SavedMealEditor
            key={`${meal.id}:${meal.updated_at}`}
            mode="edit"
            initialName={meal.name}
            initialItems={initialItems}
            submitLabel="Save Meal"
            saveErrorFallback={SAVE_ERROR}
            submitting={deleting}
            onSubmit={handleSave}
            onCancel={requestLeave}
            onSuccess={goBack}
            onDirtyChange={setDirty}
          />

          <ConfirmModal
            visible={deleteConfirmVisible}
            code="MLS // DELETE MEAL"
            title="Delete saved meal?"
            body={`"${meal.name}" will be permanently deleted. Existing diary entries stay intact.`}
            cancelLabel="Cancel"
            confirmLabel="Delete"
            testIDPrefix="saved-meal-delete"
            onCancel={() => setDeleteConfirmVisible(false)}
            onConfirm={() => void handleConfirmDelete()}
          />

          <Modal
            visible={applyVisible}
            transparent
            animationType="fade"
            onRequestClose={() => setApplyVisible(false)}
          >
            {applyVisible ? (
              <ApplySavedMealModal
                key={`${meal.id}:${defaultApplyDate}:${defaultApplySlot}`}
                meal={meal}
                defaultDate={defaultApplyDate}
                defaultSlot={defaultApplySlot}
                onClose={() => setApplyVisible(false)}
                onApplied={handleApplied}
              />
            ) : null}
          </Modal>
        </>
      ) : null}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  actionRow: {
    flexDirection: 'row',
    gap: 10,
  },
  actionButton: {
    flex: 1,
  },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'center',
  },
  modalScroll: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 20,
  },
  modalCardWrapper: {
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
  },
  modalHeader: {
    gap: 4,
  },
  mealName: {
    fontFamily: FONT_FAMILIES.sansSemiBold,
    fontSize: 16,
    lineHeight: 22,
  },
  macroLine: {
    fontFamily: FONT_FAMILIES.monoRegular,
    fontSize: 12,
    lineHeight: 17,
    ...TABULAR_NUMS,
  },
  hintText: {
    fontFamily: FONT_FAMILIES.sansRegular,
    fontSize: 13,
    lineHeight: 18,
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
