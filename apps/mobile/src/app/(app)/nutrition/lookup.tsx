// First Light food search & barcode lookup screen: US-0032 AC-5, AC-10, AC-11.
import type {
  BarcodeLookupResponse,
  CustomFoodResponse,
  FoodCandidateResponse,
} from '@elumia/api-client';
import { listCustomFoods, lookupFoodByBarcode, searchOpenFoodFacts } from '@elumia/api-client';
import { type Href, useFocusEffect, useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { notifyDiaryChanged } from '@/features/nutrition/diary-changes';

import {
  FoodLookupSections,
  OFF_MIN_QUERY_LENGTH,
} from '@/features/nutrition/FoodLookupSections';
import {
  firstRouteParam,
  getLocalIsoDate,
  isMealSlot,
  isValidIsoDate,
  MEAL_SLOT_LABELS,
  type MealSlot,
} from '@/features/nutrition/formatting';
import { LogFoodSheet } from '@/features/nutrition/LogFoodSheet';
import { useTheme } from '@/features/theme/ThemeProvider';
import { apiClient } from '@/lib/api';
import { parseApiError } from '@/lib/api-error';
import { IconButton } from '@/ui/primitives/IconButton';
import { Screen } from '@/ui/shell/Screen';
import { SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

const CUSTOM_PAGE_LIMIT = 100;
const OFF_SEARCH_LIMIT = 20;
const SEARCH_DEBOUNCE_MS = 350;
const BARCODE_RE = /^(?:\d{8}|\d{12}|\d{13}|\d{14})$/;

const CUSTOM_LOAD_ERROR = 'Unable to load custom foods. Check your connection and try again.';
const OFF_SEARCH_ERROR =
  'Open Food Facts is temporarily unavailable. Your Custom Foods remain available above.';
const BARCODE_LOOKUP_ERROR = 'Unable to look up barcode. Check your connection and try again.';

function buildNewCustomFoodHref({
  barcode,
  name,
  brand,
  returnTo,
}: {
  barcode?: string;
  name?: string | null;
  brand?: string | null;
  returnTo: string;
}): Href {
  const query = new URLSearchParams();
  if (barcode?.trim()) {
    query.set('barcode', barcode.trim());
  }
  if (name?.trim()) {
    query.set('name', name.trim());
  }
  if (brand?.trim()) {
    query.set('brand', brand.trim());
  }
  query.set('return_to', returnTo);
  return `/(app)/nutrition/custom-foods/new?${query.toString()}` as Href;
}

export default function FoodLookupScreen() {
  const router = useRouter();
  const navigation = useNavigation();
  const { palette } = useTheme().firstLight;
  const params = useLocalSearchParams<{ date?: string | string[]; slot?: string | string[] }>();

  const rawDate = firstRouteParam(params.date).trim();
  const rawSlot = firstRouteParam(params.slot).trim();
  const targetDate = isValidIsoDate(rawDate) ? rawDate : getLocalIsoDate();
  const targetSlot: MealSlot = isMealSlot(rawSlot) ? rawSlot : 'breakfast';
  const lookupReturnUrl = `/(app)/nutrition/lookup?date=${targetDate}&slot=${targetSlot}`;
  const diaryHref = `/(app)/nutrition?view=diary&date=${targetDate}` as Href;
  const mealHref = `/(app)/nutrition/meal?date=${targetDate}&slot=${targetSlot}` as Href;

  const [searchInput, setSearchInput] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');

  const [customItems, setCustomItems] = useState<CustomFoodResponse[]>([]);
  const [customTotal, setCustomTotal] = useState<number | null>(null);
  const [customHasMore, setCustomHasMore] = useState(false);
  const [customLoading, setCustomLoading] = useState(true);
  const [customLoadingMore, setCustomLoadingMore] = useState(false);
  const [customError, setCustomError] = useState<string | null>(null);

  const [offItems, setOffItems] = useState<FoodCandidateResponse[]>([]);
  const [offLoading, setOffLoading] = useState(false);
  const [offError, setOffError] = useState<string | null>(null);

  const [barcodeOpen, setBarcodeOpen] = useState(false);
  const [barcodeInput, setBarcodeInput] = useState('');
  const [barcodeInputError, setBarcodeInputError] = useState<string | null>(null);
  const [barcodeLoading, setBarcodeLoading] = useState(false);
  const [barcodeLookupError, setBarcodeLookupError] = useState<string | null>(null);
  const [barcodeNotFound, setBarcodeNotFound] = useState<BarcodeLookupResponse | null>(null);

  const [selectedFood, setSelectedFood] = useState<FoodCandidateResponse | null>(null);

  const customRequestRef = useRef(0);
  const offRequestRef = useRef(0);
  const barcodeRequestRef = useRef(0);

  const loadOpenFoodFacts = useCallback(async (query: string) => {
    const request = ++offRequestRef.current;
    if (query.length < OFF_MIN_QUERY_LENGTH) {
      setOffItems([]);
      setOffError(null);
      setOffLoading(false);
      return;
    }

    setOffLoading(true);
    setOffError(null);

    try {
      const result = await searchOpenFoodFacts({
        client: apiClient,
        query: { q: query, limit: OFF_SEARCH_LIMIT },
      });

      if (request !== offRequestRef.current || result.response?.status === 401) {
        return;
      }

      if (result.data) {
        setOffItems(result.data.items);
        setOffError(null);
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
  }, []);

  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === appliedQuery) {
      return;
    }
    const timer = setTimeout(() => {
      setAppliedQuery(trimmed);
      void loadOpenFoodFacts(trimmed);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchInput, appliedQuery, loadOpenFoodFacts]);

  const loadCustomFoods = useCallback(
    async (query: string, offset = 0, append = false) => {
      const request = ++customRequestRef.current;
      if (append) {
        setCustomLoadingMore(true);
      } else {
        setCustomLoading(true);
      }

      try {
        const result = await listCustomFoods({
          client: apiClient,
          query: {
            search: query || undefined,
            limit: CUSTOM_PAGE_LIMIT,
            offset,
          },
        });

        if (request !== customRequestRef.current || result.response?.status === 401) {
          return;
        }

        if (result.data) {
          const page = result.data;
          setCustomItems((prev) => (append ? [...prev, ...page.items] : page.items));
          setCustomTotal(page.total);
          setCustomHasMore(page.has_more);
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
          setCustomLoadingMore(false);
        }
      }
    },
    [],
  );

  useFocusEffect(
    useCallback(() => {
      void Promise.resolve().then(() => loadCustomFoods(appliedQuery, 0, false));
    }, [appliedQuery, loadCustomFoods]),
  );

  const handleSearchSubmit = () => {
    const trimmed = searchInput.trim();
    if (trimmed !== appliedQuery) {
      setAppliedQuery(trimmed);
      void loadOpenFoodFacts(trimmed);
      return;
    }
    void loadCustomFoods(trimmed, 0, false);
    if (trimmed.length >= OFF_MIN_QUERY_LENGTH) {
      void loadOpenFoodFacts(trimmed);
    }
  };

  const handleBarcodeLookup = async () => {
    const trimmed = barcodeInput.trim();
    if (!BARCODE_RE.test(trimmed)) {
      setBarcodeInputError('Enter an 8, 12, 13, or 14-digit EAN/UPC barcode.');
      setBarcodeLookupError(null);
      setBarcodeNotFound(null);
      return;
    }

    const request = ++barcodeRequestRef.current;
    setBarcodeInputError(null);
    setBarcodeLookupError(null);
    setBarcodeNotFound(null);
    setBarcodeLoading(true);

    try {
      const result = await lookupFoodByBarcode({
        client: apiClient,
        path: { barcode: trimmed },
      });

      if (request !== barcodeRequestRef.current || result.response?.status === 401) {
        return;
      }

      if (result.data) {
        if (result.data.found && result.data.food) {
          setSelectedFood(result.data.food);
        } else {
          setBarcodeNotFound(result.data);
        }
      } else {
        setBarcodeLookupError(parseApiError(result.error, BARCODE_LOOKUP_ERROR).message);
      }
    } catch (err) {
      if (request === barcodeRequestRef.current) {
        setBarcodeLookupError(parseApiError(err, BARCODE_LOOKUP_ERROR).message);
      }
    } finally {
      if (request === barcodeRequestRef.current) {
        setBarcodeLoading(false);
      }
    }
  };

  const hasNutritionStackHistory = () => {
    const stack = navigation.getState?.();
    if (stack) {
      return stack.index > 0;
    }
    return typeof router.canGoBack === 'function' ? router.canGoBack() : false;
  };

  const goBack = () => {
    if (hasNutritionStackHistory()) {
      router.back();
    } else {
      router.replace(diaryHref);
    }
  };

  const returnAfterLog = () => {
    notifyDiaryChanged();
    if (!hasNutritionStackHistory()) {
      router.replace(mealHref);
      return;
    }

    const stack = navigation.getState?.();
    if (stack && stack.index > 0) {
      for (let i = stack.index - 1; i >= 0; i -= 1) {
        const route = stack.routes[i];
        if (route?.name === 'meal') {
          const distance = stack.index - i;
          if (distance === 1) {
            router.back();
          } else if (typeof router.dismiss === 'function') {
            router.dismiss(distance);
          } else if (typeof router.dismissTo === 'function') {
            const routeParams = route.params as { from?: string } | undefined;
            const originMealHref =
              routeParams?.from === 'home' ? `${mealHref}&from=home` : mealHref;
            router.dismissTo(originMealHref as Href);
          } else {
            router.back();
          }
          return;
        }
        if (route?.name === 'index') {
          const distance = stack.index - i;
          if (typeof router.dismissTo === 'function') {
            router.dismissTo(diaryHref);
          } else if (distance > 1 && typeof router.dismiss === 'function') {
            router.dismiss(distance);
          } else {
            router.back();
          }
          return;
        }
      }
      router.replace(mealHref);
      return;
    }

    if (typeof router.dismissTo === 'function') {
      router.dismissTo(diaryHref);
    } else {
      router.back();
    }
  };

  return (
    <Screen testID="nutrition-lookup-screen">
      <View style={styles.header}>
        <IconButton
          testID="lookup-back-button"
          icon="back"
          label="Back to nutrition diary"
          onPress={goBack}
        />
        <View style={styles.titleBlock}>
          <Text accessibilityRole="header" style={[TYPE_ROLES.heading, { color: palette.ink }]}>
            Add food
          </Text>
          <Text
            testID="lookup-target-tag"
            style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}
          >
            {`${MEAL_SLOT_LABELS[targetSlot]} · ${targetDate}`}
          </Text>
        </View>
      </View>

      <FoodLookupSections
        searchQuery={searchInput}
        appliedQuery={appliedQuery}
        onSearchChange={setSearchInput}
        onSearchSubmit={handleSearchSubmit}
        onScanBarcode={() =>
          router.push(`/(app)/nutrition/scanner?date=${targetDate}&slot=${targetSlot}` as Href)
        }
        onNewCustomFood={() => router.push(buildNewCustomFoodHref({ returnTo: lookupReturnUrl }))}
        barcodeOpen={barcodeOpen}
        onToggleBarcode={() => setBarcodeOpen((prev) => !prev)}
        barcodeInput={barcodeInput}
        onBarcodeInputChange={(text) => {
          setBarcodeInput(text);
          if (barcodeInputError) {
            setBarcodeInputError(null);
          }
        }}
        barcodeInputError={barcodeInputError}
        barcodeLoading={barcodeLoading}
        barcodeLookupError={barcodeLookupError}
        onSubmitBarcode={() => void handleBarcodeLookup()}
        barcodeNotFound={barcodeNotFound}
        onCreateCustomFoodFromBarcode={(notFound) =>
          router.push(
            buildNewCustomFoodHref({
              barcode: notFound.barcode,
              name: notFound.prefill_name,
              brand: notFound.prefill_brand,
              returnTo: lookupReturnUrl,
            }),
          )
        }
        onDismissBarcodeNotFound={() => setBarcodeNotFound(null)}
        customFoods={customItems}
        customTotal={customTotal}
        customHasMore={customHasMore}
        customLoading={customLoading}
        customLoadingMore={customLoadingMore}
        customError={customError}
        onRetryCustomFoods={() => void loadCustomFoods(appliedQuery, 0, false)}
        onLoadMoreCustomFoods={() => void loadCustomFoods(appliedQuery, customItems.length, true)}
        offItems={offItems}
        offLoading={offLoading}
        offError={offError}
        onRetryOff={() => void loadOpenFoodFacts(appliedQuery)}
        onSelectFood={(food) => setSelectedFood(food)}
      />

      <LogFoodSheet
        visible={Boolean(selectedFood)}
        food={selectedFood}
        entryDate={targetDate}
        initialSlot={targetSlot}
        onClose={() => setSelectedFood(null)}
        onLogged={() => {
          setSelectedFood(null);
          returnAfterLog();
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  titleBlock: {
    flex: 1,
    flexShrink: 1,
    gap: SPACING.xs,
  },
});
