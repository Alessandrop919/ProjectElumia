// Shared First Light sheet for applying a saved meal to a diary date and slot: US-0032 AC-8/AC-9.
import type {
  ApplySavedMealRequest,
  NutritionDiaryDayResponse,
  SavedMealSummaryResponse,
} from '@elumia/api-client';
import { applySavedMeal, deleteNutritionDiaryEntry } from '@elumia/api-client';
import { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import {
  formatMacroSummary,
  getLocalIsoDate,
  isValidIsoDate,
  MEAL_SLOT_LABELS,
  MEAL_SLOTS,
  type MealSlot,
  stepIsoDate,
} from '@/features/nutrition/formatting';
import { useTheme } from '@/features/theme/ThemeProvider';
import { apiClient } from '@/lib/api';
import { parseApiError } from '@/lib/api-error';
import { BottomSheet } from '@/ui/primitives/BottomSheet';
import { Button } from '@/ui/primitives/Button';
import { ChipGroup, type ChipOption } from '@/ui/primitives/ChipGroup';
import { IconButton } from '@/ui/primitives/IconButton';
import { LoadError } from '@/ui/primitives/LoadError';
import { TextField } from '@/ui/primitives/TextField';
import { type ToastOptions, useToast } from '@/ui/primitives/Toast';
import { SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

const APPLY_ERROR = 'Unable to apply saved meal. Check your connection and try again.';
const INVALID_DATE_ERROR = 'Enter a valid date in YYYY-MM-DD format.';
const UNDO_PARTIAL_ERROR =
  'Some meal entries could not be removed. Check your diary and try again.';
const UNDO_FAILED_ERROR = 'Unable to undo meal entries. Check your connection and try again.';

const SLOT_OPTIONS: readonly ChipOption<MealSlot>[] = MEAL_SLOTS.map((slot) => ({
  value: slot.id,
  label: slot.label,
}));

export interface ApplySavedMealSubmitResult {
  data?: NutritionDiaryDayResponse;
  error?: unknown;
  response?: { status?: number };
}

export interface UndoDeleteResult {
  error?: unknown;
  response?: { ok?: boolean; status?: number };
}

export interface ApplySavedMealSheetProps {
  visible: boolean;
  meal: Pick<SavedMealSummaryResponse, 'id' | 'name' | 'item_count' | 'totals'> | null;
  defaultDate: string;
  defaultSlot: MealSlot;
  onClose: () => void;
  onApplied: (appliedDate: string) => void;
  /** Optional callback after Undo deletes one or more applied entries. */
  onUndone?: (appliedDate: string) => void;
  /** Optional submit override so KitScreen can preview applying without network calls. */
  onSubmit?: (
    mealId: string,
    body: ApplySavedMealRequest,
  ) => Promise<ApplySavedMealSubmitResult>;
  /** Optional delete override so KitScreen can preview Undo without network calls. */
  onUndoDelete?: (entryId: string) => Promise<UndoDeleteResult>;
}

/**
 * Extracts the diary entry IDs appended by `applySavedMeal` from the returned day payload.
 * The backend serializes per-day writes and orders slot entries by `(created_at ASC, id ASC)`,
 * so the newly copied rows are the trailing `itemCount` entries in the target slot.
 */
export function extractAppliedEntryIds(
  day: NutritionDiaryDayResponse,
  targetSlot: MealSlot,
  itemCount: number,
): string[] {
  if (itemCount <= 0) {
    return [];
  }
  const slot = day.slots.find((item) => item.meal_slot === targetSlot);
  if (!slot || slot.entries.length === 0) {
    return [];
  }
  return slot.entries.slice(-itemCount).map((entry) => entry.id);
}

async function undoAppliedEntries({
  entryIds,
  mealName,
  slotLabel,
  appliedDate,
  deleteEntry,
  showToast,
  onUndone,
}: {
  entryIds: readonly string[];
  mealName: string;
  slotLabel: string;
  appliedDate: string;
  deleteEntry: (entryId: string) => Promise<UndoDeleteResult>;
  showToast: (options: ToastOptions) => void;
  onUndone?: (appliedDate: string) => void;
}): Promise<void> {
  if (entryIds.length === 0) {
    return;
  }

  const outcomes = await Promise.allSettled(
    entryIds.map((entryId) => Promise.resolve().then(() => deleteEntry(entryId))),
  );

  let saw401 = false;
  let succeededCount = 0;
  let failedCount = 0;

  for (const outcome of outcomes) {
    if (outcome.status === 'rejected') {
      failedCount += 1;
      continue;
    }

    const value = outcome.value;
    if (value.response?.status === 401) {
      saw401 = true;
      continue;
    }

    const hasError =
      value.error !== undefined || (value.response !== undefined && !value.response.ok);
    if (hasError) {
      failedCount += 1;
    } else {
      succeededCount += 1;
    }
  }

  if (saw401) {
    return;
  }

  if (succeededCount > 0) {
    onUndone?.(appliedDate);
  }

  if (failedCount > 0) {
    showToast({
      message: failedCount < entryIds.length ? UNDO_PARTIAL_ERROR : UNDO_FAILED_ERROR,
    });
    return;
  }

  showToast({ message: `Removed ${mealName} from ${slotLabel}` });
}

const defaultSubmit = (
  mealId: string,
  body: ApplySavedMealRequest,
): Promise<ApplySavedMealSubmitResult> =>
  applySavedMeal({ client: apiClient, path: { meal_id: mealId }, body });

const defaultUndoDelete = (entryId: string): Promise<UndoDeleteResult> =>
  deleteNutritionDiaryEntry({ client: apiClient, path: { entry_id: entryId } });

/** Shared bottom sheet to choose a target date and meal slot and apply a saved meal. */
export function ApplySavedMealSheet({
  visible,
  meal,
  defaultDate,
  defaultSlot,
  onClose,
  onApplied,
  onUndone,
  onSubmit = defaultSubmit,
  onUndoDelete = defaultUndoDelete,
}: ApplySavedMealSheetProps) {
  const { palette } = useTheme().firstLight;
  const showToast = useToast();

  const [dateInput, setDateInput] = useState(defaultDate);
  const [mealSlot, setMealSlot] = useState<MealSlot>(defaultSlot);
  const [dateError, setDateError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submitLockRef = useRef(false);

  const mealKey = meal ? `${meal.id}:${defaultDate}:${defaultSlot}` : '';
  const [prevOpen, setPrevOpen] = useState({ visible: false, mealKey: '' });
  if (visible !== prevOpen.visible || (visible && mealKey !== prevOpen.mealKey)) {
    setPrevOpen({ visible, mealKey });
    if (visible && meal) {
      setDateInput(defaultDate);
      setMealSlot(defaultSlot);
      setDateError(null);
      setSubmitError(null);
    }
  }

  const fallbackDate = isValidIsoDate(defaultDate) ? defaultDate : getLocalIsoDate();

  const stepDate = (deltaDays: number) => {
    if (submitLockRef.current) {
      return;
    }
    const trimmed = dateInput.trim();
    const base = isValidIsoDate(trimmed) ? trimmed : fallbackDate;
    setDateInput(stepIsoDate(base, deltaDays));
    if (dateError) {
      setDateError(null);
    }
    if (submitError) {
      setSubmitError(null);
    }
  };

  const handleCancel = () => {
    if (!submitLockRef.current) {
      onClose();
    }
  };

  const handleApply = async () => {
    if (submitLockRef.current || !meal) {
      return;
    }

    const trimmedDate = dateInput.trim();
    if (!isValidIsoDate(trimmedDate)) {
      setDateError(INVALID_DATE_ERROR);
      setSubmitError(null);
      return;
    }

    submitLockRef.current = true;
    setSubmitting(true);
    setDateError(null);
    setSubmitError(null);

    try {
      const result = await onSubmit(meal.id, {
        entry_date: trimmedDate,
        meal_slot: mealSlot,
      });

      if (result.response?.status === 401) {
        return;
      }

      if (result.data) {
        const createdIds = extractAppliedEntryIds(result.data, mealSlot, meal.item_count);
        const appliedSlotLabel = MEAL_SLOT_LABELS[mealSlot].toLowerCase();
        const mealName = meal.name;

        onApplied(trimmedDate);
        showToast({
          message: `${mealName} added to ${appliedSlotLabel}`,
          action:
            createdIds.length > 0
              ? {
                  label: 'Undo',
                  onPress: () => {
                    void undoAppliedEntries({
                      entryIds: createdIds,
                      mealName,
                      slotLabel: appliedSlotLabel,
                      appliedDate: trimmedDate,
                      deleteEntry: onUndoDelete,
                      showToast,
                      onUndone,
                    });
                  },
                }
              : undefined,
        });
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
    <BottomSheet
      testID="apply-saved-meal-modal"
      visible={visible && Boolean(meal)}
      label="Apply saved meal"
      onClose={onClose}
      dismissible={!submitting}
    >
      {meal ? (
        <>
          <View style={styles.identity}>
            <Text
              accessibilityRole="header"
              testID="apply-meal-name"
              style={[TYPE_ROLES.heading, { color: palette.ink }]}
            >
              {meal.name}
            </Text>
            <Text
              testID="apply-meal-macros"
              style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}
            >
              {formatMacroSummary(meal.totals)}
            </Text>
            <Text
              testID="apply-meal-item-count"
              style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}
            >
              {`${meal.item_count} ${meal.item_count === 1 ? 'item' : 'items'} · Copies independent ${meal.item_count === 1 ? 'entry' : 'entries'} into your diary.`}
            </Text>
          </View>

          <View style={styles.dateGroup}>
            <TextField
              testID="apply-meal-date-input"
              label="Target date"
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
              returnKeyType="done"
              onSubmitEditing={() => void handleApply()}
            />
            <View style={styles.dateStepperRow}>
              <IconButton
                testID="apply-meal-prev-date-button"
                icon="back"
                label="Previous day"
                disabled={submitting}
                onPress={() => stepDate(-1)}
              />
              <Text style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}>Step day</Text>
              <IconButton
                testID="apply-meal-next-date-button"
                icon="next"
                label="Next day"
                disabled={submitting}
                onPress={() => stepDate(1)}
              />
            </View>
          </View>

          <View style={styles.slotSection}>
            <Text style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}>Meal slot</Text>
            <ChipGroup
              testID="apply-meal-slot"
              label="Meal slot"
              options={SLOT_OPTIONS}
              value={mealSlot}
              onChange={setMealSlot}
              disabled={submitting}
            />
          </View>

          <LoadError
            testID="apply-meal-error"
            message={submitError}
            onRetry={() => void handleApply()}
          />

          <View style={styles.actions}>
            <Button
              testID="apply-meal-cancel-button"
              variant="secondary"
              label="Cancel"
              disabled={submitting}
              onPress={handleCancel}
            />
            <Button
              testID="apply-meal-confirm-button"
              label="Apply to diary"
              loading={submitting}
              onPress={() => void handleApply()}
              style={styles.confirmButton}
            />
          </View>
        </>
      ) : null}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  identity: {
    gap: SPACING.xs,
  },
  dateGroup: {
    gap: SPACING.sm,
  },
  dateStepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  slotSection: {
    gap: SPACING.sm,
  },
  actions: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
  confirmButton: {
    flex: 1,
  },
});
