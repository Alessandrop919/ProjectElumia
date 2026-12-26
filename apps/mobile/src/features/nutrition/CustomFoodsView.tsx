// First Light custom foods list: US-0032 AC-7, AC-10, AC-11.
import type { CustomFoodListResponse, CustomFoodResponse } from '@elumia/api-client';
import { deleteCustomFood, listCustomFoods } from '@elumia/api-client';
import { type Href, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { formatMacroSummary } from '@/features/nutrition/formatting';
import { useTheme } from '@/features/theme/ThemeProvider';
import { apiClient } from '@/lib/api';
import { parseApiError } from '@/lib/api-error';
import { Button } from '@/ui/primitives/Button';
import { Dialog } from '@/ui/primitives/Dialog';
import { EmptyState } from '@/ui/primitives/EmptyState';
import { LoadError } from '@/ui/primitives/LoadError';
import { Skeleton, SkeletonGroup } from '@/ui/primitives/Skeleton';
import { TextField } from '@/ui/primitives/TextField';
import { LINE_WIDTH, SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

const LOAD_ERROR = 'Unable to load custom foods. Check your connection and try again.';
const DELETE_ERROR = 'Unable to delete custom food. Check your connection and try again.';
const DELETE_MESSAGE =
  'This removes the food from your Custom Foods list. Past diary entries and Saved Meals keep their recorded values.';
const NEW_FOOD_HREF = '/(app)/nutrition/custom-foods/new' as Href;
const PAGE_LIMIT = 100;
const SEARCH_DEBOUNCE_MS = 200;

export interface CustomFoodsResult {
  data?: CustomFoodListResponse;
  error?: unknown;
  response?: { status?: number };
}

export interface CustomFoodsViewProps {
  testID?: string;
  /** Optional overrides so KitScreen can preview the view. `loadFoods` must be a stable function. */
  loadFoods?: (query: {
    search?: string;
    limit: number;
    offset: number;
  }) => Promise<CustomFoodsResult>;
  deleteFood?: (foodId: string) => Promise<{
    error?: unknown;
    response?: { ok?: boolean; status?: number };
  }>;
  onNavigate?: (href: Href) => void;
}

const defaultLoadFoods: NonNullable<CustomFoodsViewProps['loadFoods']> = (query) =>
  listCustomFoods({ client: apiClient, query });

const defaultDeleteFood: NonNullable<CustomFoodsViewProps['deleteFood']> = (foodId) =>
  deleteCustomFood({ client: apiClient, path: { food_id: foodId } });

function FoodRow({
  food,
  deletingId,
  onEdit,
  onDelete,
}: {
  food: CustomFoodResponse;
  deletingId: string | null;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { palette, derived } = useTheme().firstLight;
  const identity = [food.brand, food.barcode].filter(Boolean).join(' · ');
  const detail = [TYPE_ROLES.caption, styles.figures, { color: palette.inkSecondary }];

  return (
    <View
      testID={`custom-food-card-${food.id}`}
      style={[styles.food, { borderTopColor: derived.line }]}
    >
      <Text testID={`custom-food-name-${food.id}`} style={[TYPE_ROLES.body, { color: palette.ink }]}>
        {food.name}
      </Text>
      {identity ? <Text style={detail}>{identity}</Text> : null}
      <Text testID={`custom-food-macros-${food.id}`} style={detail}>
        {`${formatMacroSummary({
          calories_kcal: food.calories_kcal_100g,
          protein_g: food.protein_g_100g,
          carbs_g: food.carbs_g_100g,
          fat_g: food.fat_g_100g,
        })} / 100g`}
      </Text>
      <View style={styles.actions}>
        <Button
          testID={`custom-food-edit-${food.id}`}
          variant="secondary"
          size="sm"
          label="Edit"
          accessibilityLabel={`Edit ${food.name}`}
          disabled={deletingId !== null}
          onPress={onEdit}
        />
        <Button
          testID={`custom-food-delete-${food.id}`}
          variant="ghost"
          size="sm"
          label="Delete"
          accessibilityLabel={`Delete ${food.name}`}
          loading={deletingId === food.id}
          disabled={deletingId !== null && deletingId !== food.id}
          onPress={onDelete}
        />
      </View>
    </View>
  );
}

/** Searchable, paginated list of the user's private Custom Foods, with create, edit, and delete. */
export function CustomFoodsView({
  testID = 'nutrition-panel-foods',
  loadFoods: requestFoods = defaultLoadFoods,
  deleteFood = defaultDeleteFood,
  onNavigate,
}: CustomFoodsViewProps) {
  const router = useRouter();
  const { palette } = useTheme().firstLight;

  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  // The search the list answers, so that the next page never mixes two searches.
  const [list, setList] = useState<(CustomFoodListResponse & { search: string }) | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [pendingDelete, setPendingDelete] = useState<CustomFoodResponse | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<{
    food: CustomFoodResponse;
    message: string;
  } | null>(null);

  const requestRef = useRef(0);
  const deleteLockRef = useRef(false);

  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === appliedSearch) {
      return;
    }
    const timer = setTimeout(() => setAppliedSearch(trimmed), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchInput, appliedSearch]);

  const loadFoods = useCallback(
    async (offset = 0) => {
      const request = ++requestRef.current;
      setLoadingMore(offset > 0);
      try {
        const result = await requestFoods({
          search: appliedSearch || undefined,
          limit: PAGE_LIMIT,
          offset,
        });
        if (request !== requestRef.current || result.response?.status === 401) {
          return;
        }
        const page = result.data;
        if (page) {
          setList((prev) => ({
            ...page,
            items: offset > 0 && prev ? [...prev.items, ...page.items] : page.items,
            search: appliedSearch,
          }));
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
    },
    [appliedSearch, requestFoods],
  );

  useFocusEffect(
    useCallback(() => {
      void Promise.resolve().then(() => loadFoods());
    }, [loadFoods]),
  );

  const retryLoad = () => {
    setLoadError(null);
    setLoading(true);
    void loadFoods();
  };

  const submitSearch = () => {
    const trimmed = searchInput.trim();
    if (trimmed !== appliedSearch) {
      setAppliedSearch(trimmed);
    } else {
      void loadFoods();
    }
  };

  const navigate = (href: Href) => (onNavigate ? onNavigate(href) : router.push(href));

  const runDelete = async (food: CustomFoodResponse) => {
    if (deleteLockRef.current) {
      return;
    }
    deleteLockRef.current = true;
    setDeletingId(food.id);
    setDeleteError(null);

    try {
      const result = await deleteFood(food.id);
      if (result.response?.status === 401) {
        return;
      }
      // A 404 means the food is already gone.
      if (result.response?.ok || result.response?.status === 404) {
        setList((prev) =>
          prev
            ? {
                ...prev,
                items: prev.items.filter((item) => item.id !== food.id),
                total: Math.max(0, prev.total - 1),
              }
            : prev,
        );
        return;
      }
      setDeleteError({ food, message: parseApiError(result.error, DELETE_ERROR).message });
    } catch (err) {
      setDeleteError({ food, message: parseApiError(err, DELETE_ERROR).message });
    } finally {
      deleteLockRef.current = false;
      setDeletingId(null);
    }
  };

  const confirmDelete = () => {
    const food = pendingDelete;
    setPendingDelete(null);
    if (food) {
      void runDelete(food);
    }
  };

  const items = list?.items ?? [];

  return (
    <View testID={testID} style={styles.column}>
      <View testID="custom-foods-controls-card" style={styles.column}>
        <View style={styles.header}>
          <View style={styles.title}>
            <Text
              accessibilityRole="header"
              style={[TYPE_ROLES.heading, { color: palette.ink }]}
            >
              Custom foods
            </Text>
            {list ? (
              <Text
                testID="custom-foods-count"
                style={[TYPE_ROLES.caption, styles.figures, { color: palette.inkSecondary }]}
              >
                {`${list.total} ${list.total === 1 ? 'food' : 'foods'}`}
              </Text>
            ) : null}
          </View>
          <Button
            testID="custom-foods-new-button"
            size="sm"
            label="New custom food"
            onPress={() => navigate(NEW_FOOD_HREF)}
          />
        </View>
        <TextField
          testID="custom-foods-search-input"
          label="Search foods"
          placeholder="Search by name or brand..."
          value={searchInput}
          onChangeText={setSearchInput}
          returnKeyType="search"
          onSubmitEditing={submitSearch}
        />
      </View>

      <LoadError testID="custom-foods-load-error" message={loadError} onRetry={retryLoad} />
      <LoadError
        testID="custom-foods-delete-error"
        message={deleteError ? `"${deleteError.food.name}": ${deleteError.message}` : null}
        // Deleting loses data, so a retry asks for confirmation again.
        onRetry={() => setPendingDelete(deleteError?.food ?? null)}
      />

      {list ? (
        items.length === 0 && !list.has_more ? (
          <View style={styles.empty}>
            <EmptyState
              testID="custom-foods-empty"
              title={list.search ? 'No matching custom foods' : 'No custom foods yet'}
              description={
                list.search
                  ? 'Try a different name or brand, or create a new custom food.'
                  : 'Create private foods or save unknown barcodes to log them anytime.'
              }
            />
            <Button
              testID="custom-foods-empty-new-button"
              variant="secondary"
              label="Create custom food"
              onPress={() => navigate(NEW_FOOD_HREF)}
            />
          </View>
        ) : (
          <View>
            {items.map((food) => (
              <FoodRow
                key={food.id}
                food={food}
                deletingId={deletingId}
                onEdit={() => navigate(`/(app)/nutrition/custom-foods/${food.id}` as Href)}
                onDelete={() => setPendingDelete(food)}
              />
            ))}
          </View>
        )
      ) : loading && !loadError ? (
        <SkeletonGroup
          testID="custom-foods-loading"
          label="Loading custom foods"
          style={styles.column}
        >
          <Skeleton height={96} />
          <Skeleton height={96} />
          <Skeleton height={96} />
        </SkeletonGroup>
      ) : null}

      {list?.has_more && list.search === appliedSearch ? (
        <Button
          testID="custom-foods-load-more-button"
          variant="ghost"
          size="sm"
          label="Load more"
          loading={loadingMore}
          onPress={() => void loadFoods(items.length)}
        />
      ) : null}

      <Dialog
        testID="custom-food-delete"
        visible={pendingDelete !== null}
        title={pendingDelete ? `Delete "${pendingDelete.name}"?` : ''}
        message={DELETE_MESSAGE}
        cancelLabel="Cancel"
        confirmLabel="Delete Food"
        onCancel={() => setPendingDelete(null)}
        onConfirm={confirmDelete}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  column: {
    gap: SPACING.lg,
  },
  header: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: SPACING.md,
  },
  title: {
    flexGrow: 1,
    flexShrink: 1,
  },
  empty: {
    alignItems: 'center',
    gap: SPACING.lg,
  },
  food: {
    gap: SPACING.xs,
    paddingVertical: SPACING.md,
    borderTopWidth: LINE_WIDTH,
  },
  figures: {
    fontVariant: ['tabular-nums'],
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
    paddingTop: SPACING.xs,
  },
});
