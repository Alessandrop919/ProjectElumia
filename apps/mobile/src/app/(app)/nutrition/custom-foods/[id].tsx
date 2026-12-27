import type { CustomFoodResponse } from '@elumia/api-client';
import { listCustomFoods, updateCustomFood } from '@elumia/api-client';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { CustomFoodFormView, navigateBackToFoods } from '@/features/nutrition/CustomFoodFormView';
import { firstRouteParam } from '@/features/nutrition/formatting';
import { useTheme } from '@/features/theme/ThemeProvider';
import { apiClient } from '@/lib/api';
import { parseApiError } from '@/lib/api-error';
import { IconButton } from '@/ui/primitives/IconButton';
import { LoadError } from '@/ui/primitives/LoadError';
import { Skeleton, SkeletonGroup } from '@/ui/primitives/Skeleton';
import { Screen } from '@/ui/shell/Screen';
import { SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

const LOAD_ERROR = 'Unable to load custom food. Check your connection and try again.';
const NOT_FOUND_ERROR = 'Custom food not found.';
const SAVE_ERROR = 'Unable to save custom food. Check your connection and try again.';
const PAGE_LIMIT = 100;
const MAX_OFFSET = 500;

// First Light edit screen for private Custom Foods: US-0032 AC-7, AC-10, AC-11.
export default function EditCustomFoodScreen() {
  const router = useRouter();
  const { palette } = useTheme().firstLight;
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
    <Screen testID="custom-food-edit-screen">
      <View style={styles.header}>
        <IconButton
          testID="custom-food-back-button"
          icon="back"
          label="Back to foods"
          onPress={goBack}
        />
        <Text
          accessibilityRole="header"
          style={[TYPE_ROLES.heading, styles.title, { color: palette.ink }]}
        >
          Edit Custom Food
        </Text>
      </View>

      <LoadError testID="custom-food-edit-load-error" message={loadError} onRetry={retryLoad} />

      {loading && !food ? (
        loadError ? null : (
          <SkeletonGroup
            testID="custom-food-edit-loading"
            label="Loading custom food"
            style={styles.skeleton}
          >
            <Skeleton width="80%" height={20} />
            <Skeleton height={76} />
            <Skeleton height={76} />
            <Skeleton height={76} />
            <Skeleton height={76} />
          </SkeletonGroup>
        )
      ) : food ? (
        <CustomFoodFormView
          key={`${food.id}:${food.updated_at}`}
          initialValues={food}
          submitLabel="Save Food"
          saveErrorFallback={SAVE_ERROR}
          onSubmit={(body) =>
            updateCustomFood({
              client: apiClient,
              path: { food_id: food.id },
              body,
            })
          }
          onCancel={goBack}
          onSuccess={goBack}
        />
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
});
