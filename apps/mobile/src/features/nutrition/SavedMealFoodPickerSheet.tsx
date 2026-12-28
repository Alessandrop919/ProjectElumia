// First Light sheet for adding a listed food or Open Food Facts item to a saved meal: US-0032 AC-8, AC-10, AC-11; US-0040 AC-7, AC-9.
import type { FoodCandidateResponse, LibraryFoodResponse } from '@elumia/api-client';
import { listLibraryFoods, searchOpenFoodFacts } from '@elumia/api-client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import {
  CandidateRow,
  ListSkeleton,
  OFF_MIN_QUERY_LENGTH,
} from '@/features/nutrition/FoodLookupSections';
import { useTheme } from '@/features/theme/ThemeProvider';
import { apiClient } from '@/lib/api';
import { parseApiError } from '@/lib/api-error';
import { BottomSheet } from '@/ui/primitives/BottomSheet';
import { EmptyState } from '@/ui/primitives/EmptyState';
import { IconButton } from '@/ui/primitives/IconButton';
import { LoadError } from '@/ui/primitives/LoadError';
import { TextField } from '@/ui/primitives/TextField';
import { LINE_WIDTH, SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

// shortcut: only the first 100 foods of the user's list are shown; add paging if search stops being enough.
const CUSTOM_PAGE_LIMIT = 100;
const OFF_SEARCH_LIMIT = 20;
const SEARCH_DEBOUNCE_MS = 300;

const CUSTOM_LOAD_ERROR = 'Unable to load foods. Check your connection and try again.';
const OFF_SEARCH_ERROR =
  'Open Food Facts is temporarily unavailable. Your foods remain available above.';

interface PickerResult<Item> {
  data?: { items: Item[] };
  error?: unknown;
  response?: { status?: number };
}

export interface SavedMealFoodPickerSheetProps {
  visible: boolean;
  onClose: () => void;
  onSelectFood: (candidate: FoodCandidateResponse) => void;
  /** Optional loader override so KitScreen can preview without network calls. Keep it stable. */
  loadCustom?: (query: string) => Promise<PickerResult<LibraryFoodResponse>>;
  /** Optional search override so KitScreen can preview without network calls. Keep it stable. */
  searchOff?: (query: string) => Promise<PickerResult<FoodCandidateResponse>>;
}

const defaultLoadCustom = (query: string): Promise<PickerResult<LibraryFoodResponse>> =>
  listLibraryFoods({
    client: apiClient,
    query: { search: query || undefined, limit: CUSTOM_PAGE_LIMIT, offset: 0 },
  });

const defaultSearchOff = (query: string): Promise<PickerResult<FoodCandidateResponse>> =>
  searchOpenFoodFacts({ client: apiClient, query: { q: query, limit: OFF_SEARCH_LIMIT } });

/** Bottom sheet that searches the user's foods and Open Food Facts independently and picks one item. */
export function SavedMealFoodPickerSheet({
  visible,
  onClose,
  onSelectFood,
  loadCustom = defaultLoadCustom,
  searchOff = defaultSearchOff,
}: SavedMealFoodPickerSheetProps) {
  const { palette, derived } = useTheme().firstLight;

  const [searchInput, setSearchInput] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');

  const [customItems, setCustomItems] = useState<LibraryFoodResponse[]>([]);
  const [customLoading, setCustomLoading] = useState(true);
  const [customError, setCustomError] = useState<string | null>(null);

  const [offItems, setOffItems] = useState<FoodCandidateResponse[]>([]);
  const [offLoading, setOffLoading] = useState(false);
  const [offError, setOffError] = useState<string | null>(null);

  const customRequestRef = useRef(0);
  const offRequestRef = useRef(0);

  const loadCustomFoods = useCallback(
    async (query: string) => {
      const request = ++customRequestRef.current;
      setCustomLoading(true);
      try {
        const result = await loadCustom(query);

        if (request !== customRequestRef.current || result.response?.status === 401) {
          return;
        }

        if (result.data) {
          setCustomItems(result.data.items);
          setCustomError(null);
        } else {
          setCustomError(parseApiError(result.error, CUSTOM_LOAD_ERROR).message);
        }
      } catch (err) {
        if (request === customRequestRef.current) {
          setCustomError(parseApiError(err, CUSTOM_LOAD_ERROR).message);
        }
      } finally {
        if (request === customRequestRef.current) {
          setCustomLoading(false);
        }
      }
    },
    [loadCustom],
  );

  const loadOpenFoodFacts = useCallback(
    async (query: string) => {
      const request = ++offRequestRef.current;
      setOffError(null);
      if (query.length < OFF_MIN_QUERY_LENGTH) {
        setOffItems([]);
        setOffLoading(false);
        return;
      }

      setOffLoading(true);
      try {
        const result = await searchOff(query);

        if (request !== offRequestRef.current || result.response?.status === 401) {
          return;
        }

        if (result.data) {
          setOffItems(result.data.items);
        } else {
          setOffItems([]);
          setOffError(parseApiError(result.error, OFF_SEARCH_ERROR).message);
        }
      } catch (err) {
        if (request === offRequestRef.current) {
          setOffItems([]);
          setOffError(parseApiError(err, OFF_SEARCH_ERROR).message);
        }
      } finally {
        if (request === offRequestRef.current) {
          setOffLoading(false);
        }
      }
    },
    [searchOff],
  );

  useEffect(() => {
    if (!visible) {
      return;
    }
    void Promise.resolve().then(() => loadCustomFoods(appliedQuery));
  }, [visible, appliedQuery, loadCustomFoods]);

  useEffect(() => {
    if (!visible) {
      return;
    }
    const trimmed = searchInput.trim();
    if (trimmed === appliedQuery) {
      return;
    }
    const timer = setTimeout(() => {
      setAppliedQuery(trimmed);
      void loadOpenFoodFacts(trimmed);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [visible, searchInput, appliedQuery, loadOpenFoodFacts]);

  const handleSubmitSearch = () => {
    const trimmed = searchInput.trim();
    if (trimmed !== appliedQuery) {
      // The effect above reloads the user's foods for the new query.
      setAppliedQuery(trimmed);
    } else {
      void loadCustomFoods(trimmed);
    }
    void loadOpenFoodFacts(trimmed);
  };

  const handleSelect = (candidate: FoodCandidateResponse) => {
    onSelectFood(candidate);
    onClose();
  };

  const offReady = appliedQuery.length >= OFF_MIN_QUERY_LENGTH;
  // Search returns library matches first: a food listed above is not repeated (US-0040 AC-5).
  const listedCodes = new Set(customItems.map((food) => food.off_code).filter(Boolean));
  const otherOffItems = offItems.filter((item) => !listedCodes.has(item.off_code));

  return (
    <BottomSheet
      testID="saved-meal-food-picker-modal"
      visible={visible}
      label="Add food"
      onClose={onClose}
    >
      <View style={styles.titleRow}>
        <Text
          accessibilityRole="header"
          style={[TYPE_ROLES.heading, styles.title, { color: palette.ink }]}
        >
          Add food
        </Text>
        <IconButton
          testID="saved-meal-picker-close-button"
          icon="close"
          label="Close food picker"
          onPress={onClose}
        />
      </View>

      <TextField
        testID="saved-meal-picker-search-input"
        label="Search foods"
        placeholder="Search your foods or Open Food Facts..."
        value={searchInput}
        onChangeText={setSearchInput}
        clearable
        returnKeyType="search"
        onSubmitEditing={handleSubmitSearch}
      />

      <View style={styles.section}>
        <Text accessibilityRole="header" style={[TYPE_ROLES.heading, { color: palette.ink }]}>
          Your foods
        </Text>
        <LoadError
          testID="saved-meal-picker-custom-error"
          message={customError}
          onRetry={() => void loadCustomFoods(appliedQuery)}
        />
        {customLoading && customItems.length === 0 ? (
          <ListSkeleton testID="saved-meal-picker-custom-loading" label="Loading foods" />
        ) : customItems.length > 0 ? (
          <View style={[styles.list, { borderColor: derived.line }]}>
            {customItems.map((food, index) => {
              // The API sets the custom food ID for custom foods and the code for library foods.
              const kind = food.source_type === 'custom' ? 'custom' : 'library';
              const id = food.custom_food_id ?? food.off_code;
              return (
                <CandidateRow
                  key={id}
                  candidate={food}
                  index={index}
                  verb="Add"
                  testID={`saved-meal-picker-${kind}-item-${id}`}
                  badgeTestID={`saved-meal-picker-${kind}-badge-${id}`}
                  onPress={() => handleSelect(food)}
                />
              );
            })}
          </View>
        ) : !customError ? (
          <EmptyState
            testID="saved-meal-picker-custom-empty"
            title={appliedQuery ? 'No matching foods' : 'No foods yet'}
            description={
              appliedQuery
                ? `No foods matching "${appliedQuery}".`
                : 'Foods you scan, log, or create appear here.'
            }
          />
        ) : null}
      </View>

      <View style={styles.section}>
        <Text accessibilityRole="header" style={[TYPE_ROLES.heading, { color: palette.ink }]}>
          Open Food Facts
        </Text>
        <LoadError
          testID="saved-meal-picker-off-error"
          message={offError}
          onRetry={() => void loadOpenFoodFacts(appliedQuery)}
        />
        {!offReady ? (
          <Text style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}>
            {`Enter at least ${OFF_MIN_QUERY_LENGTH} characters to search Open Food Facts.`}
          </Text>
        ) : offLoading ? (
          <ListSkeleton testID="saved-meal-picker-off-loading" label="Searching Open Food Facts" />
        ) : otherOffItems.length > 0 ? (
          <View style={[styles.list, { borderColor: derived.line }]}>
            {otherOffItems.map((item, index) => (
              <CandidateRow
                key={item.off_code ?? index}
                candidate={item}
                index={index}
                verb="Add"
                testID={`saved-meal-picker-off-item-${item.off_code ?? index}`}
                badgeTestID={`saved-meal-picker-off-badge-${item.off_code ?? index}`}
                onPress={() => handleSelect(item)}
              />
            ))}
          </View>
        ) : !offError ? (
          <EmptyState
            testID="saved-meal-picker-off-empty"
            title={offItems.length > 0 ? 'No other matches' : 'No Open Food Facts matches'}
            description={
              offItems.length > 0
                ? `No other Open Food Facts matches for "${appliedQuery}".`
                : `No Open Food Facts matches for "${appliedQuery}".`
            }
          />
        ) : null}
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  title: {
    flex: 1,
  },
  section: {
    gap: SPACING.md,
  },
  list: {
    borderTopWidth: LINE_WIDTH,
    borderBottomWidth: LINE_WIDTH,
  },
});
