import type { CustomFoodResponse } from '@elumia/api-client';
import { listCustomFoods, updateCustomFood } from '@elumia/api-client';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { ErrorBanner, parseApiError } from '@/components/ErrorBanner';
import { ScreenContainer } from '@/components/ScreenContainer';
import {
  CustomFoodForm,
  customFoodScreenHeaderStyles,
  firstRouteParam,
  navigateBackToFoods,
} from '@/features/nutrition/CustomFoodForm';
import { useTheme } from '@/features/theme/ThemeProvider';
import { apiClient } from '@/lib/api';

const LOAD_ERROR = 'Unable to load custom food. Check your connection and try again.';
const NOT_FOUND_ERROR = 'Custom food not found.';
const SAVE_ERROR = 'Unable to save custom food. Check your connection and try again.';
const PAGE_LIMIT = 100;
const MAX_OFFSET = 500;

export default function EditCustomFoodScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const foodId = firstRouteParam(params.id).trim();

  const [food, setFood] = useState<CustomFoodResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const requestRef = useRef(0);

  const loadFood = useCallback(async () => {
    const request = ++requestRef.current;

    if (!foodId) {
      setFood(null);
      setLoadError(NOT_FOUND_ERROR);
      setLoading(false);
      return;
    }

    try {
      let offset = 0;
      let matched: CustomFoodResponse | undefined;

      while (offset <= MAX_OFFSET) {
        const result = await listCustomFoods({
          client: apiClient,
          query: { limit: PAGE_LIMIT, offset },
        });

        if (request !== requestRef.current || result.response?.status === 401) {
          return;
        }

        if (!result.data) {
          setLoadError(parseApiError(result.error, LOAD_ERROR).message);
          return;
        }

        matched = result.data.items.find((item) => item.id === foodId);
        if (matched || !result.data.has_more || result.data.items.length === 0) {
          break;
        }
        offset += result.data.items.length;
      }

      if (request !== requestRef.current) {
        return;
      }

      if (matched) {
        setFood(matched);
        setLoadError(null);
      } else {
        setFood(null);
        setLoadError(NOT_FOUND_ERROR);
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
  }, [foodId]);

  useEffect(() => {
    void Promise.resolve().then(loadFood);
  }, [loadFood]);

  const retryLoad = () => {
    setLoadError(null);
    setLoading(true);
    void loadFood();
  };

  const goBack = () => navigateBackToFoods(router);

  return (
    <ScreenContainer centered={false} testID="custom-food-edit-screen">
      <View style={customFoodScreenHeaderStyles.header}>
        <Button
          label="← Back"
          variant="ghost"
          size="sm"
          testID="custom-food-back-button"
          onPress={goBack}
        />
        <View style={customFoodScreenHeaderStyles.titleBlock}>
          <Text style={[customFoodScreenHeaderStyles.kicker, { color: colors.inkMuted }]}>
            NUTRITION // CUSTOM FOODS
          </Text>
          <Text
            accessibilityRole="header"
            style={[customFoodScreenHeaderStyles.title, { color: colors.inkPrimary }]}
          >
            Edit Custom Food
          </Text>
        </View>
      </View>

      {loadError ? (
        <ErrorBanner
          message={loadError}
          onRetry={retryLoad}
          testID="custom-food-edit-load-error"
        />
      ) : null}

      {loading && !food ? (
        loadError ? null : (
          <View style={customFoodScreenHeaderStyles.loadingRow} testID="custom-food-edit-loading">
            <ActivityIndicator size="small" color={colors.brandAmber} />
            <Text style={[customFoodScreenHeaderStyles.hintText, { color: colors.inkSecondary }]}>
              SYNCING CUSTOM FOOD...
            </Text>
          </View>
        )
      ) : food ? (
        <CustomFoodForm
          key={`${food.id}:${food.updated_at}`}
          mode="edit"
          initialValues={food}
          submitLabel="Save Food"
          saveErrorFallback={SAVE_ERROR}
          onSubmit={(body) => updateCustomFood({ client: apiClient, path: { food_id: food.id }, body })}
          onCancel={goBack}
          onSuccess={goBack}
        />
      ) : null}
    </ScreenContainer>
  );
}
