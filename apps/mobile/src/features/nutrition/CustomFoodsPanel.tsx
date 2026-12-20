import type { CustomFoodListResponse, CustomFoodResponse } from '@elumia/api-client';
import { deleteCustomFood, listCustomFoods } from '@elumia/api-client';
import { type Href, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { ErrorBanner, parseApiError } from '@/components/ErrorBanner';
import { FormField } from '@/components/FormField';
import { ObservatoryCard } from '@/components/ObservatoryCard';
import { formatMacroSummary } from '@/features/nutrition/formatting';
import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES, TABULAR_NUMS } from '@/features/theme/tokens';
import { ConfirmModal } from '@/features/workouts/ConfirmModal';
import { apiClient } from '@/lib/api';

const LOAD_ERROR = 'Unable to load custom foods. Check your connection and try again.';
const DELETE_ERROR = 'Unable to delete custom food. Check your connection and try again.';
const PAGE_LIMIT = 100;
const SEARCH_DEBOUNCE_MS = 200;

export interface CustomFoodsPanelProps {
  testID?: string;
}

/** Searchable list and CRUD entry points for the user's private Custom Foods. */
export function CustomFoodsPanel({ testID = 'nutrition-panel-foods' }: CustomFoodsPanelProps) {
  const router = useRouter();
  const { colors } = useTheme();

  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [listData, setListData] = useState<CustomFoodListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [pendingDelete, setPendingDelete] = useState<CustomFoodResponse | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const requestRef = useRef(0);
  const deleteLockRef = useRef(false);

  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === appliedSearch) {
      return;
    }
    const timer = setTimeout(() => {
      setAppliedSearch(trimmed);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchInput, appliedSearch]);

  const loadFoods = useCallback(async (offset = 0, append = false) => {
    const request = ++requestRef.current;
    if (append) {
      setLoadingMore(true);
    }
    try {
      const result = await listCustomFoods({
        client: apiClient,
        query: {
          search: appliedSearch || undefined,
          limit: PAGE_LIMIT,
          offset,
        },
      });

      if (request !== requestRef.current || result.response?.status === 401) {
        return;
      }

      if (result.data) {
        const nextPage = result.data;
        setListData((prev) =>
          append && prev
            ? {
                ...nextPage,
                items: [...prev.items, ...nextPage.items],
              }
            : nextPage,
        );
        setLoadError(null);
      } else {
        setLoadError(parseApiError(result.error, LOAD_ERROR).message);
      }
    } catch (err) {
      if (request === requestRef.current) {
        setLoadError(parseApiError(err, LOAD_ERROR).message);
      }
    } finally {
      if (request === requestRef.current) {
        setLoading(false);
        setLoadingMore(false);
      }
    }
  }, [appliedSearch]);

  useFocusEffect(
    useCallback(() => {
      void Promise.resolve().then(() => loadFoods(0, false));
    }, [loadFoods]),
  );

  const retryLoad = () => {
    setLoadError(null);
    setLoading(true);
    void loadFoods(0, false);
  };

  const openNewFood = () => {
    router.push('/(app)/nutrition/custom-foods/new' as Href);
  };

  const handleConfirmDelete = async () => {
    const target = pendingDelete;
    setPendingDelete(null);
    if (!target || deleteLockRef.current) {
      return;
    }

    deleteLockRef.current = true;
    setDeletingId(target.id);
    setDeleteError(null);

    try {
      const result = await deleteCustomFood({
        client: apiClient,
        path: { food_id: target.id },
      });

      if (result.response?.status === 401) {
        return;
      }

      if (result.response?.ok) {
        setListData((prev) => {
          if (!prev) {
            return prev;
          }
          const items = prev.items.filter((item) => item.id !== target.id);
          return {
            ...prev,
            items,
            total: Math.max(0, prev.total - 1),
          };
        });
        return;
      }

      setDeleteError(parseApiError(result.error, DELETE_ERROR).message);
    } catch (err) {
      setDeleteError(parseApiError(err, DELETE_ERROR).message);
    } finally {
      deleteLockRef.current = false;
      setDeletingId(null);
    }
  };

  const items = listData?.items ?? [];

  return (
    <View testID={testID} style={styles.container}>
      <ObservatoryCard
        code="NUT.03 // CUSTOM FOODS"
        telemetry={listData ? `${listData.total} FOODS` : undefined}
        headerRight={
          <Button
            label="+ New Custom Food"
            variant="primary"
            size="sm"
            testID="custom-foods-new-button"
            onPress={openNewFood}
          />
        }
        testID="custom-foods-controls-card"
      >
        <FormField
          label="Search Foods"
          variant="terminal"
          placeholder="Search by name or brand..."
          value={searchInput}
          onChangeText={setSearchInput}
          returnKeyType="search"
          onSubmitEditing={() => {
            const trimmed = searchInput.trim();
            if (trimmed !== appliedSearch) {
              setAppliedSearch(trimmed);
            } else {
              void loadFoods(0, false);
            }
          }}
          testID="custom-foods-search-input"
        />
      </ObservatoryCard>

      <ErrorBanner
        message={loadError}
        onRetry={retryLoad}
        testID="custom-foods-load-error"
      />

      <ErrorBanner
        message={deleteError}
        onDismiss={() => setDeleteError(null)}
        testID="custom-foods-delete-error"
      />

      {loading && !listData ? (
        loadError ? null : (
          <View style={styles.loadingRow} testID="custom-foods-loading">
            <ActivityIndicator size="small" color={colors.brandAmber} />
            <Text style={[styles.hintText, { color: colors.inkSecondary }]}>
              SYNCING CUSTOM FOODS...
            </Text>
          </View>
        )
      ) : listData && items.length === 0 ? (
        <ObservatoryCard code="FOD.00 // EMPTY" testID="custom-foods-empty">
          <Text style={[styles.emptyTitle, { color: colors.inkPrimary }]}>
            {appliedSearch ? 'No matching custom foods' : 'No custom foods yet'}
          </Text>
          <Text style={[styles.hintText, { color: colors.inkSecondary }]}>
            {appliedSearch
              ? 'Try a different name or brand, or create a new custom food.'
              : 'Create private foods or save unknown barcodes to log them anytime.'}
          </Text>
          <Button
            label="+ New Custom Food"
            variant="secondary"
            size="sm"
            testID="custom-foods-empty-new-button"
            onPress={openNewFood}
          />
        </ObservatoryCard>
      ) : (
        <>
          {items.map((food) => {
            const isDeleting = deletingId === food.id;
            return (
              <ObservatoryCard
                key={food.id}
                code={food.brand ?? 'CUSTOM FOOD'}
                telemetry={food.barcode ?? 'NO BARCODE'}
                testID={`custom-food-card-${food.id}`}
              >
                <View style={styles.foodInfo}>
                  <Text
                    testID={`custom-food-name-${food.id}`}
                    style={[styles.foodName, { color: colors.inkPrimary }]}
                  >
                    {food.name}
                  </Text>
                  <Text
                    testID={`custom-food-macros-${food.id}`}
                    style={[styles.macroLine, { color: colors.inkSecondary }]}
                  >
                    {`${formatMacroSummary({
                      calories_kcal: food.calories_kcal_100g,
                      protein_g: food.protein_g_100g,
                      carbs_g: food.carbs_g_100g,
                      fat_g: food.fat_g_100g,
                    })} / 100g`}
                  </Text>
                </View>

                <View style={styles.cardActions}>
                  <Button
                    label="Edit"
                    variant="secondary"
                    size="sm"
                    disabled={deletingId !== null}
                    testID={`custom-food-edit-${food.id}`}
                    onPress={() =>
                      router.push(`/(app)/nutrition/custom-foods/${food.id}` as Href)
                    }
                    style={styles.actionButton}
                  />
                  <Button
                    label="Delete"
                    variant="danger"
                    size="sm"
                    loading={isDeleting}
                    disabled={deletingId !== null && !isDeleting}
                    testID={`custom-food-delete-${food.id}`}
                    onPress={() => setPendingDelete(food)}
                    style={styles.actionButton}
                  />
                </View>
              </ObservatoryCard>
            );
          })}

          {listData?.has_more ? (
            <Button
              label="Load More"
              variant="ghost"
              size="sm"
              loading={loadingMore}
              testID="custom-foods-load-more-button"
              onPress={() => void loadFoods(items.length, true)}
            />
          ) : null}
        </>
      )}

      <ConfirmModal
        visible={pendingDelete !== null}
        code="FOD.99 // DELETE CUSTOM FOOD"
        title={pendingDelete ? `Delete "${pendingDelete.name}"?` : ''}
        body="This removes the food from your Custom Foods list. Past diary entries and Saved Meals keep their recorded values."
        confirmLabel="Delete Food"
        cancelLabel="Cancel"
        testIDPrefix="custom-food-delete"
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 12,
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
  emptyTitle: {
    fontFamily: FONT_FAMILIES.sansSemiBold,
    fontSize: 16,
    lineHeight: 22,
  },
  foodInfo: {
    gap: 4,
  },
  foodName: {
    fontFamily: FONT_FAMILIES.sansSemiBold,
    fontSize: 16,
    lineHeight: 22,
  },
  macroLine: {
    fontFamily: FONT_FAMILIES.monoRegular,
    fontSize: 12,
    lineHeight: 17,
    ...TABULAR_NUMS,
  },
  cardActions: {
    flexDirection: 'row',
    gap: 10,
  },
  actionButton: {
    flex: 1,
  },
});
