import { getNutritionTargets, upsertNutritionTargets } from '@elumia/api-client';
import { type Href, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { ErrorBanner, parseApiError } from '@/components/ErrorBanner';
import { FormField } from '@/components/FormField';
import { ObservatoryCard } from '@/components/ObservatoryCard';
import { ScreenContainer } from '@/components/ScreenContainer';
import { parseBoundedDecimal } from '@/features/nutrition/formatting';
import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES, TABULAR_NUMS } from '@/features/theme/tokens';
import { apiClient } from '@/lib/api';

const LOAD_ERROR = 'Unable to load daily targets. Check your connection and try again.';
const SAVE_ERROR = 'Unable to save daily targets. Check your connection and try again.';

const MIN_CALORIES_KCAL = 500;
const MAX_CALORIES_KCAL = 15000;
const MIN_MACRO_G = 0;
const MAX_MACRO_G = 2000;
const WHOLE_NUMBER_RE = /^\d+$/;

interface TargetFieldErrors {
  calories_kcal?: string;
  protein_g?: string;
  carbs_g?: string;
  fat_g?: string;
}

function parseCaloriesInput(raw: string): number | null {
  const trimmed = raw.trim();
  if (!WHOLE_NUMBER_RE.test(trimmed)) {
    return null;
  }
  const value = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(value) || value < MIN_CALORIES_KCAL || value > MAX_CALORIES_KCAL) {
    return null;
  }
  return value;
}

export default function NutritionTargetsScreen() {
  const router = useRouter();
  const { colors } = useTheme();

  const [calories, setCalories] = useState('');
  const [protein, setProtein] = useState('');
  const [carbs, setCarbs] = useState('');
  const [fat, setFat] = useState('');
  const [configured, setConfigured] = useState(false);

  const [loading, setLoading] = useState(true);
  const [loadedOnce, setLoadedOnce] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<TargetFieldErrors>({});

  const requestRef = useRef(0);
  const saveLockRef = useRef(false);

  const loadTargets = useCallback(async () => {
    const request = ++requestRef.current;
    try {
      const result = await getNutritionTargets({ client: apiClient });
      if (request !== requestRef.current) {
        return;
      }
      if (result.data) {
        setConfigured(result.data.configured);
        if (result.data.targets) {
          setCalories(String(result.data.targets.calories_kcal));
          setProtein(String(result.data.targets.protein_g));
          setCarbs(String(result.data.targets.carbs_g));
          setFat(String(result.data.targets.fat_g));
        }
        setLoadError(null);
        setLoadedOnce(true);
      } else if (result.response?.status !== 401) {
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
  }, []);

  useEffect(() => {
    void Promise.resolve().then(loadTargets);
  }, [loadTargets]);

  const retryLoad = () => {
    setLoadError(null);
    setLoading(true);
    void loadTargets();
  };

  const goBack = () => {
    if (typeof router.canGoBack === 'function' ? router.canGoBack() : false) {
      router.back();
    } else {
      router.replace('/(app)/nutrition?view=diary' as Href);
    }
  };

  const save = async () => {
    if (saveLockRef.current) {
      return;
    }

    const parsedCalories = parseCaloriesInput(calories);
    const parsedProtein = parseBoundedDecimal(protein, MIN_MACRO_G, MAX_MACRO_G, 1);
    const parsedCarbs = parseBoundedDecimal(carbs, MIN_MACRO_G, MAX_MACRO_G, 1);
    const parsedFat = parseBoundedDecimal(fat, MIN_MACRO_G, MAX_MACRO_G, 1);

    const nextErrors: TargetFieldErrors = {};
    if (parsedCalories === null) {
      nextErrors.calories_kcal = 'Enter whole calories between 500 and 15,000 kcal.';
    }
    if (parsedProtein === null) {
      nextErrors.protein_g = 'Enter protein between 0 and 2,000 g.';
    }
    if (parsedCarbs === null) {
      nextErrors.carbs_g = 'Enter carbs between 0 and 2,000 g.';
    }
    if (parsedFat === null) {
      nextErrors.fat_g = 'Enter fat between 0 and 2,000 g.';
    }

    if (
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

    try {
      const result = await upsertNutritionTargets({
        client: apiClient,
        body: {
          calories_kcal: parsedCalories,
          protein_g: parsedProtein,
          carbs_g: parsedCarbs,
          fat_g: parsedFat,
        },
      });

      if (result.response?.status === 401) {
        return;
      }

      if (result.data) {
        setConfigured(true);
        goBack();
        return;
      }

      const parsed = parseApiError(result.error, SAVE_ERROR);
      setFieldErrors({
        calories_kcal: parsed.fieldErrors.calories_kcal,
        protein_g: parsed.fieldErrors.protein_g,
        carbs_g: parsed.fieldErrors.carbs_g,
        fat_g: parsed.fieldErrors.fat_g,
      });
      setSaveError(parsed.message);
    } catch (err) {
      setSaveError(parseApiError(err, SAVE_ERROR).message);
    } finally {
      saveLockRef.current = false;
      setSaving(false);
    }
  };

  return (
    <ScreenContainer centered={false} testID="nutrition-targets-screen">
      <View style={styles.header}>
        <Button
          label="← Back"
          variant="ghost"
          size="sm"
          disabled={saving}
          testID="targets-back-button"
          onPress={goBack}
        />
        <View style={styles.titleBlock}>
          <Text style={[styles.kicker, { color: colors.inkMuted }]}>NUTRITION // TARGETS</Text>
          <Text accessibilityRole="header" style={[styles.title, { color: colors.inkPrimary }]}>
            Daily Targets
          </Text>
        </View>
      </View>

      {loadError ? (
        <ErrorBanner
          message={loadError}
          onRetry={retryLoad}
          testID="nutrition-targets-load-error"
        />
      ) : null}

      {loading && !loadedOnce ? (
        <View style={styles.loadingRow} testID="nutrition-targets-loading">
          <ActivityIndicator size="small" color={colors.brandAmber} />
          <Text style={[styles.hintText, { color: colors.inkSecondary }]}>
            SYNCING TARGETS...
          </Text>
        </View>
      ) : loadedOnce ? (
        <ObservatoryCard
          code="NUT.00 // DAILY TARGETS"
          telemetry={configured ? 'CONFIGURED' : 'UNCONFIGURED'}
          testID="nutrition-targets-card"
        >
          <Text style={[styles.hintText, { color: colors.inkSecondary }]}>
            Set fixed daily calorie and macronutrient targets. Decimals accept dot or comma.
          </Text>

          <FormField
            label="Calories"
            variant="boxed"
            unit="kcal"
            monospace
            keyboardType="number-pad"
            placeholder="2200"
            helperText="Whole calories · 500–15,000 kcal"
            value={calories}
            onChangeText={(text) => {
              setCalories(text);
              if (fieldErrors.calories_kcal) {
                setFieldErrors((prev) => ({ ...prev, calories_kcal: undefined }));
              }
            }}
            error={fieldErrors.calories_kcal}
            editable={!saving}
            testID="targets-calories-input"
          />

          <FormField
            label="Protein"
            variant="boxed"
            unit="g"
            monospace
            keyboardType="decimal-pad"
            placeholder="160"
            helperText="0–2,000 g (max 1 decimal place)"
            value={protein}
            onChangeText={(text) => {
              setProtein(text);
              if (fieldErrors.protein_g) {
                setFieldErrors((prev) => ({ ...prev, protein_g: undefined }));
              }
            }}
            error={fieldErrors.protein_g}
            editable={!saving}
            testID="targets-protein-input"
          />

          <FormField
            label="Carbs"
            variant="boxed"
            unit="g"
            monospace
            keyboardType="decimal-pad"
            placeholder="220"
            helperText="0–2,000 g (max 1 decimal place)"
            value={carbs}
            onChangeText={(text) => {
              setCarbs(text);
              if (fieldErrors.carbs_g) {
                setFieldErrors((prev) => ({ ...prev, carbs_g: undefined }));
              }
            }}
            error={fieldErrors.carbs_g}
            editable={!saving}
            testID="targets-carbs-input"
          />

          <FormField
            label="Fat"
            variant="boxed"
            unit="g"
            monospace
            keyboardType="decimal-pad"
            placeholder="70"
            helperText="0–2,000 g (max 1 decimal place)"
            value={fat}
            onChangeText={(text) => {
              setFat(text);
              if (fieldErrors.fat_g) {
                setFieldErrors((prev) => ({ ...prev, fat_g: undefined }));
              }
            }}
            error={fieldErrors.fat_g}
            editable={!saving}
            testID="targets-fat-input"
          />

          <ErrorBanner
            message={saveError}
            onRetry={() => void save()}
            testID="targets-save-error"
          />

          <View style={styles.actions}>
            <Button
              label="Cancel"
              variant="ghost"
              disabled={saving}
              testID="targets-cancel-button"
              onPress={goBack}
            />
            <Button
              label="Save Targets"
              loading={saving}
              testID="targets-save-button"
              onPress={() => void save()}
              style={styles.saveButton}
            />
          </View>
        </ObservatoryCard>
      ) : null}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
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
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  saveButton: {
    flex: 1,
  },
});
