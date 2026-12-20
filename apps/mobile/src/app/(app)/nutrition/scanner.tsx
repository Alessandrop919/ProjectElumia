import type {
  BarcodeLookupResponse,
  CreateNutritionDiaryEntryRequest,
  FoodCandidateResponse,
} from '@elumia/api-client';
import { createNutritionDiaryEntry, lookupFoodByBarcode } from '@elumia/api-client';
import { type Href, useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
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
import { BarcodeScannerView } from '@/features/nutrition/BarcodeScannerView';
import { firstRouteParam } from '@/features/nutrition/CustomFoodForm';
import {
  computeScaledTotals,
  formatKcalValue,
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

const BARCODE_RE = /^(?:\d{8}|\d{12}|\d{13}|\d{14})$/;
const INVALID_BARCODE_ERROR = 'Scanned code must be an 8, 12, 13, or 14-digit EAN/UPC barcode.';
const BARCODE_LOOKUP_ERROR = 'Unable to look up barcode. Check your connection and try again.';
const LOG_FOOD_ERROR = 'Unable to log food entry. Check your connection and try again.';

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

interface LogScannedFoodSheetProps {
  food: FoodCandidateResponse;
  entryDate: string;
  initialSlot: MealSlot;
  onClose: () => void;
  onLogged: () => void;
}

function LogScannedFoodSheet({
  food,
  entryDate,
  initialSlot,
  onClose,
  onLogged,
}: LogScannedFoodSheetProps) {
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

export default function BarcodeScannerScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const params = useLocalSearchParams<{ date?: string | string[]; slot?: string | string[] }>();

  const rawDate = firstRouteParam(params.date).trim();
  const rawSlot = firstRouteParam(params.slot).trim();
  const targetDate = isValidIsoDate(rawDate) ? rawDate : getLocalIsoDate();
  const targetSlot: MealSlot = isMealSlot(rawSlot) ? rawSlot : 'breakfast';
  const lookupUrl = `/(app)/nutrition/lookup?date=${targetDate}&slot=${targetSlot}`;
  const diaryHref = `/(app)/nutrition?view=diary&date=${targetDate}` as Href;

  const [lastBarcode, setLastBarcode] = useState<string | null>(null);
  const [barcodeLoading, setBarcodeLoading] = useState(false);
  const [scanValidationError, setScanValidationError] = useState<string | null>(null);
  const [barcodeLookupError, setBarcodeLookupError] = useState<string | null>(null);
  const [barcodeNotFound, setBarcodeNotFound] = useState<BarcodeLookupResponse | null>(null);
  const [selectedFood, setSelectedFood] = useState<FoodCandidateResponse | null>(null);

  const lookupRequestRef = useRef(0);

  const resetLookupState = () => {
    lookupRequestRef.current += 1;
    setBarcodeLoading(false);
    setScanValidationError(null);
    setBarcodeLookupError(null);
    setBarcodeNotFound(null);
    setSelectedFood(null);
  };

  const resolveBarcode = async (rawCode: string) => {
    const trimmed = rawCode.trim();
    setLastBarcode(trimmed);
    setScanValidationError(null);
    setBarcodeLookupError(null);
    setBarcodeNotFound(null);

    if (!BARCODE_RE.test(trimmed)) {
      setScanValidationError(INVALID_BARCODE_ERROR);
      return;
    }

    const request = ++lookupRequestRef.current;
    setBarcodeLoading(true);

    try {
      const result = await lookupFoodByBarcode({
        client: apiClient,
        path: { barcode: trimmed },
      });

      if (request !== lookupRequestRef.current || result.response?.status === 401) {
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
      if (request === lookupRequestRef.current) {
        setBarcodeLookupError(parseApiError(err, BARCODE_LOOKUP_ERROR).message);
      }
    } finally {
      if (request === lookupRequestRef.current) {
        setBarcodeLoading(false);
      }
    }
  };

  const goBack = () => {
    if (typeof router.canGoBack === 'function' ? router.canGoBack() : false) {
      router.back();
    } else {
      router.replace(lookupUrl as Href);
    }
  };

  const goToDiary = () => {
    if (typeof router.dismissTo === 'function') {
      router.dismissTo(diaryHref);
    } else {
      router.replace(diaryHref);
    }
  };

  const scannerPaused =
    barcodeLoading ||
    Boolean(selectedFood) ||
    Boolean(barcodeNotFound) ||
    Boolean(barcodeLookupError) ||
    Boolean(scanValidationError);

  return (
    <ScreenContainer centered={false} testID="nutrition-scanner-screen">
      <View style={styles.header}>
        <Button
          label="← Back"
          variant="ghost"
          size="sm"
          testID="scanner-back-button"
          onPress={goBack}
        />
        <View style={styles.titleBlock}>
          <Text style={[styles.kicker, { color: colors.inkMuted }]}>
            NUTRITION // BARCODE SCANNER
          </Text>
          <Text accessibilityRole="header" style={[styles.title, { color: colors.inkPrimary }]}>
            Scan Barcode
          </Text>
        </View>
        <TelemetryTag
          label={MEAL_SLOT_LABELS[targetSlot].toUpperCase()}
          value={targetDate}
          tone="amber"
          testID="scanner-target-tag"
        />
      </View>

      <BarcodeScannerView
        onBarcodeDetected={(code) => void resolveBarcode(code)}
        paused={scannerPaused}
        lookupLoading={barcodeLoading}
        onSearchByName={goBack}
        onCreateCustomFood={() =>
          router.push(buildNewCustomFoodHref({ returnTo: lookupUrl }))
        }
      />

      {barcodeLoading ? (
        <ObservatoryCard
          code="SCN.02 // BARCODE LOOKUP"
          telemetry={lastBarcode ?? undefined}
          testID="scanner-lookup-loading"
        >
          <View style={styles.loadingRow}>
            <ActivityIndicator size="small" color={colors.brandAmber} />
            <Text style={[styles.hintText, { color: colors.inkSecondary }]}>
              {`RESOLVING BARCODE ${lastBarcode ?? ''}...`}
            </Text>
          </View>
        </ObservatoryCard>
      ) : null}

      <ErrorBanner
        message={scanValidationError}
        onDismiss={resetLookupState}
        testID="scanner-validation-error"
      />

      <ErrorBanner
        message={barcodeLookupError}
        onRetry={lastBarcode ? () => void resolveBarcode(lastBarcode) : undefined}
        onDismiss={resetLookupState}
        testID="scanner-lookup-error"
      />

      {barcodeNotFound ? (
        <ObservatoryCard
          code="SCN.02 // BARCODE NOT FOUND"
          telemetry={barcodeNotFound.barcode}
          testID="scanner-not-found-card"
        >
          <Text
            testID="scanner-not-found-text"
            style={[styles.notFoundTitle, { color: colors.inkPrimary }]}
          >
            {`Barcode ${barcodeNotFound.barcode} not found`}
          </Text>
          {barcodeNotFound.prefill_name || barcodeNotFound.prefill_brand ? (
            <Text
              testID="scanner-prefill-hint"
              style={[styles.notFoundHint, { color: colors.inkSecondary }]}
            >
              {[barcodeNotFound.prefill_name, barcodeNotFound.prefill_brand]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          ) : null}
          <View style={styles.notFoundActions}>
            <Button
              label="Create Custom Food"
              variant="primary"
              size="sm"
              testID="scanner-create-custom-button"
              onPress={() =>
                router.push(
                  buildNewCustomFoodHref({
                    barcode: barcodeNotFound.barcode,
                    name: barcodeNotFound.prefill_name,
                    brand: barcodeNotFound.prefill_brand,
                    returnTo: lookupUrl,
                  }),
                )
              }
            />
            <Button
              label="Scan Again"
              variant="ghost"
              size="sm"
              testID="scanner-scan-again-button"
              onPress={resetLookupState}
            />
          </View>
        </ObservatoryCard>
      ) : null}

      <Modal
        visible={Boolean(selectedFood)}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedFood(null)}
      >
        {selectedFood ? (
          <LogScannedFoodSheet
            key={`${selectedFood.source_type}:${selectedFood.custom_food_id ?? selectedFood.off_code ?? selectedFood.food_name}`}
            food={selectedFood}
            entryDate={targetDate}
            initialSlot={targetSlot}
            onClose={() => setSelectedFood(null)}
            onLogged={() => {
              setSelectedFood(null);
              goToDiary();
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
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 4,
  },
  hintText: {
    fontFamily: FONT_FAMILIES.monoRegular,
    fontSize: 12,
    lineHeight: 18,
    ...TABULAR_NUMS,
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
  notFoundActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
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
