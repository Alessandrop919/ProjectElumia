import {
  getNutritionTargets,
  type SuggestedNutritionTargets,
  upsertNutritionTargets,
} from '@elumia/api-client';
import { type Href, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { parseDecimalInput, roundNutritionValue } from '@/features/nutrition/formatting';
import { SuggestedTargets } from '@/features/nutrition/SuggestedTargets';
import { useTheme } from '@/features/theme/ThemeProvider';
import { apiClient } from '@/lib/api';
import { parseApiError } from '@/lib/api-error';
import { Button } from '@/ui/primitives/Button';
import { IconButton } from '@/ui/primitives/IconButton';
import { LoadError } from '@/ui/primitives/LoadError';
import { Skeleton, SkeletonGroup } from '@/ui/primitives/Skeleton';
import { TextField } from '@/ui/primitives/TextField';
import { Screen } from '@/ui/shell/Screen';
import { SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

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

function parseMacroInput(raw: string): number | null {
  const normalized = raw.trim().replace(/,/g, '.');
  const parsed = parseDecimalInput(normalized);
  if (parsed === null || parsed < MIN_MACRO_G || parsed > MAX_MACRO_G) {
    return null;
  }
  const dotIndex = normalized.indexOf('.');
  if (dotIndex !== -1 && normalized.length - dotIndex - 1 > 1) {
    return null;
  }
  return roundNutritionValue(parsed, 1);
}

export default function NutritionTargetsScreen() {
  const router = useRouter();
  const { palette } = useTheme().firstLight;

  const [calories, setCalories] = useState('');
  const [protein, setProtein] = useState('');
  const [carbs, setCarbs] = useState('');
  const [fat, setFat] = useState('');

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

  const navigateBack = () => {
    if (typeof router.canGoBack === 'function' ? router.canGoBack() : false) {
      router.back();
    } else {
      router.replace('/(app)/nutrition?view=diary' as Href);
    }
  };

  const handleCancel = () => {
    if (!saveLockRef.current) {
      navigateBack();
    }
  };

  const handleApplySuggestion = (suggestion: SuggestedNutritionTargets) => {
    setCalories(String(suggestion.calories_kcal));
    setProtein(String(suggestion.protein_g));
    setCarbs(String(suggestion.carbs_g));
    setFat(String(suggestion.fat_g));
    setFieldErrors({});
    setSaveError(null);
  };

  const save = async () => {
    if (saveLockRef.current) {
      return;
    }

    const parsedCalories = parseCaloriesInput(calories);
    const parsedProtein = parseMacroInput(protein);
    const parsedCarbs = parseMacroInput(carbs);
    const parsedFat = parseMacroInput(fat);

    const nextErrors: TargetFieldErrors = {};
    if (parsedCalories === null) {
      nextErrors.calories_kcal = 'Enter whole calories between 500 and 15,000 kcal.';
    }
    if (parsedProtein === null) {
      nextErrors.protein_g = 'Enter protein between 0 and 2,000 g (max 1 decimal).';
    }
    if (parsedCarbs === null) {
      nextErrors.carbs_g = 'Enter carbs between 0 and 2,000 g (max 1 decimal).';
    }
    if (parsedFat === null) {
      nextErrors.fat_g = 'Enter fat between 0 and 2,000 g (max 1 decimal).';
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
        navigateBack();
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
    <Screen testID="nutrition-targets-screen">
      <View style={styles.header}>
        <IconButton
          testID="targets-back-button"
          icon="back"
          label="Back to nutrition"
          disabled={saving}
          onPress={handleCancel}
        />
        <Text
          accessibilityRole="header"
          style={[TYPE_ROLES.heading, styles.title, { color: palette.ink }]}
        >
          Daily Targets
        </Text>
      </View>

      <LoadError
        testID="nutrition-targets-load-error"
        message={loadError}
        onRetry={retryLoad}
      />

      {loading && !loadedOnce ? (
        <SkeletonGroup
          testID="nutrition-targets-loading"
          label="Loading daily targets"
          style={styles.skeleton}
        >
          <Skeleton width="80%" height={20} />
          <Skeleton height={76} />
          <Skeleton height={76} />
          <Skeleton height={76} />
          <Skeleton height={76} />
        </SkeletonGroup>
      ) : loadedOnce ? (
        <View style={styles.form}>
          <Text style={[TYPE_ROLES.body, { color: palette.inkSecondary }]}>
            Set fixed daily calorie and macronutrient targets. Decimals accept dot or comma.
          </Text>

          <SuggestedTargets onApply={handleApplySuggestion} disabled={saving} />

          <TextField
            testID="targets-calories-input"
            label="Calories (kcal)"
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
          />

          <TextField
            testID="targets-protein-input"
            label="Protein (g)"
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
          />

          <TextField
            testID="targets-carbs-input"
            label="Carbs (g)"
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
          />

          <TextField
            testID="targets-fat-input"
            label="Fat (g)"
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
          />

          <LoadError
            testID="targets-save-error"
            message={saveError}
            onRetry={() => void save()}
          />

          <View style={styles.actions}>
            <Button
              testID="targets-cancel-button"
              label="Cancel"
              variant="secondary"
              disabled={saving}
              onPress={handleCancel}
            />
            <Button
              testID="targets-save-button"
              label="Save Targets"
              loading={saving}
              onPress={() => void save()}
              style={styles.saveButton}
            />
          </View>
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  title: {
    flex: 1,
    flexShrink: 1,
  },
  skeleton: {
    gap: SPACING.lg,
  },
  form: {
    gap: SPACING.lg,
  },
  actions: {
    flexDirection: 'row',
    gap: SPACING.md,
    marginTop: SPACING.xs,
  },
  saveButton: {
    flex: 1,
  },
});
