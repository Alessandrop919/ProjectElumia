import type { CustomFoodResponse, CustomFoodWriteRequest } from '@elumia/api-client';
import type { Href } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { ErrorBanner, parseApiError } from '@/components/ErrorBanner';
import { FormField } from '@/components/FormField';
import { ObservatoryCard } from '@/components/ObservatoryCard';
import { parseBoundedDecimal } from '@/features/nutrition/formatting';
import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES, TABULAR_NUMS } from '@/features/theme/tokens';

const MAX_NAME_LENGTH = 120;
const MAX_BRAND_LENGTH = 80;
const MAX_KCAL_100G = 1200;
const MAX_MACRO_100G = 100;
const BARCODE_RE = /^(?:\d{8}|\d{12}|\d{13}|\d{14})$/;

export const CUSTOM_FOODS_ROUTE = '/(app)/nutrition?view=foods' as Href;

export interface CustomFoodFormInitialValues {
  name?: string;
  brand?: string | null;
  barcode?: string | null;
  calories_kcal_100g?: number;
  protein_g_100g?: number;
  carbs_g_100g?: number;
  fat_g_100g?: number;
}

export interface CustomFoodSubmitResult {
  data?: CustomFoodResponse;
  error?: unknown;
  response?: { status?: number };
}

export interface CustomFoodFormProps {
  mode: 'create' | 'edit';
  initialValues?: CustomFoodFormInitialValues;
  submitLabel: string;
  saveErrorFallback: string;
  onSubmit: (body: CustomFoodWriteRequest) => Promise<CustomFoodSubmitResult>;
  onCancel: () => void;
  onSuccess: (food: CustomFoodResponse) => void;
}

interface CustomFoodFieldErrors {
  name?: string;
  brand?: string;
  barcode?: string;
  calories_kcal_100g?: string;
  protein_g_100g?: string;
  carbs_g_100g?: string;
  fat_g_100g?: string;
}

/** Extracts the first scalar value from an Expo Router search param. */
export function firstRouteParam(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? '';
}

/** Returns to the previous screen when possible, or falls back to the Foods tab. */
export function navigateBackToFoods(router: {
  back: () => void;
  replace: (href: Href) => void;
  canGoBack?: () => boolean;
}) {
  if (typeof router.canGoBack === 'function' ? router.canGoBack() : false) {
    router.back();
  } else {
    router.replace(CUSTOM_FOODS_ROUTE);
  }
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

function toNumericText(value: number | undefined): string {
  return value !== undefined && Number.isFinite(value) ? String(value) : '';
}

/** Shared create/edit form for private Custom Foods (per-100g nutrition). */
export function CustomFoodForm({
  mode,
  initialValues,
  submitLabel,
  saveErrorFallback,
  onSubmit,
  onCancel,
  onSuccess,
}: CustomFoodFormProps) {
  const { colors } = useTheme();

  const [name, setName] = useState(initialValues?.name ?? '');
  const [brand, setBrand] = useState(initialValues?.brand ?? '');
  const [barcode, setBarcode] = useState(initialValues?.barcode ?? '');
  const [calories, setCalories] = useState(toNumericText(initialValues?.calories_kcal_100g));
  const [protein, setProtein] = useState(toNumericText(initialValues?.protein_g_100g));
  const [carbs, setCarbs] = useState(toNumericText(initialValues?.carbs_g_100g));
  const [fat, setFat] = useState(toNumericText(initialValues?.fat_g_100g));

  const [fieldErrors, setFieldErrors] = useState<CustomFoodFieldErrors>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const saveLockRef = useRef(false);

  const clearFieldError = (field: keyof CustomFoodFieldErrors) => {
    setFieldErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev));
  };

  const handleSave = async () => {
    if (saveLockRef.current) {
      return;
    }

    const trimmedName = name.trim();
    const trimmedBrand = brand.trim();
    const trimmedBarcode = barcode.trim();
    const parsedCalories = parseBoundedDecimal(calories, 0, MAX_KCAL_100G, 2);
    const parsedProtein = parseBoundedDecimal(protein, 0, MAX_MACRO_100G, 2);
    const parsedCarbs = parseBoundedDecimal(carbs, 0, MAX_MACRO_100G, 2);
    const parsedFat = parseBoundedDecimal(fat, 0, MAX_MACRO_100G, 2);

    const nextErrors: CustomFoodFieldErrors = {};

    if (!trimmedName) {
      nextErrors.name = 'Enter a food name (1–120 characters).';
    } else if (trimmedName.length > MAX_NAME_LENGTH || hasControlChars(trimmedName)) {
      nextErrors.name = 'Food name must be 1–120 characters without control characters.';
    }

    if (
      trimmedBrand.length > 0 &&
      (trimmedBrand.length > MAX_BRAND_LENGTH || hasControlChars(trimmedBrand))
    ) {
      nextErrors.brand = 'Brand must be 1–80 characters without control characters.';
    }

    if (trimmedBarcode.length > 0 && !BARCODE_RE.test(trimmedBarcode)) {
      nextErrors.barcode = 'Enter an 8, 12, 13, or 14-digit barcode, or leave blank.';
    }

    if (parsedCalories === null) {
      nextErrors.calories_kcal_100g = 'Enter calories between 0 and 1,200 kcal per 100g.';
    }
    if (parsedProtein === null) {
      nextErrors.protein_g_100g = 'Enter protein between 0 and 100 g per 100g.';
    }
    if (parsedCarbs === null) {
      nextErrors.carbs_g_100g = 'Enter carbs between 0 and 100 g per 100g.';
    }
    if (parsedFat === null) {
      nextErrors.fat_g_100g = 'Enter fat between 0 and 100 g per 100g.';
    }

    if (
      Object.keys(nextErrors).length > 0 ||
      parsedCalories === null ||
      parsedProtein === null ||
      parsedCarbs === null ||
      parsedFat === null
    ) {
      setFieldErrors(nextErrors);
      setSaveError(null);
      return;
    }

    saveLockRef.current = true;
    setSaving(true);
    setFieldErrors({});
    setSaveError(null);

    const payload: CustomFoodWriteRequest = {
      name: trimmedName,
      brand: trimmedBrand.length > 0 ? trimmedBrand : null,
      barcode: trimmedBarcode.length > 0 ? trimmedBarcode : null,
      calories_kcal_100g: parsedCalories,
      protein_g_100g: parsedProtein,
      carbs_g_100g: parsedCarbs,
      fat_g_100g: parsedFat,
    };

    try {
      const result = await onSubmit(payload);

      if (result.response?.status === 401) {
        return;
      }

      if (result.data) {
        onSuccess(result.data);
        return;
      }

      const parsed = parseApiError(result.error, saveErrorFallback);
      setFieldErrors({
        name: parsed.fieldErrors.name,
        brand: parsed.fieldErrors.brand,
        barcode: parsed.fieldErrors.barcode,
        calories_kcal_100g: parsed.fieldErrors.calories_kcal_100g,
        protein_g_100g: parsed.fieldErrors.protein_g_100g,
        carbs_g_100g: parsed.fieldErrors.carbs_g_100g,
        fat_g_100g: parsed.fieldErrors.fat_g_100g,
      });
      setSaveError(parsed.message);
    } catch (err) {
      setSaveError(parseApiError(err, saveErrorFallback).message);
    } finally {
      saveLockRef.current = false;
      setSaving(false);
    }
  };

  return (
    <ObservatoryCard
      code={mode === 'create' ? 'FOD.01 // NEW CUSTOM FOOD' : 'FOD.02 // EDIT CUSTOM FOOD'}
      telemetry="PER 100G"
      testID="custom-food-form-card"
    >
      <Text style={[styles.hintText, { color: colors.inkSecondary }]}>
        Enter nutrition values per 100 g. Decimals accept dot or comma.
      </Text>

      <FormField
        label="Food Name"
        variant="boxed"
        autoCapitalize="words"
        placeholder="Greek Yogurt"
        helperText="Required · 1–120 characters"
        value={name}
        onChangeText={(text) => {
          setName(text);
          clearFieldError('name');
        }}
        error={fieldErrors.name}
        editable={!saving}
        testID="custom-food-name-input"
      />

      <FormField
        label="Brand"
        variant="boxed"
        autoCapitalize="words"
        placeholder="Optional"
        helperText="Optional · 1–80 characters"
        value={brand}
        onChangeText={(text) => {
          setBrand(text);
          clearFieldError('brand');
        }}
        error={fieldErrors.brand}
        editable={!saving}
        testID="custom-food-brand-input"
      />

      <FormField
        label="Barcode (EAN / UPC)"
        variant="boxed"
        monospace
        keyboardType="number-pad"
        placeholder="Optional"
        helperText="Optional · 8, 12, 13, or 14 digits"
        value={barcode}
        onChangeText={(text) => {
          setBarcode(text);
          clearFieldError('barcode');
        }}
        error={fieldErrors.barcode}
        editable={!saving}
        testID="custom-food-barcode-input"
      />

      <FormField
        label="Calories (per 100g)"
        variant="boxed"
        unit="kcal"
        monospace
        keyboardType="decimal-pad"
        placeholder="0"
        helperText="0–1,200 kcal per 100g"
        value={calories}
        onChangeText={(text) => {
          setCalories(text);
          clearFieldError('calories_kcal_100g');
        }}
        error={fieldErrors.calories_kcal_100g}
        editable={!saving}
        testID="custom-food-calories-input"
      />

      <FormField
        label="Protein (per 100g)"
        variant="boxed"
        unit="g"
        monospace
        keyboardType="decimal-pad"
        placeholder="0"
        helperText="0–100 g per 100g"
        value={protein}
        onChangeText={(text) => {
          setProtein(text);
          clearFieldError('protein_g_100g');
        }}
        error={fieldErrors.protein_g_100g}
        editable={!saving}
        testID="custom-food-protein-input"
      />

      <FormField
        label="Carbs (per 100g)"
        variant="boxed"
        unit="g"
        monospace
        keyboardType="decimal-pad"
        placeholder="0"
        helperText="0–100 g per 100g"
        value={carbs}
        onChangeText={(text) => {
          setCarbs(text);
          clearFieldError('carbs_g_100g');
        }}
        error={fieldErrors.carbs_g_100g}
        editable={!saving}
        testID="custom-food-carbs-input"
      />

      <FormField
        label="Fat (per 100g)"
        variant="boxed"
        unit="g"
        monospace
        keyboardType="decimal-pad"
        placeholder="0"
        helperText="0–100 g per 100g"
        value={fat}
        onChangeText={(text) => {
          setFat(text);
          clearFieldError('fat_g_100g');
        }}
        error={fieldErrors.fat_g_100g}
        editable={!saving}
        testID="custom-food-fat-input"
      />

      <ErrorBanner
        message={saveError}
        onRetry={() => void handleSave()}
        testID="custom-food-save-error"
      />

      <View style={styles.actions}>
        <Button
          label="Cancel"
          variant="ghost"
          disabled={saving}
          testID="custom-food-cancel-button"
          onPress={onCancel}
        />
        <Button
          label={submitLabel}
          loading={saving}
          testID="custom-food-save-button"
          onPress={() => void handleSave()}
          style={styles.saveButton}
        />
      </View>
    </ObservatoryCard>
  );
}

export const customFoodScreenHeaderStyles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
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
  hintText: {
    fontFamily: FONT_FAMILIES.sansRegular,
    fontSize: 13,
    lineHeight: 18,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  saveButton: {
    flex: 1,
  },
});
