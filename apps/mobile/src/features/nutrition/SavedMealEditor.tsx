import type {
  CustomFoodResponse,
  FoodCandidateResponse,
  NutritionDiaryEntryResponse,
  NutritionSnapshotFields,
  NutritionTotalsResponse,
  SavedMealDetailResponse,
  SavedMealItemInput,
  SavedMealItemResponse,
  SavedMealWriteRequest,
} from '@elumia/api-client';
import { listCustomFoods, searchOpenFoodFacts } from '@elumia/api-client';
import { type Href, Stack, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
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
  computeScaledTotals,
  formatKcalValue,
  formatMacroSummary,
  formatMacroValue,
  parseQuantityGrams,
  roundNutritionValue,
} from '@/features/nutrition/formatting';
import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES, TABULAR_NUMS } from '@/features/theme/tokens';
import { ConfirmModal } from '@/features/workouts/ConfirmModal';
import { apiClient } from '@/lib/api';

export const MAX_SAVED_MEAL_ITEMS = 30;
export const MAX_MEAL_NAME_LENGTH = 80;
export const SAVED_MEALS_ROUTE = '/(app)/nutrition?view=meals' as Href;

const CUSTOM_PAGE_LIMIT = 100;
const OFF_SEARCH_LIMIT = 20;
const OFF_MIN_QUERY_LENGTH = 2;
const SEARCH_DEBOUNCE_MS = 300;

const CUSTOM_LOAD_ERROR = 'Unable to load custom foods. Check your connection and try again.';
const OFF_SEARCH_ERROR =
  'Open Food Facts is temporarily unavailable. Your Custom Foods remain available above.';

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

export interface SavedMealEditorProps {
  mode: 'create' | 'edit';
  initialName?: string;
  initialItems?: SavedMealItemDraft[];
  submitLabel: string;
  saveErrorFallback: string;
  submitting?: boolean;
  onSubmit: (payload: SavedMealSubmitPayload) => Promise<SavedMealSubmitResult>;
  onCancel: () => void;
  onSuccess: (meal: SavedMealDetailResponse) => void;
  onDirtyChange?: (dirty: boolean) => void;
}

export function navigateBackToSavedMeals(router: {
  back: () => void;
  replace: (href: Href) => void;
  canGoBack?: () => boolean;
}) {
  if (typeof router.canGoBack === 'function' ? router.canGoBack() : false) {
    router.back();
  } else {
    router.replace(SAVED_MEALS_ROUTE);
  }
}

export function savedMealItemFromResponse(item: SavedMealItemResponse): SavedMealItemDraft {
  return {
    localId: item.id,
    sourceType: item.source_type,
    customFoodId: item.custom_food_id,
    offCode: item.off_code,
    foodName: item.food_name,
    brand: item.brand,
    barcode: item.barcode,
    caloriesKcal100g: item.calories_kcal_100g,
    proteinG100g: item.protein_g_100g,
    carbsG100g: item.carbs_g_100g,
    fatG100g: item.fat_g_100g,
    quantityInput: String(item.quantity_g),
    initialQuantityGrams: item.quantity_g,
    preservedSnapshot: {
      food_name: item.food_name,
      brand: item.brand,
      barcode: item.barcode,
      calories_kcal_100g: item.calories_kcal_100g,
      protein_g_100g: item.protein_g_100g,
      carbs_g_100g: item.carbs_g_100g,
      fat_g_100g: item.fat_g_100g,
    },
  };
}

export function savedMealItemFromDiaryEntry(entry: NutritionDiaryEntryResponse): SavedMealItemDraft {
  return {
    localId: entry.id,
    sourceType: entry.source_type,
    customFoodId: entry.custom_food_id,
    offCode: entry.off_code,
    foodName: entry.food_name,
    brand: entry.brand,
    barcode: entry.barcode,
    caloriesKcal100g: entry.calories_kcal_100g,
    proteinG100g: entry.protein_g_100g,
    carbsG100g: entry.carbs_g_100g,
    fatG100g: entry.fat_g_100g,
    quantityInput: String(entry.quantity_g),
    initialQuantityGrams: entry.quantity_g,
    preservedSnapshot: {
      food_name: entry.food_name,
      brand: entry.brand,
      barcode: entry.barcode,
      calories_kcal_100g: entry.calories_kcal_100g,
      protein_g_100g: entry.protein_g_100g,
      carbs_g_100g: entry.carbs_g_100g,
      fat_g_100g: entry.fat_g_100g,
    },
  };
}

function customFoodToCandidate(food: CustomFoodResponse): FoodCandidateResponse {
  return {
    source_type: 'custom',
    custom_food_id: food.id,
    off_code: null,
    food_name: food.name,
    brand: food.brand,
    barcode: food.barcode,
    calories_kcal_100g: food.calories_kcal_100g,
    protein_g_100g: food.protein_g_100g,
    carbs_g_100g: food.carbs_g_100g,
    fat_g_100g: food.fat_g_100g,
  };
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

function computeRollupTotals(items: readonly SavedMealItemDraft[]): NutritionTotalsResponse {
  let calories = 0;
  let protein = 0;
  let carbs = 0;
  let fat = 0;

  for (const item of items) {
    const qty = parseQuantityGrams(item.quantityInput);
    if (qty === null) {
      continue;
    }
    const scale = qty / 100;
    calories += Math.max(0, item.caloriesKcal100g) * scale;
    protein += Math.max(0, item.proteinG100g) * scale;
    carbs += Math.max(0, item.carbsG100g) * scale;
    fat += Math.max(0, item.fatG100g) * scale;
  }

  return {
    calories_kcal: roundNutritionValue(calories, 1),
    protein_g: roundNutritionValue(protein, 1),
    carbs_g: roundNutritionValue(carbs, 1),
    fat_g: roundNutritionValue(fat, 1),
  };
}

interface FoodPickerModalProps {
  visible: boolean;
  onClose: () => void;
  onSelectFood: (candidate: FoodCandidateResponse) => void;
}

function FoodPickerModal({ visible, onClose, onSelectFood }: FoodPickerModalProps) {
  const { colors } = useTheme();

  const [searchInput, setSearchInput] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');

  const [customItems, setCustomItems] = useState<CustomFoodResponse[]>([]);
  const [customLoading, setCustomLoading] = useState(false);
  const [customError, setCustomError] = useState<string | null>(null);

  const [offItems, setOffItems] = useState<FoodCandidateResponse[]>([]);
  const [offLoading, setOffLoading] = useState(false);
  const [offError, setOffError] = useState<string | null>(null);

  const customRequestRef = useRef(0);
  const offRequestRef = useRef(0);

  const loadCustomFoods = useCallback(async (query: string) => {
    const request = ++customRequestRef.current;
    setCustomLoading(true);
    try {
      const result = await listCustomFoods({
        client: apiClient,
        query: {
          search: query || undefined,
          limit: CUSTOM_PAGE_LIMIT,
          offset: 0,
        },
      });

      if (request !== customRequestRef.current || result.response?.status === 401) {
        return;
      }

      if (result.data) {
        setCustomItems(result.data.items);
        setCustomError(null);
      } else {
        setCustomError(parseApiError(result.error, CUSTOM_LOAD_ERROR).message);
      }
    } catch (err) {
      if (request === customRequestRef.current) {
        setCustomError(parseApiError(err, CUSTOM_LOAD_ERROR).message);
      }
    } finally {
      if (request === customRequestRef.current) {
        setCustomLoading(false);
      }
    }
  }, []);

  const loadOpenFoodFacts = useCallback(async (query: string) => {
    const request = ++offRequestRef.current;
    if (query.length < OFF_MIN_QUERY_LENGTH) {
      setOffItems([]);
      setOffError(null);
      setOffLoading(false);
      return;
    }

    setOffLoading(true);
    setOffError(null);

    try {
      const result = await searchOpenFoodFacts({
        client: apiClient,
        query: { q: query, limit: OFF_SEARCH_LIMIT },
      });

      if (request !== offRequestRef.current || result.response?.status === 401) {
        return;
      }

      if (result.data) {
        setOffItems(result.data.items);
        setOffError(null);
      } else {
        setOffItems([]);
        setOffError(parseApiError(result.error, OFF_SEARCH_ERROR).message);
      }
    } catch (err) {
      if (request === offRequestRef.current) {
        setOffItems([]);
        setOffError(parseApiError(err, OFF_SEARCH_ERROR).message);
      }
    } finally {
      if (request === offRequestRef.current) {
        setOffLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!visible) {
      return;
    }
    void Promise.resolve().then(() => loadCustomFoods(appliedQuery));
  }, [visible, appliedQuery, loadCustomFoods]);

  useEffect(() => {
    if (!visible) {
      return;
    }
    const trimmed = searchInput.trim();
    if (trimmed === appliedQuery) {
      return;
    }
    const timer = setTimeout(() => {
      setAppliedQuery(trimmed);
      void loadOpenFoodFacts(trimmed);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [visible, searchInput, appliedQuery, loadOpenFoodFacts]);

  const handleSubmitSearch = () => {
    const trimmed = searchInput.trim();
    if (trimmed !== appliedQuery) {
      setAppliedQuery(trimmed);
      void loadOpenFoodFacts(trimmed);
      return;
    }
    void loadCustomFoods(trimmed);
    if (trimmed.length >= OFF_MIN_QUERY_LENGTH) {
      void loadOpenFoodFacts(trimmed);
    }
  };

  const renderCandidate = (
    candidate: FoodCandidateResponse,
    index: number,
    testID: string,
    badgeTestID: string,
  ) => {
    const badge = candidate.source_type === 'custom' ? '[custom]' : '[off]';
    const per100g = formatMacroSummary({
      calories_kcal: candidate.calories_kcal_100g,
      protein_g: candidate.protein_g_100g,
      carbs_g: candidate.carbs_g_100g,
      fat_g: candidate.fat_g_100g,
    });

    return (
      <Pressable
        key={`${candidate.source_type}:${candidate.custom_food_id ?? candidate.off_code ?? index}`}
        accessibilityRole="button"
        accessibilityLabel={`Add ${candidate.food_name}`}
        testID={testID}
        onPress={() => {
          onSelectFood(candidate);
          onClose();
        }}
        style={({ pressed }) => [
          styles.pickerRow,
          index > 0 && { borderTopWidth: 1, borderTopColor: colors.hairline },
          { backgroundColor: pressed ? colors.elevated : colors.surface },
        ]}
      >
        <View style={styles.pickerRowHeader}>
          <View style={styles.pickerIdentity}>
            <Text style={[styles.pickerFoodName, { color: colors.inkPrimary }]} numberOfLines={1}>
              {candidate.food_name}
            </Text>
            {candidate.brand ? (
              <Text style={[styles.pickerBrand, { color: colors.inkSecondary }]} numberOfLines={1}>
                {candidate.brand}
              </Text>
            ) : null}
          </View>
          <Text testID={badgeTestID} style={[styles.sourceBadge, { color: colors.inkMuted }]}>
            {badge}
          </Text>
        </View>
        <Text style={[styles.pickerMacros, { color: colors.inkSecondary }]}>
          {`${per100g} / 100g`}
        </Text>
      </Pressable>
    );
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.modalBackdrop}
      >
        <View
          style={[StyleSheet.absoluteFill, { backgroundColor: colors.recessed, opacity: 0.88 }]}
        />
        <ScrollView
          contentContainerStyle={styles.modalScroll}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.modalCardWrapper}>
            <ObservatoryCard
              code="MLS // ADD FOOD"
              headerRight={
                <Button
                  label="Close"
                  variant="ghost"
                  size="sm"
                  testID="saved-meal-picker-close-button"
                  onPress={onClose}
                />
              }
              testID="saved-meal-food-picker-modal"
            >
              <FormField
                label="Search Foods"
                variant="terminal"
                placeholder="Search custom foods or Open Food Facts..."
                value={searchInput}
                onChangeText={setSearchInput}
                returnKeyType="search"
                onSubmitEditing={handleSubmitSearch}
                testID="saved-meal-picker-search-input"
              />

              <View style={styles.pickerSection}>
                <Text style={[styles.pickerSectionLabel, { color: colors.inkSecondary }]}>
                  MY CUSTOM FOODS
                </Text>
                <ErrorBanner
                  message={customError}
                  onRetry={() => void loadCustomFoods(appliedQuery)}
                  testID="saved-meal-picker-custom-error"
                />
                {customLoading && customItems.length === 0 ? (
                  <View style={styles.loadingRow} testID="saved-meal-picker-custom-loading">
                    <ActivityIndicator size="small" color={colors.brandAmber} />
                    <Text style={[styles.hintText, { color: colors.inkSecondary }]}>
                      LOADING CUSTOM FOODS...
                    </Text>
                  </View>
                ) : customItems.length === 0 ? (
                  <Text
                    testID="saved-meal-picker-custom-empty"
                    style={[styles.hintText, { color: colors.inkMuted }]}
                  >
                    {appliedQuery
                      ? 'No matching custom foods.'
                      : 'No custom foods saved yet.'}
                  </Text>
                ) : (
                  <View style={[styles.pickerList, { borderColor: colors.hairline }]}>
                    {customItems.map((food, index) =>
                      renderCandidate(
                        customFoodToCandidate(food),
                        index,
                        `saved-meal-picker-custom-item-${food.id}`,
                        `saved-meal-picker-custom-badge-${food.id}`,
                      ),
                    )}
                  </View>
                )}
              </View>

              <View style={styles.pickerSection}>
                <Text style={[styles.pickerSectionLabel, { color: colors.inkSecondary }]}>
                  OPEN FOOD FACTS
                </Text>
                <ErrorBanner
                  message={offError}
                  onRetry={() => void loadOpenFoodFacts(appliedQuery)}
                  testID="saved-meal-picker-off-error"
                />
                {appliedQuery.length < OFF_MIN_QUERY_LENGTH ? (
                  <Text style={[styles.hintText, { color: colors.inkMuted }]}>
                    Enter at least 2 characters to search Open Food Facts.
                  </Text>
                ) : offLoading ? (
                  <View style={styles.loadingRow} testID="saved-meal-picker-off-loading">
                    <ActivityIndicator size="small" color={colors.brandAmber} />
                    <Text style={[styles.hintText, { color: colors.inkSecondary }]}>
                      SEARCHING OPEN FOOD FACTS...
                    </Text>
                  </View>
                ) : offItems.length === 0 && !offError ? (
                  <Text
                    testID="saved-meal-picker-off-empty"
                    style={[styles.hintText, { color: colors.inkMuted }]}
                  >
                    No Open Food Facts matches found.
                  </Text>
                ) : (
                  <View style={[styles.pickerList, { borderColor: colors.hairline }]}>
                    {offItems.map((item, index) =>
                      renderCandidate(
                        item,
                        index,
                        `saved-meal-picker-off-item-${item.off_code ?? index}`,
                        `saved-meal-picker-off-badge-${item.off_code ?? index}`,
                      ),
                    )}
                  </View>
                )}
              </View>
            </ObservatoryCard>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export interface UseSavedMealDiscardGuardOptions {
  dirty: boolean;
  busy: boolean;
  onDiscard: () => void;
}

/** Coordinates hardware back button, gesture lock, and discard confirmation modal. */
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
      <ConfirmModal
        visible={discardVisible}
        code="GUARD // UNSAVED INPUT"
        title="Discard unsaved changes?"
        body="Your edits to this saved meal have not been saved."
        cancelLabel="Keep editing"
        confirmLabel="Discard"
        testIDPrefix="saved-meal-discard"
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

/** Shared Saved Meal create/edit form supporting Food Picker, live rollup, and <= 30 item cap. */
export function SavedMealEditor({
  mode,
  initialName = '',
  initialItems = [],
  submitLabel,
  saveErrorFallback,
  submitting: externalSubmitting = false,
  onSubmit,
  onCancel,
  onSuccess,
  onDirtyChange,
}: SavedMealEditorProps) {
  const { colors } = useTheme();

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

  const rollupTotals = useMemo(() => computeRollupTotals(items), [items]);
  const overItemLimit = items.length > MAX_SAVED_MEAL_ITEMS;
  const excessCount = Math.max(0, items.length - MAX_SAVED_MEAL_ITEMS);

  const handleSelectFood = (candidate: FoodCandidateResponse) => {
    if (items.length >= MAX_SAVED_MEAL_ITEMS) {
      return;
    }
    const localId = `added-${nextIdRef.current++}`;
    setItems((prev) => [...prev, savedMealItemFromCandidate(candidate, localId)]);
    if (itemsError) {
      setItemsError(null);
    }
    if (saveError) {
      setSaveError(null);
    }
  };

  const handleQuantityChange = (localId: string, text: string) => {
    setItems((prev) =>
      prev.map((item) => (item.localId === localId ? { ...item, quantityInput: text } : item)),
    );
    setQuantityErrors((prev) => {
      if (!prev[localId]) {
        return prev;
      }
      const next = { ...prev };
      delete next[localId];
      return next;
    });
    if (saveError) {
      setSaveError(null);
    }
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
    if (saveError) {
      setSaveError(null);
    }
  };

  const handleRemoveItem = (localId: string) => {
    setItems((prev) => prev.filter((item) => item.localId !== localId));
    setQuantityErrors((prev) => {
      if (!prev[localId]) {
        return prev;
      }
      const next = { ...prev };
      delete next[localId];
      return next;
    });
    if (itemsError) {
      setItemsError(null);
    }
    if (saveError) {
      setSaveError(null);
    }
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
      <ObservatoryCard
        code={mode === 'create' ? 'MLS.01 // NEW SAVED MEAL' : 'MLS.02 // EDIT SAVED MEAL'}
        telemetry={`${items.length}/${MAX_SAVED_MEAL_ITEMS} ITEMS`}
        testID="saved-meal-identity-card"
      >
        <FormField
          label="Meal Name"
          variant="boxed"
          autoCapitalize="sentences"
          placeholder="Morning Oats Bowl"
          helperText="Required · 1–80 characters"
          value={name}
          onChangeText={(text) => {
            setName(text);
            if (nameError) {
              setNameError(null);
            }
            if (saveError) {
              setSaveError(null);
            }
          }}
          error={nameError}
          editable={!busy}
          maxLength={MAX_MEAL_NAME_LENGTH}
          testID="saved-meal-name-input"
        />
      </ObservatoryCard>

      <ObservatoryCard
        code="MLS // LIVE MACRO ROLLUP"
        telemetry={`${items.length} ${items.length === 1 ? 'ITEM' : 'ITEMS'}`}
        testID="saved-meal-rollup-card"
      >
        <View
          style={[
            styles.rollupGrid,
            { borderColor: colors.hairline, backgroundColor: colors.surface },
          ]}
        >
          {[
            { key: 'kcal', label: 'KCAL', value: formatKcalValue(rollupTotals.calories_kcal) },
            {
              key: 'protein',
              label: 'PROTEIN',
              value: `${formatMacroValue(rollupTotals.protein_g)}g`,
            },
            {
              key: 'carbs',
              label: 'CARBS',
              value: `${formatMacroValue(rollupTotals.carbs_g)}g`,
            },
            { key: 'fat', label: 'FAT', value: `${formatMacroValue(rollupTotals.fat_g)}g` },
          ].map((cell, index) => (
            <View
              key={cell.key}
              style={[
                styles.rollupCell,
                index > 0 && { borderLeftWidth: 1, borderLeftColor: colors.hairline },
              ]}
            >
              <Text style={[styles.rollupLabel, { color: colors.inkMuted }]}>{cell.label}</Text>
              <Text
                testID={`saved-meal-rollup-${cell.key}`}
                style={[styles.rollupValue, { color: colors.inkPrimary }]}
                numberOfLines={1}
              >
                {cell.value}
              </Text>
            </View>
          ))}
        </View>
      </ObservatoryCard>

      {overItemLimit ? (
        <View
          accessibilityRole="alert"
          testID="saved-meal-item-cap-notice"
          style={[
            styles.capNotice,
            {
              backgroundColor: colors.warnTint,
              borderColor: colors.warn,
              borderLeftColor: colors.warn,
            },
          ]}
        >
          <Text style={[styles.capNoticeCode, { color: colors.warn }]}>[CAP // MAX 30 ITEMS]</Text>
          <Text
            testID="saved-meal-item-cap-notice-text"
            style={[styles.capNoticeText, { color: colors.inkPrimary }]}
          >
            {`Saved meals support up to ${MAX_SAVED_MEAL_ITEMS} items (currently ${items.length}). Remove ${excessCount} ${
              excessCount === 1 ? 'item' : 'items'
            } before saving.`}
          </Text>
        </View>
      ) : null}

      <ObservatoryCard
        code="MLS // ITEMS"
        telemetry={`${items.length}/${MAX_SAVED_MEAL_ITEMS}`}
        headerRight={
          <Button
            label="+ Add Food"
            variant="secondary"
            size="sm"
            disabled={busy || items.length >= MAX_SAVED_MEAL_ITEMS}
            testID="saved-meal-add-food-button"
            onPress={() => setPickerVisible(true)}
          />
        }
        testID="saved-meal-items-card"
      >
        {itemsError ? (
          <Text
            accessibilityRole="alert"
            testID="saved-meal-items-error"
            style={[styles.itemsErrorText, { color: colors.dangerText }]}
          >
            {itemsError}
          </Text>
        ) : null}

        {items.length === 0 ? (
          <View style={styles.emptyItems} testID="saved-meal-items-empty">
            <Text style={[styles.emptyItemsTitle, { color: colors.inkPrimary }]}>
              No food items yet
            </Text>
            <Text style={[styles.hintText, { color: colors.inkSecondary }]}>
              Add foods from your Custom Foods or Open Food Facts (1–30 items).
            </Text>
          </View>
        ) : (
          <View style={styles.itemsList}>
            {items.map((item, index) => {
              const parsedQty = parseQuantityGrams(item.quantityInput);
              const itemTotals =
                parsedQty === null
                  ? null
                  : computeScaledTotals(
                      {
                        calories_kcal_100g: item.caloriesKcal100g,
                        protein_g_100g: item.proteinG100g,
                        carbs_g_100g: item.carbsG100g,
                        fat_g_100g: item.fatG100g,
                      },
                      parsedQty,
                    );
              const badge = item.sourceType === 'custom' ? '[custom]' : '[off]';

              return (
                <View
                  key={item.localId}
                  testID={`saved-meal-item-${index}`}
                  style={[
                    styles.itemRow,
                    {
                      borderColor: colors.hairline,
                      backgroundColor: colors.surface,
                    },
                  ]}
                >
                  <View style={styles.itemHeader}>
                    <View style={styles.itemIdentity}>
                      <Text
                        testID={`saved-meal-item-${index}-name`}
                        style={[styles.itemName, { color: colors.inkPrimary }]}
                        numberOfLines={1}
                      >
                        {item.foodName}
                      </Text>
                      {item.brand ? (
                        <Text
                          style={[styles.itemBrand, { color: colors.inkSecondary }]}
                          numberOfLines={1}
                        >
                          {item.brand}
                        </Text>
                      ) : null}
                    </View>
                    <Text
                      testID={`saved-meal-item-${index}-badge`}
                      style={[styles.sourceBadge, { color: colors.inkMuted }]}
                    >
                      {badge}
                    </Text>
                  </View>

                  <Text
                    testID={`saved-meal-item-${index}-macros`}
                    style={[styles.itemMacros, { color: colors.inkSecondary }]}
                  >
                    {itemTotals
                      ? formatMacroSummary(itemTotals)
                      : 'Enter valid grams (0.1–5,000 g)'}
                  </Text>

                  <FormField
                    label="Quantity"
                    variant="boxed"
                    unit="g"
                    monospace
                    keyboardType="decimal-pad"
                    placeholder="100"
                    helperText="0.1–5,000 g (dot or comma)"
                    value={item.quantityInput}
                    onChangeText={(text) => handleQuantityChange(item.localId, text)}
                    error={quantityErrors[item.localId]}
                    editable={!busy}
                    testID={`saved-meal-item-${index}-quantity`}
                  />

                  <View style={styles.itemActions}>
                    <Button
                      label="↑ Up"
                      variant="ghost"
                      size="sm"
                      disabled={busy || index === 0}
                      testID={`saved-meal-item-${index}-move-up`}
                      onPress={() => handleMoveItem(index, -1)}
                    />
                    <Button
                      label="↓ Down"
                      variant="ghost"
                      size="sm"
                      disabled={busy || index === items.length - 1}
                      testID={`saved-meal-item-${index}-move-down`}
                      onPress={() => handleMoveItem(index, 1)}
                    />
                    <Button
                      label="Remove"
                      variant="danger"
                      size="sm"
                      disabled={busy}
                      testID={`saved-meal-item-${index}-remove`}
                      onPress={() => handleRemoveItem(item.localId)}
                    />
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </ObservatoryCard>

      <ErrorBanner
        message={saveError}
        onDismiss={() => setSaveError(null)}
        testID="saved-meal-save-error"
      />

      <View style={styles.footerActions}>
        <Button
          label="Cancel"
          variant="ghost"
          disabled={busy}
          testID="saved-meal-cancel-button"
          onPress={onCancel}
        />
        <Button
          label={submitLabel}
          variant="primary"
          loading={saving}
          disabled={busy || overItemLimit}
          testID="saved-meal-save-button"
          onPress={() => void handleSave()}
          style={styles.saveButton}
        />
      </View>

      <FoodPickerModal
        visible={pickerVisible}
        onClose={() => setPickerVisible(false)}
        onSelectFood={handleSelectFood}
      />
    </View>
  );
}

export const savedMealScreenHeaderStyles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  titleBlock: {
    flex: 1,
    gap: 2,
  },
  kicker: {
    fontFamily: FONT_FAMILIES.monoMedium,
    fontSize: 10,
    lineHeight: 14,
    letterSpacing: 0.7,
    ...TABULAR_NUMS,
  },
  title: {
    fontFamily: FONT_FAMILIES.sansSemiBold,
    fontSize: 22,
    lineHeight: 28,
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
});

const styles = StyleSheet.create({
  container: {
    gap: 14,
  },
  rollupGrid: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: 2,
  },
  rollupCell: {
    flex: 1,
    paddingHorizontal: 8,
    paddingVertical: 10,
    gap: 4,
  },
  rollupLabel: {
    fontFamily: FONT_FAMILIES.monoMedium,
    fontSize: 10,
    lineHeight: 13,
    letterSpacing: 0.6,
    ...TABULAR_NUMS,
  },
  rollupValue: {
    fontFamily: FONT_FAMILIES.monoSemiBold,
    fontSize: 14,
    lineHeight: 18,
    ...TABULAR_NUMS,
  },
  capNotice: {
    borderWidth: 1,
    borderLeftWidth: 3,
    borderRadius: 2,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 4,
  },
  capNoticeCode: {
    fontFamily: FONT_FAMILIES.monoSemiBold,
    fontSize: 11,
    lineHeight: 15,
    ...TABULAR_NUMS,
  },
  capNoticeText: {
    fontFamily: FONT_FAMILIES.sansRegular,
    fontSize: 13,
    lineHeight: 18,
  },
  itemsErrorText: {
    fontFamily: FONT_FAMILIES.sansRegular,
    fontSize: 13,
    lineHeight: 18,
  },
  emptyItems: {
    gap: 4,
    paddingVertical: 4,
  },
  emptyItemsTitle: {
    fontFamily: FONT_FAMILIES.sansSemiBold,
    fontSize: 15,
    lineHeight: 20,
  },
  hintText: {
    fontFamily: FONT_FAMILIES.sansRegular,
    fontSize: 13,
    lineHeight: 18,
  },
  itemsList: {
    gap: 10,
  },
  itemRow: {
    borderWidth: 1,
    borderRadius: 2,
    padding: 12,
    gap: 8,
  },
  itemHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  itemIdentity: {
    flex: 1,
    gap: 2,
  },
  itemName: {
    fontFamily: FONT_FAMILIES.sansSemiBold,
    fontSize: 15,
    lineHeight: 20,
  },
  itemBrand: {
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
  itemMacros: {
    fontFamily: FONT_FAMILIES.monoRegular,
    fontSize: 12,
    lineHeight: 17,
    ...TABULAR_NUMS,
  },
  itemActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingTop: 2,
  },
  footerActions: {
    flexDirection: 'row',
    gap: 10,
    paddingTop: 4,
  },
  saveButton: {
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
    maxWidth: 480,
    alignSelf: 'center',
  },
  pickerSection: {
    gap: 8,
    paddingTop: 4,
  },
  pickerSectionLabel: {
    fontFamily: FONT_FAMILIES.monoMedium,
    fontSize: 11,
    lineHeight: 15,
    letterSpacing: 0.6,
    ...TABULAR_NUMS,
  },
  pickerList: {
    borderWidth: 1,
    borderRadius: 2,
  },
  pickerRow: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 4,
  },
  pickerRowHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  pickerIdentity: {
    flex: 1,
    gap: 2,
  },
  pickerFoodName: {
    fontFamily: FONT_FAMILIES.sansSemiBold,
    fontSize: 14,
    lineHeight: 19,
  },
  pickerBrand: {
    fontFamily: FONT_FAMILIES.sansRegular,
    fontSize: 12,
    lineHeight: 16,
  },
  pickerMacros: {
    fontFamily: FONT_FAMILIES.monoRegular,
    fontSize: 11,
    lineHeight: 16,
    ...TABULAR_NUMS,
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
});

export type { SavedMealWriteRequest };
