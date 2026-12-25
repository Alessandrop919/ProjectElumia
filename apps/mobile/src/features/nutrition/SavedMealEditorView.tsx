// First Light create/edit form for saved meals and its discard guard: US-0032 AC-8, AC-10, AC-11.
import type {
  FoodCandidateResponse,
  NutritionDiaryEntryResponse,
  NutritionSnapshotFields,
  SavedMealDetailResponse,
  SavedMealItemInput,
  SavedMealItemResponse,
} from '@elumia/api-client';
import { type Href, Stack, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Platform, StyleSheet, View } from 'react-native';

import { parseQuantityGrams } from '@/features/nutrition/formatting';
import {
  SavedMealFoodPickerSheet,
  type SavedMealFoodPickerSheetProps,
} from '@/features/nutrition/SavedMealFoodPickerSheet';
import {
  MAX_SAVED_MEAL_ITEMS,
  SavedMealItemsSection,
} from '@/features/nutrition/SavedMealItemsSection';
import { parseApiError } from '@/lib/api-error';
import { Button } from '@/ui/primitives/Button';
import { Dialog } from '@/ui/primitives/Dialog';
import { LoadError } from '@/ui/primitives/LoadError';
import { TextField } from '@/ui/primitives/TextField';
import { SPACING } from '@/ui/tokens';

export { MAX_SAVED_MEAL_ITEMS };
export const MAX_MEAL_NAME_LENGTH = 80;
export const SAVED_MEALS_ROUTE = '/(app)/nutrition?view=meals' as Href;

export interface SavedMealItemDraft {
  localId: string;
  sourceType: 'custom' | 'open_food_facts';
  customFoodId: string | null;
  offCode: string | null;
  foodName: string;
  brand: string | null;
  barcode: string | null;
  caloriesKcal100g: number;
  proteinG100g: number;
  carbsG100g: number;
  fatG100g: number;
  quantityInput: string;
  initialQuantityGrams?: number;
  /**
   * Inline snapshot preserved for existing/captured custom-food items (CUJ 4) and OFF items.
   * Left undefined for newly picked Custom Foods so FastAPI snapshots the live custom food row.
   */
  preservedSnapshot?: NutritionSnapshotFields;
}

export interface SavedMealSubmitPayload {
  name: string;
  items: SavedMealItemInput[];
  itemsUnchangedFromInitial: boolean;
}

export interface SavedMealSubmitResult {
  data?: SavedMealDetailResponse;
  error?: unknown;
  response?: { status?: number };
}

export interface SavedMealEditorViewProps {
  initialName?: string;
  initialItems?: SavedMealItemDraft[];
  submitLabel: string;
  saveErrorFallback: string;
  submitting?: boolean;
  onSubmit: (payload: SavedMealSubmitPayload) => Promise<SavedMealSubmitResult>;
  onCancel: () => void;
  onSuccess: (meal: SavedMealDetailResponse) => void;
  onDirtyChange?: (dirty: boolean) => void;
  /** Food picker loader overrides so KitScreen can preview without network calls. */
  loadCustom?: SavedMealFoodPickerSheetProps['loadCustom'];
  searchOff?: SavedMealFoodPickerSheetProps['searchOff'];
}

export function navigateBackToSavedMeals(router: {
  back: () => void;
  replace: (href: Href) => void;
  canGoBack?: () => boolean;
}) {
  if (router.canGoBack?.()) {
    router.back();
  } else {
    router.replace(SAVED_MEALS_ROUTE);
  }
}

/** A stored meal item or diary entry keeps its own snapshot, whatever happens to the food. */
function draftFromSnapshot(
  source: SavedMealItemResponse | NutritionDiaryEntryResponse,
): SavedMealItemDraft {
  return {
    localId: source.id,
    sourceType: source.source_type,
    customFoodId: source.custom_food_id,
    offCode: source.off_code,
    foodName: source.food_name,
    brand: source.brand,
    barcode: source.barcode,
    caloriesKcal100g: source.calories_kcal_100g,
    proteinG100g: source.protein_g_100g,
    carbsG100g: source.carbs_g_100g,
    fatG100g: source.fat_g_100g,
    quantityInput: String(source.quantity_g),
    initialQuantityGrams: source.quantity_g,
    preservedSnapshot: {
      food_name: source.food_name,
      brand: source.brand,
      barcode: source.barcode,
      calories_kcal_100g: source.calories_kcal_100g,
      protein_g_100g: source.protein_g_100g,
      carbs_g_100g: source.carbs_g_100g,
      fat_g_100g: source.fat_g_100g,
    },
  };
}

export function savedMealItemFromResponse(item: SavedMealItemResponse): SavedMealItemDraft {
  return draftFromSnapshot(item);
}

export function savedMealItemFromDiaryEntry(
  entry: NutritionDiaryEntryResponse,
): SavedMealItemDraft {
  return draftFromSnapshot(entry);
}

export function savedMealItemFromCandidate(
  candidate: FoodCandidateResponse,
  localId: string,
): SavedMealItemDraft {
  return {
    localId,
    sourceType: candidate.source_type,
    customFoodId: candidate.custom_food_id,
    offCode: candidate.off_code,
    foodName: candidate.food_name,
    brand: candidate.brand,
    barcode: candidate.barcode,
    caloriesKcal100g: candidate.calories_kcal_100g,
    proteinG100g: candidate.protein_g_100g,
    carbsG100g: candidate.carbs_g_100g,
    fatG100g: candidate.fat_g_100g,
    quantityInput: '100',
    preservedSnapshot:
      candidate.source_type === 'open_food_facts'
        ? {
            food_name: candidate.food_name,
            brand: candidate.brand,
            barcode: candidate.barcode,
            calories_kcal_100g: candidate.calories_kcal_100g,
            protein_g_100g: candidate.protein_g_100g,
            carbs_g_100g: candidate.carbs_g_100g,
            fat_g_100g: candidate.fat_g_100g,
          }
        : undefined,
  };
}

function hasControlChars(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code < 0x20 || code === 0x7f) {
      return true;
    }
  }
  return false;
}

function serializeDraftSignature(name: string, items: readonly SavedMealItemDraft[]): string {
  return JSON.stringify({
    name,
    items: items.map((item) => ({
      localId: item.localId,
      quantityInput: item.quantityInput,
    })),
  });
}

function toSavedMealItemInput(
  item: SavedMealItemDraft,
  quantityGrams: number,
): SavedMealItemInput | null {
  if (item.sourceType === 'custom') {
    if (item.preservedSnapshot) {
      return {
        source_type: 'custom',
        custom_food_id: item.customFoodId,
        snapshot: item.preservedSnapshot,
        quantity_g: quantityGrams,
      };
    }
    if (!item.customFoodId) {
      return null;
    }
    return {
      source_type: 'custom',
      custom_food_id: item.customFoodId,
      quantity_g: quantityGrams,
    };
  }

  if (!item.offCode) {
    return null;
  }

  const snapshot: NutritionSnapshotFields = item.preservedSnapshot ?? {
    food_name: item.foodName,
    brand: item.brand,
    barcode: item.barcode,
    calories_kcal_100g: item.caloriesKcal100g,
    protein_g_100g: item.proteinG100g,
    carbs_g_100g: item.carbsG100g,
    fat_g_100g: item.fatG100g,
  };

  return {
    source_type: 'open_food_facts',
    off_code: item.offCode,
    snapshot,
    quantity_g: quantityGrams,
  };
}

export interface UseSavedMealDiscardGuardOptions {
  dirty: boolean;
  busy: boolean;
  onDiscard: () => void;
}

/** Coordinates hardware back button, gesture lock, and discard confirmation dialog. */
export function useSavedMealDiscardGuard({
  dirty,
  busy,
  onDiscard,
}: UseSavedMealDiscardGuardOptions) {
  const [discardVisible, setDiscardVisible] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (Platform.OS === 'web') {
        return;
      }
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        if (busy) {
          return true;
        }
        if (!dirty) {
          return false;
        }
        setDiscardVisible(true);
        return true;
      });
      return () => subscription.remove();
    }, [busy, dirty]),
  );

  const requestLeave = useCallback(() => {
    if (busy) {
      return;
    }
    if (dirty) {
      setDiscardVisible(true);
      return;
    }
    onDiscard();
  }, [busy, dirty, onDiscard]);

  const discardModal = (
    <>
      <Stack.Screen options={{ gestureEnabled: !dirty && !busy }} />
      <Dialog
        testID="saved-meal-discard"
        visible={discardVisible}
        title="Discard unsaved changes?"
        message="Your edits to this saved meal have not been saved."
        cancelLabel="Keep editing"
        confirmLabel="Discard"
        onCancel={() => setDiscardVisible(false)}
        onConfirm={() => {
          setDiscardVisible(false);
          onDiscard();
        }}
      />
    </>
  );

  return { requestLeave, discardModal };
}

/**
 * Saved Meal create/edit form with food picker, live rollup, and <= 30 item cap.
 * `initialName` and `initialItems` seed the fields once: give the view a `key` to load others.
 */
export function SavedMealEditorView({
  initialName = '',
  initialItems = [],
  submitLabel,
  saveErrorFallback,
  submitting: externalSubmitting = false,
  onSubmit,
  onCancel,
  onSuccess,
  onDirtyChange,
  loadCustom,
  searchOff,
}: SavedMealEditorViewProps) {
  const [name, setName] = useState(initialName);
  const [items, setItems] = useState<SavedMealItemDraft[]>(initialItems);
  const [nameError, setNameError] = useState<string | null>(null);
  const [itemsError, setItemsError] = useState<string | null>(null);
  const [quantityErrors, setQuantityErrors] = useState<Record<string, string>>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [pickerVisible, setPickerVisible] = useState(false);

  const saveLockRef = useRef(false);
  const nextIdRef = useRef(1);
  const busy = saving || externalSubmitting;

  const initialSignature = useMemo(
    () => serializeDraftSignature(initialName, initialItems),
    [initialName, initialItems],
  );
  const currentSignature = useMemo(() => serializeDraftSignature(name, items), [name, items]);
  const isDirty = currentSignature !== initialSignature;

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  const itemsUnchangedFromInitial = useMemo(() => {
    if (items.length !== initialItems.length) {
      return false;
    }
    return items.every((item, index) => {
      const initialItem = initialItems[index];
      if (!initialItem || item.localId !== initialItem.localId) {
        return false;
      }
      const parsed = parseQuantityGrams(item.quantityInput);
      return parsed !== null && parsed === initialItem.initialQuantityGrams;
    });
  }, [items, initialItems]);

  const handleSelectFood = (candidate: FoodCandidateResponse) => {
    if (items.length >= MAX_SAVED_MEAL_ITEMS) {
      return;
    }
    const localId = `added-${nextIdRef.current++}`;
    setItems((prev) => [...prev, savedMealItemFromCandidate(candidate, localId)]);
    setItemsError(null);
    setSaveError(null);
  };

  const clearQuantityError = (localId: string) => {
    setQuantityErrors((prev) => {
      if (!prev[localId]) {
        return prev;
      }
      const next = { ...prev };
      delete next[localId];
      return next;
    });
  };

  const handleQuantityChange = (localId: string, text: string) => {
    setItems((prev) =>
      prev.map((item) => (item.localId === localId ? { ...item, quantityInput: text } : item)),
    );
    clearQuantityError(localId);
    setSaveError(null);
  };

  const handleMoveItem = (index: number, delta: -1 | 1) => {
    const targetIndex = index + delta;
    if (targetIndex < 0 || targetIndex >= items.length) {
      return;
    }
    setItems((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(targetIndex, 0, moved);
      return next;
    });
    setSaveError(null);
  };

  const handleRemoveItem = (localId: string) => {
    setItems((prev) => prev.filter((item) => item.localId !== localId));
    clearQuantityError(localId);
    setItemsError(null);
    setSaveError(null);
  };

  const handleSave = async () => {
    if (saveLockRef.current || busy) {
      return;
    }

    const trimmedName = name.trim();
    let nextNameError: string | null = null;
    if (!trimmedName) {
      nextNameError = 'Enter a meal name (1–80 characters).';
    } else if (trimmedName.length > MAX_MEAL_NAME_LENGTH || hasControlChars(trimmedName)) {
      nextNameError = 'Meal name must be 1–80 characters without control characters.';
    }

    let nextItemsError: string | null = null;
    if (items.length === 0) {
      nextItemsError = 'Add at least 1 food item to save this meal.';
    } else if (items.length > MAX_SAVED_MEAL_ITEMS) {
      nextItemsError = `Saved meals support up to ${MAX_SAVED_MEAL_ITEMS} items. Remove ${
        items.length - MAX_SAVED_MEAL_ITEMS
      } items before saving.`;
    }

    const nextQuantityErrors: Record<string, string> = {};
    const payloadItems: SavedMealItemInput[] = [];

    for (const item of items) {
      const parsedQty = parseQuantityGrams(item.quantityInput);
      if (parsedQty === null) {
        nextQuantityErrors[item.localId] = 'Enter a quantity between 0.1 and 5,000 g.';
        continue;
      }
      const converted = toSavedMealItemInput(item, parsedQty);
      if (!converted) {
        nextQuantityErrors[item.localId] = 'Food reference is missing required source data.';
        continue;
      }
      payloadItems.push(converted);
    }

    if (
      nextNameError ||
      nextItemsError ||
      Object.keys(nextQuantityErrors).length > 0 ||
      payloadItems.length !== items.length
    ) {
      setNameError(nextNameError);
      setItemsError(nextItemsError);
      setQuantityErrors(nextQuantityErrors);
      setSaveError(null);
      return;
    }

    saveLockRef.current = true;
    setSaving(true);
    setNameError(null);
    setItemsError(null);
    setQuantityErrors({});
    setSaveError(null);

    try {
      const result = await onSubmit({
        name: trimmedName,
        items: payloadItems,
        itemsUnchangedFromInitial,
      });

      if (result.response?.status === 401) {
        return;
      }

      if (result.data) {
        onSuccess(result.data);
        return;
      }

      const parsed = parseApiError(result.error, saveErrorFallback);
      if (parsed.fieldErrors.name) {
        setNameError(parsed.fieldErrors.name);
      }
      setSaveError(parsed.message);
    } catch (err) {
      setSaveError(parseApiError(err, saveErrorFallback).message);
    } finally {
      saveLockRef.current = false;
      setSaving(false);
    }
  };

  return (
    <View style={styles.container}>
      <View testID="saved-meal-identity-card">
        <TextField
          testID="saved-meal-name-input"
          label="Meal name"
          autoCapitalize="sentences"
          placeholder="Morning Oats Bowl"
          helperText="Required · 1–80 characters"
          value={name}
          onChangeText={(text) => {
            setName(text);
            setNameError(null);
            setSaveError(null);
          }}
          error={nameError}
          editable={!busy}
          maxLength={MAX_MEAL_NAME_LENGTH}
        />
      </View>

      <SavedMealItemsSection
        items={items}
        quantityErrors={quantityErrors}
        itemsError={itemsError}
        disabled={busy}
        onAddFood={() => setPickerVisible(true)}
        onQuantityChange={handleQuantityChange}
        onMoveItem={handleMoveItem}
        onRemoveItem={handleRemoveItem}
      />

      <LoadError
        testID="saved-meal-save-error"
        message={saveError}
        onRetry={() => void handleSave()}
      />

      <View style={styles.actions}>
        <Button
          testID="saved-meal-cancel-button"
          variant="secondary"
          label="Cancel"
          disabled={busy}
          onPress={onCancel}
        />
        <Button
          testID="saved-meal-save-button"
          label={submitLabel}
          loading={saving}
          disabled={busy || items.length > MAX_SAVED_MEAL_ITEMS}
          onPress={() => void handleSave()}
          style={styles.saveButton}
        />
      </View>

      <SavedMealFoodPickerSheet
        visible={pickerVisible}
        onClose={() => setPickerVisible(false)}
        onSelectFood={handleSelectFood}
        loadCustom={loadCustom}
        searchOff={searchOff}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: SPACING.xxl,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.md,
  },
  saveButton: {
    flexGrow: 1,
  },
});
