// First Light sheet for editing or deleting a logged diary entry, with Undo: US-0032 AC-3/AC-9.
import type {
  CreateNutritionDiaryEntryRequest,
  NutritionDiaryEntryResponse,
  UpdateNutritionDiaryEntryRequest,
} from '@elumia/api-client';
import {
  createNutritionDiaryEntry,
  deleteNutritionDiaryEntry,
  updateNutritionDiaryEntry,
} from '@elumia/api-client';
import { useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import {
  computeScaledTotals,
  formatKcalValue,
  formatMacroValue,
  MEAL_SLOT_LABELS,
  MEAL_SLOTS,
  type MealSlot,
  parseQuantityGrams,
} from '@/features/nutrition/formatting';
import {
  buildDiaryEntryBody,
  type LogFoodSubmitResult,
} from '@/features/nutrition/LogFoodSheet';
import { useTheme } from '@/features/theme/ThemeProvider';
import { apiClient } from '@/lib/api';
import { parseApiError } from '@/lib/api-error';
import { BottomSheet } from '@/ui/primitives/BottomSheet';
import { Button } from '@/ui/primitives/Button';
import { ChipGroup, type ChipOption } from '@/ui/primitives/ChipGroup';
import { LoadError } from '@/ui/primitives/LoadError';
import { TextField } from '@/ui/primitives/TextField';
import { type ToastOptions, useToast } from '@/ui/primitives/Toast';
import { LINE_WIDTH, MIN_TOUCH_TARGET, RADIUS, SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

const UPDATE_ERROR = 'Unable to update diary entry. Check your connection and try again.';
const DELETE_ERROR = 'Unable to delete diary entry. Check your connection and try again.';
const INVALID_QUANTITY_ERROR = 'Enter a quantity between 0.1 and 5,000 g.';

const SLOT_OPTIONS: readonly ChipOption<MealSlot>[] = MEAL_SLOTS.map((slot) => ({
  value: slot.id,
  label: slot.label,
}));

export interface DeleteDiaryEntryResult {
  error?: unknown;
  response?: { ok?: boolean; status?: number };
}

export interface EditDiaryEntrySheetProps {
  visible: boolean;
  entry: NutritionDiaryEntryResponse | null;
  onClose: () => void;
  onSaved: () => void;
  onDeleted: () => void;
  /**
   * Reload the day after an Undo attempt, successful or not. It can run after the sheet has
   * unmounted or the day has changed, so it must read the current date when it runs.
   */
  onRestored: () => void;
  /** Optional request overrides so KitScreen can preview the sheet without network calls. */
  onSubmit?: (
    entryId: string,
    body: UpdateNutritionDiaryEntryRequest,
  ) => Promise<LogFoodSubmitResult>;
  onDelete?: (entryId: string) => Promise<DeleteDiaryEntryResult>;
  onRestore?: (body: CreateNutritionDiaryEntryRequest) => Promise<LogFoodSubmitResult>;
}

const defaultSubmit = (
  entryId: string,
  body: UpdateNutritionDiaryEntryRequest,
): Promise<LogFoodSubmitResult> =>
  updateNutritionDiaryEntry({ client: apiClient, path: { entry_id: entryId }, body });

const defaultDelete = (entryId: string): Promise<DeleteDiaryEntryResult> =>
  deleteNutritionDiaryEntry({ client: apiClient, path: { entry_id: entryId } });

const defaultRestore = (body: CreateNutritionDiaryEntryRequest): Promise<LogFoodSubmitResult> =>
  createNutritionDiaryEntry({ client: apiClient, body });

/** Lives outside the component: Undo is pressed after the sheet has closed or unmounted. */
async function restoreEntry({
  body,
  foodName,
  createEntry,
  showToast,
  onRestored,
}: {
  body: CreateNutritionDiaryEntryRequest;
  foodName: string;
  createEntry: (body: CreateNutritionDiaryEntryRequest) => Promise<LogFoodSubmitResult>;
  showToast: (options: ToastOptions) => void;
  onRestored: () => void;
}): Promise<void> {
  const failed = `Unable to restore ${foodName}. Check your diary and add it again.`;
  try {
    const result = await createEntry(body);
    if (result.response?.status === 401) {
      return;
    }
    // Reload even on failure: the create may have committed with its response lost.
    onRestored();
    showToast({ message: result.data ? `${foodName} restored` : failed });
  } catch {
    onRestored();
    showToast({ message: failed });
  }
}

/** Bottom sheet to change a diary entry's quantity and meal slot, or delete it with Undo. */
export function EditDiaryEntrySheet({
  visible,
  entry,
  onClose,
  onSaved,
  onDeleted,
  onRestored,
  onSubmit = defaultSubmit,
  onDelete = defaultDelete,
  onRestore = defaultRestore,
}: EditDiaryEntrySheetProps) {
  const { palette, derived, spectrum } = useTheme().firstLight;
  const showToast = useToast();

  const [quantityInput, setQuantityInput] = useState('');
  const [mealSlot, setMealSlot] = useState<MealSlot>('breakfast');
  const [quantityError, setQuantityError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<{
    action: 'save' | 'delete';
    message: string;
  } | null>(null);
  const [pending, setPending] = useState<'save' | 'delete' | null>(null);
  const busyRef = useRef(false);
  const busy = pending !== null;

  const openKey = visible && entry ? `${entry.id}:${entry.updated_at}` : '';
  const [prevOpenKey, setPrevOpenKey] = useState('');
  if (openKey !== prevOpenKey) {
    setPrevOpenKey(openKey);
    if (openKey && entry) {
      setQuantityInput(String(entry.quantity_g));
      setMealSlot(entry.meal_slot);
      setQuantityError(null);
      setSubmitError(null);
    }
  }

  const parsedQuantity = useMemo(() => parseQuantityGrams(quantityInput), [quantityInput]);
  const previewTotals = useMemo(
    () => (entry && parsedQuantity !== null ? computeScaledTotals(entry, parsedQuantity) : null),
    [entry, parsedQuantity],
  );

  const handleCancel = () => {
    if (!busyRef.current) {
      onClose();
    }
  };

  const handleSave = async () => {
    if (busyRef.current || !entry) {
      return;
    }

    const parsed = parseQuantityGrams(quantityInput);
    if (parsed === null) {
      setQuantityError(INVALID_QUANTITY_ERROR);
      setSubmitError(null);
      return;
    }

    busyRef.current = true;
    setPending('save');
    setQuantityError(null);
    setSubmitError(null);

    try {
      const result = await onSubmit(entry.id, { quantity_g: parsed, meal_slot: mealSlot });

      if (result.response?.status === 401) {
        return;
      }

      if (result.data) {
        onSaved();
        return;
      }

      const parsedErr = parseApiError(result.error, UPDATE_ERROR);
      if (parsedErr.fieldErrors.quantity_g) {
        setQuantityError(parsedErr.fieldErrors.quantity_g);
      }
      setSubmitError({ action: 'save', message: parsedErr.message });
    } catch (err) {
      setSubmitError({ action: 'save', message: parseApiError(err, UPDATE_ERROR).message });
    } finally {
      busyRef.current = false;
      setPending(null);
    }
  };

  const handleDelete = async () => {
    if (busyRef.current || !entry) {
      return;
    }

    busyRef.current = true;
    setPending('delete');
    setSubmitError(null);

    try {
      const result = await onDelete(entry.id);

      if (result.response?.status === 401) {
        return;
      }

      if (!result.response?.ok) {
        setSubmitError({
          action: 'delete',
          message: parseApiError(result.error, DELETE_ERROR).message,
        });
        return;
      }

      // The saved snapshot, not the unsaved edits. `null` for a custom entry whose food is gone.
      const body = buildDiaryEntryBody(entry, entry.entry_date, entry.meal_slot, entry.quantity_g);
      const removed = `${entry.food_name} removed from ${MEAL_SLOT_LABELS[entry.meal_slot].toLowerCase()}`;

      onClose();
      onDeleted();
      showToast(
        body
          ? {
              message: removed,
              action: {
                label: 'Undo',
                onPress: () =>
                  void restoreEntry({
                    body,
                    foodName: entry.food_name,
                    createEntry: onRestore,
                    showToast,
                    onRestored,
                  }),
              },
            }
          : { message: `${removed}. It cannot be restored.` },
      );
    } catch (err) {
      setSubmitError({ action: 'delete', message: parseApiError(err, DELETE_ERROR).message });
    } finally {
      busyRef.current = false;
      setPending(null);
    }
  };

  const sourceLabel = entry?.source_type === 'custom' ? 'Custom' : 'Open Food Facts';
  const previewCells = [
    {
      key: 'kcal',
      label: 'Calories',
      dotColor: null,
      value: previewTotals ? formatKcalValue(previewTotals.calories_kcal) : '—',
    },
    {
      key: 'protein',
      label: 'Protein',
      dotColor: spectrum.protein,
      value: previewTotals ? `${formatMacroValue(previewTotals.protein_g)}g` : '—',
    },
    {
      key: 'carbs',
      label: 'Carbs',
      dotColor: spectrum.carbs,
      value: previewTotals ? `${formatMacroValue(previewTotals.carbs_g)}g` : '—',
    },
    {
      key: 'fat',
      label: 'Fat',
      dotColor: spectrum.fat,
      value: previewTotals ? `${formatMacroValue(previewTotals.fat_g)}g` : '—',
    },
  ] as const;

  return (
    <BottomSheet
      testID="edit-diary-entry-modal"
      visible={visible && Boolean(entry)}
      label="Edit diary entry"
      onClose={onClose}
      dismissible={!busy}
    >
      {entry ? (
        <>
          <View style={styles.identity}>
            <Text
              accessibilityRole="header"
              testID="edit-entry-food-name"
              style={[TYPE_ROLES.heading, { color: palette.ink }]}
            >
              {entry.food_name}
            </Text>
            {entry.brand ? (
              <Text style={[TYPE_ROLES.body, { color: palette.inkSecondary }]}>{entry.brand}</Text>
            ) : null}
            <Text style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}>
              {`${sourceLabel} · ${entry.entry_date}`}
            </Text>
          </View>

          <View
            testID="edit-entry-preview"
            style={[
              styles.previewGrid,
              { borderColor: derived.line, backgroundColor: derived.glass },
            ]}
          >
            {previewCells.map((cell, index) => (
              <View
                key={cell.key}
                style={[
                  styles.previewCell,
                  index > 0 && { borderLeftWidth: LINE_WIDTH, borderLeftColor: derived.line },
                ]}
              >
                <View style={styles.previewLabelRow}>
                  {cell.dotColor ? (
                    <View style={[styles.dot, { backgroundColor: cell.dotColor }]} />
                  ) : null}
                  <Text style={[TYPE_ROLES.micro, { color: palette.inkSecondary }]}>
                    {cell.label}
                  </Text>
                </View>
                <Text
                  testID={`edit-entry-preview-${cell.key}`}
                  style={[TYPE_ROLES.value, { color: palette.ink }]}
                  numberOfLines={1}
                >
                  {cell.value}
                </Text>
              </View>
            ))}
          </View>

          <TextField
            testID="edit-entry-quantity-input"
            label="Quantity (g)"
            keyboardType="decimal-pad"
            placeholder="100"
            helperText="0.1–5,000 g (dot or comma)"
            value={quantityInput}
            onChangeText={(text) => {
              setQuantityInput(text);
              if (quantityError) {
                setQuantityError(null);
              }
            }}
            error={quantityError}
            editable={!busy}
            returnKeyType="done"
            onSubmitEditing={() => void handleSave()}
          />

          <View style={styles.slotSection}>
            <Text style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}>Meal slot</Text>
            <ChipGroup
              testID="edit-entry-slot"
              label="Meal slot"
              options={SLOT_OPTIONS}
              value={mealSlot}
              onChange={setMealSlot}
              disabled={busy}
            />
          </View>

          <LoadError
            testID="edit-entry-error"
            message={submitError?.message ?? null}
            onRetry={() =>
              void (submitError?.action === 'delete' ? handleDelete() : handleSave())
            }
          />

          <View style={styles.actions}>
            <Button
              testID="edit-entry-cancel-button"
              variant="secondary"
              label="Cancel"
              disabled={busy}
              onPress={handleCancel}
            />
            <Button
              testID="edit-entry-save-button"
              label="Save"
              loading={pending === 'save'}
              disabled={pending === 'delete'}
              onPress={() => void handleSave()}
              style={styles.saveButton}
            />
          </View>

          <Button
            testID="edit-entry-delete-button"
            variant="danger"
            label="Delete"
            loading={pending === 'delete'}
            disabled={pending === 'save'}
            onPress={() => void handleDelete()}
          />
        </>
      ) : null}
    </BottomSheet>
  );
}

const DOT_SIZE = 7;

const styles = StyleSheet.create({
  identity: {
    gap: SPACING.xs,
  },
  previewGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    borderWidth: LINE_WIDTH,
    borderRadius: RADIUS.control,
    overflow: 'hidden',
  },
  previewCell: {
    flexGrow: 1,
    minWidth: MIN_TOUCH_TARGET * 1.5,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    gap: SPACING.xs,
  },
  previewLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  dot: {
    width: DOT_SIZE,
    height: DOT_SIZE,
    borderRadius: RADIUS.pill,
  },
  slotSection: {
    gap: SPACING.sm,
  },
  actions: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
  saveButton: {
    flex: 1,
  },
});
