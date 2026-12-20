import type {
  BarcodeLookupResponse,
  CreateNutritionDiaryEntryRequest,
  CustomFoodResponse,
  FoodCandidateResponse,
} from '@elumia/api-client';
import {
  createNutritionDiaryEntry,
  listCustomFoods,
  lookupFoodByBarcode,
  searchOpenFoodFacts,
} from '@elumia/api-client';
import { type Href, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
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
import { TelemetryTag } from '@/components/TelemetryTag';
import { firstRouteParam } from '@/features/nutrition/CustomFoodForm';
import {
  computeScaledTotals,
  formatKcalValue,
  formatMacroSummary,
  formatMacroValue,
  getLocalIsoDate,
  isMealSlot,
  isValidIsoDate,
  MEAL_SLOT_LABELS,
  MEAL_SLOTS,
  type MealSlot,
  parseQuantityGrams,
} from '@/features/nutrition/formatting';
import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES, TABULAR_NUMS } from '@/features/theme/tokens';
import { apiClient } from '@/lib/api';

const CUSTOM_PAGE_LIMIT = 100;
const OFF_SEARCH_LIMIT = 20;
const OFF_MIN_QUERY_LENGTH = 2;
const SEARCH_DEBOUNCE_MS = 350;
const BARCODE_RE = /^(?:\d{8}|\d{12}|\d{13}|\d{14})$/;

const CUSTOM_LOAD_ERROR = 'Unable to load custom foods. Check your connection and try again.';
const OFF_SEARCH_ERROR =
  'Open Food Facts is temporarily unavailable. Your Custom Foods remain available above.';
const BARCODE_LOOKUP_ERROR = 'Unable to look up barcode. Check your connection and try again.';
const LOG_FOOD_ERROR = 'Unable to log food entry. Check your connection and try again.';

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

function buildNewCustomFoodHref({
  barcode,
  name,
  brand,
  returnTo,
}: {
  barcode?: string;
  name?: string | null;
  brand?: string | null;
  returnTo: string;
}): Href {
  const query = new URLSearchParams();
  if (barcode?.trim()) {
    query.set('barcode', barcode.trim());
  }
  if (name?.trim()) {
    query.set('name', name.trim());
  }
  if (brand?.trim()) {
    query.set('brand', brand.trim());
  }
  query.set('return_to', returnTo);
  return `/(app)/nutrition/custom-foods/new?${query.toString()}` as Href;
}

function buildDiaryEntryBody(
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

interface LogFoodSheetProps {
  food: FoodCandidateResponse;
  entryDate: string;
  initialSlot: MealSlot;
  onClose: () => void;
  onLogged: () => void;
}

function LogFoodSheet({ food, entryDate, initialSlot, onClose, onLogged }: LogFoodSheetProps) {
  const { colors, resolvedScheme } = useTheme();
  const isDark = resolvedScheme === 'dark';

  const [quantityInput, setQuantityInput] = useState('100');
  const [mealSlot, setMealSlot] = useState<MealSlot>(initialSlot);
  const [quantityError, setQuantityError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submitLockRef = useRef(false);

  const parsedQuantity = useMemo(() => parseQuantityGrams(quantityInput), [quantityInput]);
  const previewTotals = useMemo(
    () => (parsedQuantity === null ? null : computeScaledTotals(food, parsedQuantity)),
    [food, parsedQuantity],
  );
  const sourceBadge = food.source_type === 'custom' ? '[custom]' : '[off]';

  const handleSubmit = async () => {
    if (submitLockRef.current) {
      return;
    }

    const parsed = parseQuantityGrams(quantityInput);
    if (parsed === null) {
      setQuantityError('Enter a quantity between 0.1 and 5,000 g.');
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
      const result = await createNutritionDiaryEntry({ client: apiClient, body });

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
            code="LOG.01 // LOG FOOD"
            telemetry={`${sourceBadge} · ${entryDate}`}
            testID="log-food-modal"
          >
            <View style={styles.foodIdentity}>
              <Text testID="log-food-name" style={[styles.modalFoodName, { color: colors.inkPrimary }]}>
                {food.food_name}
              </Text>
              {food.brand ? (
                <Text style={[styles.modalFoodBrand, { color: colors.inkSecondary }]}>
                  {food.brand}
                </Text>
              ) : null}
            </View>

            <View
              testID="log-food-preview"
              style={[
                styles.previewGrid,
                { borderColor: colors.hairline, backgroundColor: colors.surface },
              ]}
            >
              {[
                {
                  key: 'kcal',
                  label: 'KCAL',
                  value: previewTotals ? formatKcalValue(previewTotals.calories_kcal) : '—',
                },
                {
                  key: 'protein',
                  label: 'PROTEIN',
                  value: previewTotals ? `${formatMacroValue(previewTotals.protein_g)}g` : '—',
                },
                {
                  key: 'carbs',
                  label: 'CARBS',
                  value: previewTotals ? `${formatMacroValue(previewTotals.carbs_g)}g` : '—',
                },
                {
                  key: 'fat',
                  label: 'FAT',
                  value: previewTotals ? `${formatMacroValue(previewTotals.fat_g)}g` : '—',
                },
              ].map((cell, index) => (
                <View
                  key={cell.key}
                  style={[
                    styles.previewCell,
                    index > 0 && { borderLeftWidth: 1, borderLeftColor: colors.hairline },
                  ]}
                >
                  <Text style={[styles.previewLabel, { color: colors.inkMuted }]}>{cell.label}</Text>
                  <Text
                    testID={`log-food-preview-${cell.key}`}
                    style={[styles.previewValue, { color: colors.inkPrimary }]}
                    numberOfLines={1}
                  >
                    {cell.value}
                  </Text>
                </View>
              ))}
            </View>

            <FormField
              label="Quantity"
              variant="boxed"
              unit="g"
              monospace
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
              testID="log-food-quantity-input"
            />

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
                      testID={`log-food-slot-${slotMeta.id}`}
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

            <ErrorBanner message={submitError} testID="log-food-error" />

            <View style={styles.modalActions}>
              <Button
                label="Cancel"
                variant="ghost"
                disabled={submitting}
                testID="log-food-cancel-button"
                onPress={onClose}
              />
              <Button
                label="Log Food"
                loading={submitting}
                testID="log-food-submit-button"
                onPress={() => void handleSubmit()}
                style={styles.logButton}
              />
            </View>
          </ObservatoryCard>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export default function FoodLookupScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const params = useLocalSearchParams<{ date?: string | string[]; slot?: string | string[] }>();

  const rawDate = firstRouteParam(params.date).trim();
  const rawSlot = firstRouteParam(params.slot).trim();
  const targetDate = isValidIsoDate(rawDate) ? rawDate : getLocalIsoDate();
  const targetSlot: MealSlot = isMealSlot(rawSlot) ? rawSlot : 'breakfast';
  const lookupReturnUrl = `/(app)/nutrition/lookup?date=${targetDate}&slot=${targetSlot}`;

  const [searchInput, setSearchInput] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');

  const [customItems, setCustomItems] = useState<CustomFoodResponse[]>([]);
  const [customTotal, setCustomTotal] = useState<number | null>(null);
  const [customHasMore, setCustomHasMore] = useState(false);
  const [customLoading, setCustomLoading] = useState(true);
  const [customLoadingMore, setCustomLoadingMore] = useState(false);
  const [customError, setCustomError] = useState<string | null>(null);

  const [offItems, setOffItems] = useState<FoodCandidateResponse[]>([]);
  const [offLoading, setOffLoading] = useState(false);
  const [offError, setOffError] = useState<string | null>(null);

  const [barcodeOpen, setBarcodeOpen] = useState(false);
  const [barcodeInput, setBarcodeInput] = useState('');
  const [barcodeInputError, setBarcodeInputError] = useState<string | null>(null);
  const [barcodeLoading, setBarcodeLoading] = useState(false);
  const [barcodeLookupError, setBarcodeLookupError] = useState<string | null>(null);
  const [barcodeNotFound, setBarcodeNotFound] = useState<BarcodeLookupResponse | null>(null);

  const [selectedFood, setSelectedFood] = useState<FoodCandidateResponse | null>(null);

  const customRequestRef = useRef(0);
  const offRequestRef = useRef(0);
  const barcodeRequestRef = useRef(0);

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
    const trimmed = searchInput.trim();
    if (trimmed === appliedQuery) {
      return;
    }
    const timer = setTimeout(() => {
      setAppliedQuery(trimmed);
      void loadOpenFoodFacts(trimmed);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchInput, appliedQuery, loadOpenFoodFacts]);

  const loadCustomFoods = useCallback(
    async (query: string, offset = 0, append = false) => {
      const request = ++customRequestRef.current;
      if (append) {
        setCustomLoadingMore(true);
      } else {
        setCustomLoading(true);
      }

      try {
        const result = await listCustomFoods({
          client: apiClient,
          query: {
            search: query || undefined,
            limit: CUSTOM_PAGE_LIMIT,
            offset,
          },
        });

        if (request !== customRequestRef.current || result.response?.status === 401) {
          return;
        }

        if (result.data) {
          const page = result.data;
          setCustomItems((prev) => (append ? [...prev, ...page.items] : page.items));
          setCustomTotal(page.total);
          setCustomHasMore(page.has_more);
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
          setCustomLoadingMore(false);
        }
      }
    },
    [],
  );

  useFocusEffect(
    useCallback(() => {
      void Promise.resolve().then(() => loadCustomFoods(appliedQuery, 0, false));
    }, [appliedQuery, loadCustomFoods]),
  );

  const handleSearchSubmit = () => {
    const trimmed = searchInput.trim();
    if (trimmed !== appliedQuery) {
      setAppliedQuery(trimmed);
      void loadOpenFoodFacts(trimmed);
      return;
    }
    void loadCustomFoods(trimmed, 0, false);
    if (trimmed.length >= OFF_MIN_QUERY_LENGTH) {
      void loadOpenFoodFacts(trimmed);
    }
  };

  const handleBarcodeLookup = async () => {
    const trimmed = barcodeInput.trim();
    if (!BARCODE_RE.test(trimmed)) {
      setBarcodeInputError('Enter an 8, 12, 13, or 14-digit EAN/UPC barcode.');
      setBarcodeLookupError(null);
      setBarcodeNotFound(null);
      return;
    }

    const request = ++barcodeRequestRef.current;
    setBarcodeInputError(null);
    setBarcodeLookupError(null);
    setBarcodeNotFound(null);
    setBarcodeLoading(true);

    try {
      const result = await lookupFoodByBarcode({
        client: apiClient,
        path: { barcode: trimmed },
      });

      if (request !== barcodeRequestRef.current || result.response?.status === 401) {
        return;
      }

      if (result.data) {
        if (result.data.found && result.data.food) {
          setSelectedFood(result.data.food);
        } else {
          setBarcodeNotFound(result.data);
        }
      } else {
        setBarcodeLookupError(parseApiError(result.error, BARCODE_LOOKUP_ERROR).message);
      }
    } catch (err) {
      if (request === barcodeRequestRef.current) {
        setBarcodeLookupError(parseApiError(err, BARCODE_LOOKUP_ERROR).message);
      }
    } finally {
      if (request === barcodeRequestRef.current) {
        setBarcodeLoading(false);
      }
    }
  };

  const goBack = () => {
    if (typeof router.canGoBack === 'function' ? router.canGoBack() : false) {
      router.back();
    } else {
      router.replace(`/(app)/nutrition?view=diary&date=${targetDate}` as Href);
    }
  };

  const renderCandidateRow = (
    candidate: FoodCandidateResponse,
    index: number,
    testID: string,
    badgeTestID: string,
  ) => {
    const badge = candidate.source_type === 'custom' ? '[custom]' : '[off]';
    const per100gSummary = formatMacroSummary({
      calories_kcal: candidate.calories_kcal_100g,
      protein_g: candidate.protein_g_100g,
      carbs_g: candidate.carbs_g_100g,
      fat_g: candidate.fat_g_100g,
    });

    return (
      <Pressable
        key={`${candidate.source_type}:${candidate.custom_food_id ?? candidate.off_code ?? index}`}
        accessibilityRole="button"
        accessibilityLabel={`Log ${candidate.food_name}`}
        testID={testID}
        onPress={() => setSelectedFood(candidate)}
        style={({ pressed }) => [
          styles.resultRow,
          index > 0 && { borderTopWidth: 1, borderTopColor: colors.hairline },
          { backgroundColor: pressed ? colors.elevated : colors.surface },
        ]}
      >
        <View style={styles.resultTitleRow}>
          <View style={styles.resultIdentity}>
            <Text style={[styles.resultName, { color: colors.inkPrimary }]} numberOfLines={1}>
              {candidate.food_name}
            </Text>
            {candidate.brand ? (
              <Text style={[styles.resultBrand, { color: colors.inkSecondary }]} numberOfLines={1}>
                {candidate.brand}
              </Text>
            ) : null}
          </View>
          <Text testID={badgeTestID} style={[styles.sourceBadge, { color: colors.inkMuted }]}>
            {badge}
          </Text>
        </View>
        <Text style={[styles.resultMacros, { color: colors.inkSecondary }]}>
          {`${per100gSummary} / 100g`}
        </Text>
      </Pressable>
    );
  };

  const offTelemetry =
    appliedQuery.length >= OFF_MIN_QUERY_LENGTH
      ? offError
        ? 'UNAVAILABLE'
        : `${offItems.length} FOUND`
      : 'MIN 2 CHARS';

  return (
    <ScreenContainer centered={false} testID="nutrition-lookup-screen">
      <View style={styles.header}>
        <Button
          label="← Back"
          variant="ghost"
          size="sm"
          testID="lookup-back-button"
          onPress={goBack}
        />
        <View style={styles.titleBlock}>
          <Text style={[styles.kicker, { color: colors.inkMuted }]}>NUTRITION // FOOD LOOKUP</Text>
          <Text accessibilityRole="header" style={[styles.title, { color: colors.inkPrimary }]}>
            Add Food
          </Text>
        </View>
        <TelemetryTag
          label={MEAL_SLOT_LABELS[targetSlot].toUpperCase()}
          value={targetDate}
          tone="amber"
          testID="lookup-target-tag"
        />
      </View>

      <ObservatoryCard code="LKP.01 // SEARCH & SCAN" testID="lookup-controls-card">
        <FormField
          label="Search Foods"
          variant="terminal"
          placeholder="Search foods (2+ chars for Open Food Facts)..."
          value={searchInput}
          onChangeText={setSearchInput}
          returnKeyType="search"
          onSubmitEditing={handleSearchSubmit}
          testID="lookup-search-input"
        />

        <View style={styles.actionBar}>
          {Platform.OS !== 'web' ? (
            <Button
              label="Scan Barcode"
              variant="secondary"
              size="sm"
              testID="lookup-scan-barcode-button"
              onPress={() =>
                router.push(
                  `/(app)/nutrition/scanner?date=${targetDate}&slot=${targetSlot}` as Href,
                )
              }
            />
          ) : null}

          <Button
            label={barcodeOpen ? 'Hide EAN/UPC' : 'Enter EAN/UPC'}
            variant="secondary"
            size="sm"
            testID="lookup-barcode-toggle-button"
            onPress={() => setBarcodeOpen((prev) => !prev)}
          />

          <Button
            label="+ Custom Food"
            variant="ghost"
            size="sm"
            testID="lookup-new-custom-food-button"
            onPress={() =>
              router.push(buildNewCustomFoodHref({ returnTo: lookupReturnUrl }))
            }
          />
        </View>

        {barcodeOpen ? (
          <View
            testID="lookup-barcode-panel"
            style={[styles.barcodePanel, { borderTopColor: colors.hairline }]}
          >
            <FormField
              label="Barcode (EAN / UPC)"
              variant="boxed"
              monospace
              keyboardType="number-pad"
              placeholder="e.g. 4006381333931"
              helperText="8, 12, 13, or 14 digits"
              value={barcodeInput}
              onChangeText={(text) => {
                setBarcodeInput(text);
                if (barcodeInputError) {
                  setBarcodeInputError(null);
                }
              }}
              error={barcodeInputError}
              returnKeyType="search"
              onSubmitEditing={() => void handleBarcodeLookup()}
              editable={!barcodeLoading}
              testID="lookup-barcode-input"
            />

            <Button
              label="Lookup Barcode"
              size="sm"
              loading={barcodeLoading}
              testID="lookup-barcode-submit-button"
              onPress={() => void handleBarcodeLookup()}
            />

            <ErrorBanner
              message={barcodeLookupError}
              onRetry={() => void handleBarcodeLookup()}
              testID="lookup-barcode-error"
            />

            {barcodeNotFound ? (
              <View
                testID="lookup-barcode-not-found"
                style={[
                  styles.notFoundBox,
                  {
                    borderColor: colors.hairline,
                    borderLeftColor: colors.brandAmber,
                    backgroundColor: colors.surface,
                  },
                ]}
              >
                <Text
                  testID="lookup-barcode-not-found-text"
                  style={[styles.notFoundTitle, { color: colors.inkPrimary }]}
                >
                  {`Barcode ${barcodeNotFound.barcode} not found`}
                </Text>
                {barcodeNotFound.prefill_name || barcodeNotFound.prefill_brand ? (
                  <Text
                    testID="lookup-barcode-prefill-hint"
                    style={[styles.notFoundHint, { color: colors.inkSecondary }]}
                  >
                    {[barcodeNotFound.prefill_name, barcodeNotFound.prefill_brand]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                ) : null}
                <Button
                  label="Create Custom Food"
                  variant="primary"
                  size="sm"
                  testID="lookup-barcode-create-custom-button"
                  onPress={() =>
                    router.push(
                      buildNewCustomFoodHref({
                        barcode: barcodeNotFound.barcode,
                        name: barcodeNotFound.prefill_name,
                        brand: barcodeNotFound.prefill_brand,
                        returnTo: lookupReturnUrl,
                      }),
                    )
                  }
                />
              </View>
            ) : null}
          </View>
        ) : null}
      </ObservatoryCard>

      <ObservatoryCard
        code="LKP.02 // MY CUSTOM FOODS"
        telemetry={customTotal !== null ? `${customTotal} FOODS` : undefined}
        testID="lookup-custom-foods-card"
      >
        <ErrorBanner
          message={customError}
          onRetry={() => void loadCustomFoods(appliedQuery, 0, false)}
          testID="lookup-custom-error"
        />

        {customLoading && customItems.length === 0 ? (
          <View style={styles.loadingRow} testID="lookup-custom-loading">
            <ActivityIndicator size="small" color={colors.brandAmber} />
            <Text style={[styles.hintText, { color: colors.inkSecondary }]}>
              SYNCING CUSTOM FOODS...
            </Text>
          </View>
        ) : !customError && customItems.length === 0 ? (
          <Text testID="lookup-custom-empty" style={[styles.hintText, { color: colors.inkMuted }]}>
            {appliedQuery
              ? `No custom foods matching "${appliedQuery}".`
              : 'No custom foods saved yet.'}
          </Text>
        ) : customItems.length > 0 ? (
          <View style={[styles.resultsList, { borderColor: colors.hairline }]}>
            {customItems.map((food, index) =>
              renderCandidateRow(
                customFoodToCandidate(food),
                index,
                `lookup-custom-item-${food.id}`,
                `lookup-custom-item-${food.id}-badge`,
              ),
            )}
          </View>
        ) : null}

        {customHasMore ? (
          <Button
            label="Load More Custom Foods"
            variant="ghost"
            size="sm"
            loading={customLoadingMore}
            testID="lookup-custom-load-more"
            onPress={() => void loadCustomFoods(appliedQuery, customItems.length, true)}
          />
        ) : null}
      </ObservatoryCard>

      <ObservatoryCard
        code="LKP.03 // OPEN FOOD FACTS"
        telemetry={offTelemetry}
        testID="lookup-off-card"
      >
        {appliedQuery.length < OFF_MIN_QUERY_LENGTH ? (
          <Text testID="lookup-off-hint" style={[styles.hintText, { color: colors.inkMuted }]}>
            Enter at least 2 characters to search Open Food Facts.
          </Text>
        ) : (
          <>
            {offLoading ? (
              <View style={styles.loadingRow} testID="lookup-off-loading">
                <ActivityIndicator size="small" color={colors.brandAmber} />
                <Text style={[styles.hintText, { color: colors.inkSecondary }]}>
                  SEARCHING OPEN FOOD FACTS...
                </Text>
              </View>
            ) : null}

            <ErrorBanner
              message={offError}
              onRetry={() => void loadOpenFoodFacts(appliedQuery)}
              testID="lookup-off-error"
            />

            {!offLoading && !offError && offItems.length === 0 ? (
              <Text testID="lookup-off-empty" style={[styles.hintText, { color: colors.inkMuted }]}>
                {`No Open Food Facts matches for "${appliedQuery}".`}
              </Text>
            ) : null}

            {!offError && offItems.length > 0 ? (
              <View style={[styles.resultsList, { borderColor: colors.hairline }]}>
                {offItems.map((item, index) =>
                  renderCandidateRow(
                    item,
                    index,
                    `lookup-off-item-${item.off_code ?? index}`,
                    `lookup-off-item-${item.off_code ?? index}-badge`,
                  ),
                )}
              </View>
            ) : null}
          </>
        )}
      </ObservatoryCard>

      <Modal
        visible={Boolean(selectedFood)}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedFood(null)}
      >
        {selectedFood ? (
          <LogFoodSheet
            key={`${selectedFood.source_type}:${selectedFood.custom_food_id ?? selectedFood.off_code ?? selectedFood.food_name}`}
            food={selectedFood}
            entryDate={targetDate}
            initialSlot={targetSlot}
            onClose={() => setSelectedFood(null)}
            onLogged={() => {
              setSelectedFood(null);
              goBack();
            }}
          />
        ) : null}
      </Modal>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
  },
  titleBlock: {
    flex: 1,
    gap: 2,
  },
  kicker: {
    fontFamily: FONT_FAMILIES.monoMedium,
    fontSize: 11,
    lineHeight: 15,
    letterSpacing: 0.7,
    ...TABULAR_NUMS,
  },
  title: {
    fontFamily: FONT_FAMILIES.sansSemiBold,
    fontSize: 22,
    lineHeight: 28,
  },
  actionBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  barcodePanel: {
    borderTopWidth: 1,
    paddingTop: 12,
    gap: 10,
  },
  notFoundBox: {
    borderWidth: 1,
    borderLeftWidth: 3,
    borderRadius: 2,
    padding: 12,
    gap: 8,
  },
  notFoundTitle: {
    fontFamily: FONT_FAMILIES.monoSemiBold,
    fontSize: 13,
    lineHeight: 18,
    ...TABULAR_NUMS,
  },
  notFoundHint: {
    fontFamily: FONT_FAMILIES.sansRegular,
    fontSize: 13,
    lineHeight: 18,
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 6,
  },
  hintText: {
    fontFamily: FONT_FAMILIES.monoRegular,
    fontSize: 12,
    lineHeight: 18,
    ...TABULAR_NUMS,
  },
  resultsList: {
    borderWidth: 1,
    borderRadius: 2,
    overflow: 'hidden',
  },
  resultRow: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 4,
  },
  resultTitleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  resultIdentity: {
    flex: 1,
    gap: 2,
  },
  resultName: {
    fontFamily: FONT_FAMILIES.sansSemiBold,
    fontSize: 14,
    lineHeight: 20,
  },
  resultBrand: {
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
  resultMacros: {
    fontFamily: FONT_FAMILIES.monoRegular,
    fontSize: 12,
    lineHeight: 17,
    ...TABULAR_NUMS,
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
  foodIdentity: {
    gap: 2,
  },
  modalFoodName: {
    fontFamily: FONT_FAMILIES.sansSemiBold,
    fontSize: 16,
    lineHeight: 22,
  },
  modalFoodBrand: {
    fontFamily: FONT_FAMILIES.sansRegular,
    fontSize: 13,
    lineHeight: 18,
  },
  previewGrid: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: 2,
    overflow: 'hidden',
  },
  previewCell: {
    flex: 1,
    paddingHorizontal: 8,
    paddingVertical: 8,
    gap: 2,
  },
  previewLabel: {
    fontFamily: FONT_FAMILIES.monoMedium,
    fontSize: 10,
    lineHeight: 14,
    letterSpacing: 0.6,
    ...TABULAR_NUMS,
  },
  previewValue: {
    fontFamily: FONT_FAMILIES.monoSemiBold,
    fontSize: 13,
    lineHeight: 18,
    ...TABULAR_NUMS,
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
  logButton: {
    flex: 1,
  },
  disabled: {
    opacity: 0.55,
  },
});
