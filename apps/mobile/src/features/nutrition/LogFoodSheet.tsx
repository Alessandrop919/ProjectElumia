// Shared First Light sheet for logging a custom food or Open Food Facts snapshot: US-0032 AC-5/AC-6.
import type {
  CreateNutritionDiaryEntryRequest,
  FoodCandidateResponse,
  NutritionDiaryEntryResponse,
} from '@elumia/api-client';
import { createNutritionDiaryEntry } from '@elumia/api-client';
import { useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { FoodThumb } from '@/features/nutrition/FoodThumb';
import {
  computeScaledTotals,
  formatKcalValue,
  formatMacroValue,
  MEAL_SLOTS,
  type MealSlot,
  parseQuantityGrams,
} from '@/features/nutrition/formatting';
import { useTheme } from '@/features/theme/ThemeProvider';
import { apiClient } from '@/lib/api';
import { parseApiError } from '@/lib/api-error';
import { BottomSheet } from '@/ui/primitives/BottomSheet';
import { Button } from '@/ui/primitives/Button';
import { ChipGroup, type ChipOption } from '@/ui/primitives/ChipGroup';
import { LoadError } from '@/ui/primitives/LoadError';
import { TextField } from '@/ui/primitives/TextField';
import { LINE_WIDTH, MIN_TOUCH_TARGET, RADIUS, SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

const LOG_FOOD_ERROR = 'Unable to log food entry. Check your connection and try again.';
const INVALID_QUANTITY_ERROR = 'Enter a quantity between 0.1 and 5,000 g.';
const PHOTO_CREDIT = 'Food photos and data: Open Food Facts, CC BY-SA.';

const SLOT_OPTIONS: readonly ChipOption<MealSlot>[] = MEAL_SLOTS.map((slot) => ({
  value: slot.id,
  label: slot.label,
}));

export interface LogFoodSubmitResult {
  data?: NutritionDiaryEntryResponse;
  error?: unknown;
  response?: { status?: number };
}

export interface LogFoodSheetProps {
  visible: boolean;
  food: FoodCandidateResponse | null;
  entryDate: string;
  initialSlot: MealSlot;
  onClose: () => void;
  onLogged: () => void;
  /** Optional submit override so KitScreen can preview logging without network calls. */
  onSubmit?: (body: CreateNutritionDiaryEntryRequest) => Promise<LogFoodSubmitResult>;
}

/** Builds a create-diary-entry payload for a custom food or Open Food Facts snapshot. */
export function buildDiaryEntryBody(
  candidate: FoodCandidateResponse,
  entryDate: string,
  mealSlot: MealSlot,
  quantityGrams: number,
): CreateNutritionDiaryEntryRequest | null {
  if (candidate.source_type === 'custom') {
    if (!candidate.custom_food_id) {
      return null;
    }
    return {
      entry_date: entryDate,
      meal_slot: mealSlot,
      item: {
        source_type: 'custom',
        custom_food_id: candidate.custom_food_id,
        quantity_g: quantityGrams,
      },
    };
  }
  if (!candidate.off_code) {
    return null;
  }
  return {
    entry_date: entryDate,
    meal_slot: mealSlot,
    item: {
      source_type: 'open_food_facts',
      off_code: candidate.off_code,
      quantity_g: quantityGrams,
      snapshot: {
        food_name: candidate.food_name,
        brand: candidate.brand,
        barcode: candidate.barcode,
        calories_kcal_100g: candidate.calories_kcal_100g,
        protein_g_100g: candidate.protein_g_100g,
        carbs_g_100g: candidate.carbs_g_100g,
        fat_g_100g: candidate.fat_g_100g,
      },
    },
  };
}

const defaultSubmit = (body: CreateNutritionDiaryEntryRequest): Promise<LogFoodSubmitResult> =>
  createNutritionDiaryEntry({ client: apiClient, body });

/** Shared bottom sheet to scale quantity, pick a meal slot, and log a food into the diary. */
export function LogFoodSheet({
  visible,
  food,
  entryDate,
  initialSlot,
  onClose,
  onLogged,
  onSubmit = defaultSubmit,
}: LogFoodSheetProps) {
  const { palette, derived, spectrum } = useTheme().firstLight;

  const [quantityInput, setQuantityInput] = useState('100');
  const [mealSlot, setMealSlot] = useState<MealSlot>(initialSlot);
  const [quantityError, setQuantityError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submitLockRef = useRef(false);

  const foodKey = food
    ? `${food.source_type}:${food.custom_food_id ?? food.off_code ?? food.food_name}:${entryDate}:${initialSlot}`
    : '';
  const [prevOpen, setPrevOpen] = useState({ visible: false, foodKey: '' });
  if (visible !== prevOpen.visible || (visible && foodKey !== prevOpen.foodKey)) {
    setPrevOpen({ visible, foodKey });
    if (visible && food) {
      setQuantityInput('100');
      setMealSlot(initialSlot);
      setQuantityError(null);
      setSubmitError(null);
    }
  }

  const parsedQuantity = useMemo(() => parseQuantityGrams(quantityInput), [quantityInput]);
  const previewTotals = useMemo(
    () => (food && parsedQuantity !== null ? computeScaledTotals(food, parsedQuantity) : null),
    [food, parsedQuantity],
  );

  const handleCancel = () => {
    if (!submitLockRef.current) {
      onClose();
    }
  };

  const handleSubmit = async () => {
    if (submitLockRef.current || !food) {
      return;
    }

    const parsed = parseQuantityGrams(quantityInput);
    if (parsed === null) {
      setQuantityError(INVALID_QUANTITY_ERROR);
      setSubmitError(null);
      return;
    }

    const body = buildDiaryEntryBody(food, entryDate, mealSlot, parsed);
    if (!body) {
      setSubmitError(LOG_FOOD_ERROR);
      return;
    }

    submitLockRef.current = true;
    setSubmitting(true);
    setQuantityError(null);
    setSubmitError(null);

    try {
      const result = await onSubmit(body);

      if (result.response?.status === 401) {
        return;
      }

      if (result.data) {
        onLogged();
        return;
      }

      const parsedErr = parseApiError(result.error, LOG_FOOD_ERROR);
      if (parsedErr.fieldErrors.quantity_g) {
        setQuantityError(parsedErr.fieldErrors.quantity_g);
      }
      setSubmitError(parsedErr.message);
    } catch (err) {
      setSubmitError(parseApiError(err, LOG_FOOD_ERROR).message);
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  const sourceLabel = food?.source_type === 'custom' ? 'Custom' : 'Open Food Facts';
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
      testID="log-food-modal"
      visible={visible && Boolean(food)}
      label="Log food"
      onClose={onClose}
      dismissible={!submitting}
    >
      {food ? (
        <>
          <View style={styles.header}>
            <FoodThumb testID="log-food-thumb" uri={food.image_url} />
            <View style={styles.identity}>
              <Text
                accessibilityRole="header"
                testID="log-food-name"
                style={[TYPE_ROLES.heading, { color: palette.ink }]}
              >
                {food.food_name}
              </Text>
              {food.brand ? (
                <Text style={[TYPE_ROLES.body, { color: palette.inkSecondary }]}>{food.brand}</Text>
              ) : null}
              <Text style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}>
                {`${sourceLabel} · ${entryDate}`}
              </Text>
              {food.source_type === 'open_food_facts' ? (
                <Text
                  testID="log-food-photo-credit"
                  style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}
                >
                  {PHOTO_CREDIT}
                </Text>
              ) : null}
            </View>
          </View>

          <View
            testID="log-food-preview"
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
                  testID={`log-food-preview-${cell.key}`}
                  style={[TYPE_ROLES.value, { color: palette.ink }]}
                  numberOfLines={1}
                >
                  {cell.value}
                </Text>
              </View>
            ))}
          </View>

          <TextField
            testID="log-food-quantity-input"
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
            editable={!submitting}
            returnKeyType="done"
            onSubmitEditing={() => void handleSubmit()}
          />

          <View style={styles.slotSection}>
            <Text style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}>Meal slot</Text>
            <ChipGroup
              testID="log-food-slot"
              label="Meal slot"
              options={SLOT_OPTIONS}
              value={mealSlot}
              onChange={setMealSlot}
              disabled={submitting}
            />
          </View>

          <LoadError
            testID="log-food-error"
            message={submitError}
            onRetry={() => void handleSubmit()}
          />

          <View style={styles.actions}>
            <Button
              testID="log-food-cancel-button"
              variant="secondary"
              label="Cancel"
              disabled={submitting}
              onPress={handleCancel}
            />
            <Button
              testID="log-food-submit-button"
              label="Log food"
              loading={submitting}
              onPress={() => void handleSubmit()}
              style={styles.submitButton}
            />
          </View>
        </>
      ) : null}
    </BottomSheet>
  );
}

const DOT_SIZE = 7;

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.md,
  },
  identity: {
    flex: 1,
    minWidth: 0,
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
  submitButton: {
    flex: 1,
  },
});
