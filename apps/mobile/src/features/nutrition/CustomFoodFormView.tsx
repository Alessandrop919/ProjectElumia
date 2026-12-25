// First Light create/edit form for private Custom Foods, per 100 g: US-0032 AC-7/AC-11.
import type { CustomFoodResponse, CustomFoodWriteRequest } from '@elumia/api-client';
import type { Href } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { parseBoundedDecimal } from '@/features/nutrition/formatting';
import { useTheme } from '@/features/theme/ThemeProvider';
import { parseApiError } from '@/lib/api-error';
import { Button } from '@/ui/primitives/Button';
import { LoadError } from '@/ui/primitives/LoadError';
import { TextField, type TextFieldProps } from '@/ui/primitives/TextField';
import { SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

export { firstRouteParam } from '@/features/nutrition/formatting';

const MAX_NAME_LENGTH = 120;
const MAX_BRAND_LENGTH = 80;
const MAX_KCAL_100G = 1200;
const MAX_MACRO_100G = 100;
const BARCODE_RE = /^(?:\d{8}|\d{12}|\d{13}|\d{14})$/;

export const CUSTOM_FOODS_ROUTE = '/(app)/nutrition?view=foods' as Href;

/** Returns to the previous screen when possible, or falls back to the Foods tab. */
export function navigateBackToFoods(router: {
  back: () => void;
  replace: (href: Href) => void;
  canGoBack?: () => boolean;
}) {
  if (router.canGoBack?.()) {
    router.back();
  } else {
    router.replace(CUSTOM_FOODS_ROUTE);
  }
}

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

export interface CustomFoodFormViewProps {
  /** Read once; give the view a `key` to load other values. */
  initialValues?: CustomFoodFormInitialValues;
  submitLabel: string;
  saveErrorFallback: string;
  onSubmit: (body: CustomFoodWriteRequest) => Promise<CustomFoodSubmitResult>;
  onCancel: () => void;
  onSuccess: (food: CustomFoodResponse) => void;
}

type FieldName = keyof CustomFoodWriteRequest;
type FieldErrors = Partial<Record<FieldName, string>>;
type FieldBinding = Pick<
  TextFieldProps,
  'value' | 'onChangeText' | 'error' | 'editable' | 'testID'
>;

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

export function CustomFoodFormView({
  initialValues,
  submitLabel,
  saveErrorFallback,
  onSubmit,
  onCancel,
  onSuccess,
}: CustomFoodFormViewProps) {
  const { palette } = useTheme().firstLight;

  const [values, setValues] = useState<Record<FieldName, string>>(() => ({
    name: initialValues?.name ?? '',
    brand: initialValues?.brand ?? '',
    barcode: initialValues?.barcode ?? '',
    calories_kcal_100g: toNumericText(initialValues?.calories_kcal_100g),
    protein_g_100g: toNumericText(initialValues?.protein_g_100g),
    carbs_g_100g: toNumericText(initialValues?.carbs_g_100g),
    fat_g_100g: toNumericText(initialValues?.fat_g_100g),
  }));
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const saveLockRef = useRef(false);

  const handleSave = async () => {
    if (saveLockRef.current) {
      return;
    }

    const name = values.name.trim();
    const brand = values.brand.trim();
    const barcode = values.barcode.trim();
    const calories = parseBoundedDecimal(values.calories_kcal_100g, 0, MAX_KCAL_100G, 2);
    const protein = parseBoundedDecimal(values.protein_g_100g, 0, MAX_MACRO_100G, 2);
    const carbs = parseBoundedDecimal(values.carbs_g_100g, 0, MAX_MACRO_100G, 2);
    const fat = parseBoundedDecimal(values.fat_g_100g, 0, MAX_MACRO_100G, 2);

    const nextErrors: FieldErrors = {};
    if (!name) {
      nextErrors.name = 'Enter a food name (1–120 characters).';
    } else if (name.length > MAX_NAME_LENGTH || hasControlChars(name)) {
      nextErrors.name = 'Food name must be 1–120 characters without control characters.';
    }
    if (brand.length > MAX_BRAND_LENGTH || hasControlChars(brand)) {
      nextErrors.brand = 'Brand must be 1–80 characters without control characters.';
    }
    if (barcode && !BARCODE_RE.test(barcode)) {
      nextErrors.barcode = 'Enter an 8, 12, 13, or 14-digit barcode, or leave blank.';
    }
    if (calories === null) {
      nextErrors.calories_kcal_100g = 'Enter calories between 0 and 1,200 kcal per 100g.';
    }
    if (protein === null) {
      nextErrors.protein_g_100g = 'Enter protein between 0 and 100 g per 100g.';
    }
    if (carbs === null) {
      nextErrors.carbs_g_100g = 'Enter carbs between 0 and 100 g per 100g.';
    }
    if (fat === null) {
      nextErrors.fat_g_100g = 'Enter fat between 0 and 100 g per 100g.';
    }

    setFieldErrors(nextErrors);
    setSaveError(null);
    if (
      Object.keys(nextErrors).length > 0 ||
      calories === null ||
      protein === null ||
      carbs === null ||
      fat === null
    ) {
      return;
    }

    saveLockRef.current = true;
    setSaving(true);

    try {
      const result = await onSubmit({
        name,
        brand: brand || null,
        barcode: barcode || null,
        calories_kcal_100g: calories,
        protein_g_100g: protein,
        carbs_g_100g: carbs,
        fat_g_100g: fat,
      });

      if (result.response?.status === 401) {
        return;
      }

      if (result.data) {
        onSuccess(result.data);
        return;
      }

      const parsed = parseApiError(result.error, saveErrorFallback);
      setFieldErrors(parsed.fieldErrors);
      setSaveError(parsed.message);
    } catch (err) {
      setSaveError(parseApiError(err, saveErrorFallback).message);
    } finally {
      saveLockRef.current = false;
      setSaving(false);
    }
  };

  const fieldProps = (field: FieldName, id: string): FieldBinding => ({
    testID: `custom-food-${id}-input`,
    value: values[field],
    onChangeText: (text) => {
      setValues((prev) => ({ ...prev, [field]: text }));
      setFieldErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev));
    },
    error: fieldErrors[field],
    editable: !saving,
  });

  return (
    <View style={styles.form}>
      <Text style={[TYPE_ROLES.body, { color: palette.inkSecondary }]}>
        Enter nutrition values per 100 g. Decimals accept dot or comma.
      </Text>

      <TextField
        {...fieldProps('name', 'name')}
        label="Food name"
        autoCapitalize="words"
        placeholder="Greek Yogurt"
        helperText="Required · 1–120 characters"
      />
      <TextField
        {...fieldProps('brand', 'brand')}
        label="Brand"
        autoCapitalize="words"
        placeholder="Optional"
        helperText="Optional · 1–80 characters"
      />
      <TextField
        {...fieldProps('barcode', 'barcode')}
        label="Barcode (EAN / UPC)"
        keyboardType="number-pad"
        placeholder="Optional"
        helperText="Optional · 8, 12, 13, or 14 digits"
      />
      <TextField
        {...fieldProps('calories_kcal_100g', 'calories')}
        label="Calories (kcal per 100 g)"
        keyboardType="decimal-pad"
        placeholder="0"
        helperText="0–1,200 kcal per 100g"
      />
      <TextField
        {...fieldProps('protein_g_100g', 'protein')}
        label="Protein (g per 100 g)"
        keyboardType="decimal-pad"
        placeholder="0"
        helperText="0–100 g per 100g"
      />
      <TextField
        {...fieldProps('carbs_g_100g', 'carbs')}
        label="Carbs (g per 100 g)"
        keyboardType="decimal-pad"
        placeholder="0"
        helperText="0–100 g per 100g"
      />
      <TextField
        {...fieldProps('fat_g_100g', 'fat')}
        label="Fat (g per 100 g)"
        keyboardType="decimal-pad"
        placeholder="0"
        helperText="0–100 g per 100g"
      />

      <LoadError
        testID="custom-food-save-error"
        message={saveError}
        onRetry={() => void handleSave()}
      />

      <View style={styles.actions}>
        <Button
          testID="custom-food-cancel-button"
          variant="secondary"
          label="Cancel"
          disabled={saving}
          onPress={onCancel}
        />
        <Button
          testID="custom-food-save-button"
          label={submitLabel}
          loading={saving}
          onPress={() => void handleSave()}
          style={styles.saveButton}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  form: {
    gap: SPACING.lg,
  },
  actions: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
  saveButton: {
    flex: 1,
  },
});
