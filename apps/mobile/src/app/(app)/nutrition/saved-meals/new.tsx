import { createSavedMeal, createSavedMealFromSlot, getNutritionDiaryDay } from '@elumia/api-client';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { ErrorBanner, parseApiError } from '@/components/ErrorBanner';
import { ScreenContainer } from '@/components/ScreenContainer';
import { firstRouteParam } from '@/features/nutrition/CustomFoodForm';
import {
  isMealSlot,
  isValidIsoDate,
  MEAL_SLOT_LABELS,
  type MealSlot,
} from '@/features/nutrition/formatting';
import {
  MAX_SAVED_MEAL_ITEMS,
  navigateBackToSavedMeals,
  SavedMealEditor,
  type SavedMealItemDraft,
  savedMealItemFromDiaryEntry,
  savedMealScreenHeaderStyles,
  type SavedMealSubmitPayload,
  useSavedMealDiscardGuard,
} from '@/features/nutrition/SavedMealEditor';
import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES, TABULAR_NUMS } from '@/features/theme/tokens';
import { apiClient } from '@/lib/api';

const LOAD_ERROR = 'Unable to load diary slot entries. Check your connection and try again.';
const SAVE_ERROR = 'Unable to create saved meal. Check your connection and try again.';
const INVALID_PARAMS_ERROR = 'Invalid diary slot parameters.';

export default function NewSavedMealScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const params = useLocalSearchParams<{
    from_date?: string | string[];
    from_slot?: string | string[];
  }>();

  const fromDate = firstRouteParam(params.from_date).trim();
  const rawSlot = firstRouteParam(params.from_slot).trim();
  const hasFromParams = Boolean(fromDate || rawSlot);
  const validFromParams = isValidIsoDate(fromDate) && isMealSlot(rawSlot);
  const fromSlot: MealSlot | null = isMealSlot(rawSlot) ? rawSlot : null;

  const [capturedItems, setCapturedItems] = useState<SavedMealItemDraft[] | null>(
    hasFromParams ? null : [],
  );
  const [loading, setLoading] = useState(validFromParams);
  const [loadError, setLoadError] = useState<string | null>(
    hasFromParams && !validFromParams ? INVALID_PARAMS_ERROR : null,
  );
  const [dirty, setDirty] = useState(false);

  const loadSlotEntries = useCallback(
    async (isCancelled: () => boolean = () => false) => {
      if (!validFromParams || !fromSlot) {
        return;
      }

      try {
        const result = await getNutritionDiaryDay({
          client: apiClient,
          query: { date: fromDate },
        });

        if (isCancelled() || result.response?.status === 401) {
          return;
        }

        if (result.data) {
          const matchedSlot = result.data.slots.find((slot) => slot.meal_slot === fromSlot);
          const entries = matchedSlot?.entries ?? [];
          setCapturedItems(entries.map(savedMealItemFromDiaryEntry));
          setLoadError(null);
        } else {
          setLoadError(parseApiError(result.error, LOAD_ERROR).message);
        }
      } catch (err) {
        if (!isCancelled()) {
          setLoadError(parseApiError(err, LOAD_ERROR).message);
        }
      } finally {
        if (!isCancelled()) {
          setLoading(false);
        }
      }
    },
    [fromDate, fromSlot, validFromParams],
  );

  useEffect(() => {
    if (!validFromParams) {
      return;
    }
    let cancelled = false;
    void Promise.resolve().then(() => loadSlotEntries(() => cancelled));
    return () => {
      cancelled = true;
    };
  }, [loadSlotEntries, validFromParams]);

  const retryLoad = () => {
    setLoadError(null);
    setLoading(true);
    void loadSlotEntries();
  };

  const goBack = useCallback(() => navigateBackToSavedMeals(router), [router]);

  const { requestLeave, discardModal } = useSavedMealDiscardGuard({
    dirty,
    busy: false,
    onDiscard: goBack,
  });

  const handleSubmit = async (payload: SavedMealSubmitPayload) => {
    if (
      validFromParams &&
      fromSlot &&
      capturedItems !== null &&
      capturedItems.length > 0 &&
      capturedItems.length <= MAX_SAVED_MEAL_ITEMS &&
      payload.itemsUnchangedFromInitial
    ) {
      return createSavedMealFromSlot({
        client: apiClient,
        body: {
          name: payload.name,
          entry_date: fromDate,
          meal_slot: fromSlot,
        },
      });
    }

    return createSavedMeal({
      client: apiClient,
      body: {
        name: payload.name,
        items: payload.items,
      },
    });
  };

  return (
    <ScreenContainer centered={false} testID="saved-meal-new-screen">
      {discardModal}

      <View style={savedMealScreenHeaderStyles.header}>
        <Button
          label="← Back"
          variant="ghost"
          size="sm"
          testID="saved-meal-back-button"
          onPress={requestLeave}
        />
        <View style={savedMealScreenHeaderStyles.titleBlock}>
          <Text style={[savedMealScreenHeaderStyles.kicker, { color: colors.inkMuted }]}>
            {validFromParams ? 'NUTRITION // CAPTURE SLOT' : 'NUTRITION // SAVED MEALS'}
          </Text>
          <Text
            accessibilityRole="header"
            style={[savedMealScreenHeaderStyles.title, { color: colors.inkPrimary }]}
          >
            {validFromParams ? 'Save Slot as Meal' : 'New Saved Meal'}
          </Text>
        </View>
      </View>

      {loadError ? (
        <ErrorBanner
          message={loadError}
          onRetry={validFromParams ? retryLoad : undefined}
          testID="saved-meal-load-error"
        />
      ) : null}

      {loading && capturedItems === null ? (
        loadError ? null : (
          <View style={savedMealScreenHeaderStyles.loadingRow} testID="saved-meal-new-loading">
            <ActivityIndicator size="small" color={colors.brandAmber} />
            <Text style={[savedMealScreenHeaderStyles.hintText, { color: colors.inkSecondary }]}>
              LOADING DIARY SLOT...
            </Text>
          </View>
        )
      ) : capturedItems !== null ? (
        <>
          {validFromParams && fromSlot ? (
            <View
              testID="saved-meal-capture-banner"
              style={[
                styles.captureBanner,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.hairline,
                  borderLeftColor: colors.brandAmber,
                },
              ]}
            >
              <Text style={[styles.captureCode, { color: colors.brandAmber }]}>
                [SOURCE // DIARY SLOT]
              </Text>
              <Text style={[styles.captureText, { color: colors.inkSecondary }]}>
                {capturedItems.length > 0
                  ? `Pre-filled from ${MEAL_SLOT_LABELS[fromSlot]} · ${fromDate} (${capturedItems.length} ${
                      capturedItems.length === 1 ? 'item' : 'items'
                    }). Source diary entries remain unchanged.`
                  : `${MEAL_SLOT_LABELS[fromSlot]} · ${fromDate} has no entries yet. Add foods below to create a saved meal.`}
              </Text>
            </View>
          ) : null}

          <SavedMealEditor
            key={validFromParams ? `${fromDate}:${rawSlot}:${capturedItems.length}` : 'blank'}
            mode="create"
            initialItems={capturedItems}
            submitLabel="Create Meal"
            saveErrorFallback={SAVE_ERROR}
            onSubmit={handleSubmit}
            onCancel={requestLeave}
            onSuccess={goBack}
            onDirtyChange={setDirty}
          />
        </>
      ) : null}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  captureBanner: {
    borderWidth: 1,
    borderLeftWidth: 3,
    borderRadius: 2,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 4,
  },
  captureCode: {
    fontFamily: FONT_FAMILIES.monoMedium,
    fontSize: 11,
    lineHeight: 15,
    ...TABULAR_NUMS,
  },
  captureText: {
    fontFamily: FONT_FAMILIES.sansRegular,
    fontSize: 13,
    lineHeight: 18,
  },
});
