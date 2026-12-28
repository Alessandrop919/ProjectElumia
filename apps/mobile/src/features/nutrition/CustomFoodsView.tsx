// First Light Foods list, library and custom: US-0032 AC-7, AC-10, AC-11; US-0040 AC-7, AC-9.
import type { LibraryFoodListResponse, LibraryFoodResponse } from '@elumia/api-client';
import { deleteCustomFood, listLibraryFoods, removeLibraryFood } from '@elumia/api-client';
import { type Href, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { FoodThumb } from '@/features/nutrition/FoodThumb';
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

const LOAD_ERROR = 'Unable to load foods. Check your connection and try again.';
const DELETE_ERROR = 'Unable to delete custom food. Check your connection and try again.';
const REMOVE_ERROR = 'Unable to remove food. Check your connection and try again.';
const DELETE_MESSAGE =
  'This removes the food from your Foods list. Past diary entries and Saved Meals keep their recorded values.';
const REMOVE_MESSAGE =
  'This removes the food from your Foods list only. Your diary and Saved Meals do not change.';
const PHOTO_CREDIT = 'Food photos and data: Open Food Facts, CC BY-SA.';
const NEW_FOOD_HREF = '/(app)/nutrition/custom-foods/new' as Href;
const PAGE_LIMIT = 100;
const SEARCH_DEBOUNCE_MS = 200;

export interface CustomFoodsResult {
  data?: LibraryFoodListResponse;
  error?: unknown;
  response?: { status?: number };
}

interface RemovalResult {
  error?: unknown;
  response?: { ok?: boolean; status?: number };
}

export interface CustomFoodsViewProps {
  testID?: string;
  /** Optional overrides so KitScreen can preview the view. `loadFoods` must be a stable function. */
  loadFoods?: (query: {
    search?: string;
    limit: number;
    offset: number;
  }) => Promise<CustomFoodsResult>;
  deleteFood?: (foodId: string) => Promise<RemovalResult>;
  removeFood?: (offCode: string) => Promise<RemovalResult>;
  onNavigate?: (href: Href) => void;
}

const defaultLoadFoods: NonNullable<CustomFoodsViewProps['loadFoods']> = (query) =>
  listLibraryFoods({ client: apiClient, query });

const defaultDeleteFood: NonNullable<CustomFoodsViewProps['deleteFood']> = (foodId) =>
  deleteCustomFood({ client: apiClient, path: { food_id: foodId } });

const defaultRemoveFood: NonNullable<CustomFoodsViewProps['removeFood']> = (offCode) =>
  removeLibraryFood({ client: apiClient, path: { off_code: offCode } });

// The API sets the custom food ID for custom foods and the code for library foods.
const foodKey = (food: LibraryFoodResponse) => food.custom_food_id ?? food.off_code ?? '';

function FoodRow({
  food,
  deletingId,
  onEdit,
  onDelete,
}: {
  food: LibraryFoodResponse;
  deletingId: string | null;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { palette, derived } = useTheme().firstLight;
  const id = foodKey(food);
  const custom = food.source_type === 'custom';
  const prefix = custom ? 'custom-food' : 'library-food';
  const identity = [food.brand, food.barcode].filter(Boolean).join(' · ');
  const detail = [TYPE_ROLES.caption, styles.figures, { color: palette.inkSecondary }];

  return (
    <View testID={`${prefix}-card-${id}`} style={[styles.food, { borderTopColor: derived.line }]}>
      <FoodThumb testID={`${prefix}-thumb-${id}`} uri={food.image_url} />
      <View style={styles.details}>
        <Text testID={`${prefix}-name-${id}`} style={[TYPE_ROLES.body, { color: palette.ink }]}>
          {food.food_name}
        </Text>
        {identity ? <Text style={detail}>{identity}</Text> : null}
        <Text testID={`${prefix}-macros-${id}`} style={detail}>
          {`${formatMacroSummary({
            calories_kcal: food.calories_kcal_100g,
            protein_g: food.protein_g_100g,
            carbs_g: food.carbs_g_100g,
            fat_g: food.fat_g_100g,
          })} / 100g`}
        </Text>
        <View style={styles.actions}>
          {custom ? (
            <Button
              testID={`custom-food-edit-${id}`}
              variant="secondary"
              size="sm"
              label="Edit"
              accessibilityLabel={`Edit ${food.food_name}`}
              disabled={deletingId !== null}
              onPress={onEdit}
            />
          ) : null}
          <Button
            testID={`${prefix}-${custom ? 'delete' : 'remove'}-${id}`}
            variant="ghost"
            size="sm"
            label={custom ? 'Delete' : 'Remove'}
            accessibilityLabel={`${custom ? 'Delete' : 'Remove'} ${food.food_name}`}
            loading={deletingId === id}
            disabled={deletingId !== null && deletingId !== id}
            onPress={onDelete}
          />
        </View>
      </View>
    </View>
  );
}

/** Searchable, paginated list of the user's library and Custom Foods, with create, edit, delete, and remove. */
export function CustomFoodsView({
  testID = 'nutrition-panel-foods',
  loadFoods: requestFoods = defaultLoadFoods,
  deleteFood = defaultDeleteFood,
  removeFood = defaultRemoveFood,
  onNavigate,
}: CustomFoodsViewProps) {
  const router = useRouter();
  const { palette } = useTheme().firstLight;

  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  // The search the list answers, so that the next page never mixes two searches.
  const [list, setList] = useState<(LibraryFoodListResponse & { search: string }) | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [pendingDelete, setPendingDelete] = useState<LibraryFoodResponse | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<{
    food: LibraryFoodResponse;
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

  /** Deletes a custom food, or removes a library food from the user's list. */
  const runDelete = async (food: LibraryFoodResponse) => {
    if (deleteLockRef.current) {
      return;
    }
    deleteLockRef.current = true;
    const id = foodKey(food);
    const custom = food.source_type === 'custom';
    const fallback = custom ? DELETE_ERROR : REMOVE_ERROR;
    setDeletingId(id);
    setDeleteError(null);

    try {
      const result = await (custom ? deleteFood : removeFood)(id);
      if (result.response?.status === 401) {
        return;
      }
      // A 404 means the food is already gone.
      if (result.response?.ok || result.response?.status === 404) {
        setList((prev) =>
          prev
            ? {
                ...prev,
                items: prev.items.filter((item) => foodKey(item) !== id),
                total: Math.max(0, prev.total - 1),
              }
            : prev,
        );
        return;
      }
      setDeleteError({ food, message: parseApiError(result.error, fallback).message });
    } catch (err) {
      setDeleteError({ food, message: parseApiError(err, fallback).message });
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
  const pendingLibrary = pendingDelete?.source_type === 'open_food_facts';

  return (
    <View testID={testID} style={styles.column}>
      <View testID="custom-foods-controls-card" style={styles.column}>
        <View style={styles.header}>
          <View style={styles.title}>
            <Text
              accessibilityRole="header"
              style={[TYPE_ROLES.heading, { color: palette.ink }]}
            >
              Your foods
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
        message={deleteError ? `"${deleteError.food.food_name}": ${deleteError.message}` : null}
        // Deleting loses data, so a retry asks for confirmation again.
        onRetry={() => setPendingDelete(deleteError?.food ?? null)}
      />

      {list ? (
        items.length === 0 && !list.has_more ? (
          <View style={styles.empty}>
            <EmptyState
              testID="custom-foods-empty"
              title={list.search ? 'No matching foods' : 'No foods yet'}
              description={
                list.search
                  ? 'Try a different name or brand, or create a new custom food.'
                  : 'Foods you scan, log, or create appear here.'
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
                key={foodKey(food)}
                food={food}
                deletingId={deletingId}
                onEdit={() => navigate(`/(app)/nutrition/custom-foods/${foodKey(food)}` as Href)}
                onDelete={() => setPendingDelete(food)}
              />
            ))}
          </View>
        )
      ) : loading && !loadError ? (
        <SkeletonGroup
          testID="custom-foods-loading"
          label="Loading foods"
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

      {items.some((food) => food.source_type === 'open_food_facts') ? (
        <Text
          testID="custom-foods-photo-credit"
          style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}
        >
          {PHOTO_CREDIT}
        </Text>
      ) : null}

      <Dialog
        testID={pendingLibrary ? 'library-food-remove' : 'custom-food-delete'}
        visible={pendingDelete !== null}
        title={
          pendingDelete
            ? `${pendingLibrary ? 'Remove' : 'Delete'} "${pendingDelete.food_name}"?`
            : ''
        }
        message={pendingLibrary ? REMOVE_MESSAGE : DELETE_MESSAGE}
        cancelLabel="Cancel"
        confirmLabel={pendingLibrary ? 'Remove Food' : 'Delete Food'}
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
    flexDirection: 'row',
    gap: SPACING.md,
    paddingVertical: SPACING.md,
    borderTopWidth: LINE_WIDTH,
  },
  details: {
    flex: 1,
    gap: SPACING.xs,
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
