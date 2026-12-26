import { createSavedMeal, createSavedMealFromSlot, getNutritionDiaryDay } from '@elumia/api-client';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import {
  firstRouteParam,
  isMealSlot,
  isValidIsoDate,
  MEAL_SLOT_LABELS,
  type MealSlot,
} from '@/features/nutrition/formatting';
import {
  MAX_SAVED_MEAL_ITEMS,
  navigateBackToSavedMeals,
  type SavedMealItemDraft,
  savedMealItemFromDiaryEntry,
  SavedMealEditorView,
  type SavedMealSubmitPayload,
  useSavedMealDiscardGuard,
} from '@/features/nutrition/SavedMealEditorView';
import { useTheme } from '@/features/theme/ThemeProvider';
import { apiClient } from '@/lib/api';
import { parseApiError } from '@/lib/api-error';
import { IconButton } from '@/ui/primitives/IconButton';
import { LoadError } from '@/ui/primitives/LoadError';
import { Skeleton, SkeletonGroup } from '@/ui/primitives/Skeleton';
import { Screen } from '@/ui/shell/Screen';
import { SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

const LOAD_ERROR = 'Unable to load diary slot entries. Check your connection and try again.';
const SAVE_ERROR = 'Unable to create saved meal. Check your connection and try again.';
const INVALID_PARAMS_ERROR = 'Invalid diary slot parameters.';

// First Light create and slot-capture screen for saved meals: US-0032 AC-8, AC-10, AC-11.
export default function NewSavedMealScreen() {
  const router = useRouter();
  const { palette } = useTheme().firstLight;
  const params = useLocalSearchParams<{
    from_date?: string | string[];
    from_slot?: string | string[];
  }>();

  const fromDate = firstRouteParam(params.from_date).trim();
  const rawSlot = firstRouteParam(params.from_slot).trim();
  const hasFromParams = Boolean(fromDate || rawSlot);
  const validFromParams = isValidIsoDate(fromDate) && isMealSlot(rawSlot);
  const fromSlot: MealSlot | null = isMealSlot(rawSlot) ? rawSlot : null;
  const invalidParams = hasFromParams && !validFromParams;

  const [capturedItems, setCapturedItems] = useState<SavedMealItemDraft[] | null>(
    hasFromParams ? null : [],
  );
  const [loading, setLoading] = useState(validFromParams);
  const [loadError, setLoadError] = useState<string | null>(null);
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
    <Screen testID="saved-meal-new-screen">
      {discardModal}

      <View style={styles.header}>
        <IconButton
          testID="saved-meal-back-button"
          icon="back"
          label="Back to saved meals"
          onPress={requestLeave}
        />
        <Text
          accessibilityRole="header"
          style={[TYPE_ROLES.heading, styles.title, { color: palette.ink }]}
        >
          {validFromParams ? 'Save Slot as Meal' : 'New Saved Meal'}
        </Text>
      </View>

      {/* Bad params cannot be retried, so they get a message without `LoadError`'s button. */}
      {invalidParams ? (
        <Text
          accessibilityRole="alert"
          testID="saved-meal-load-error"
          style={[TYPE_ROLES.body, { color: palette.ink }]}
        >
          {INVALID_PARAMS_ERROR}
        </Text>
      ) : (
        <LoadError testID="saved-meal-load-error" message={loadError} onRetry={retryLoad} />
      )}

      {loading && capturedItems === null ? (
        loadError ? null : (
          <SkeletonGroup
            testID="saved-meal-new-loading"
            label="Loading diary slot"
            style={styles.skeleton}
          >
            <Skeleton width="80%" height={20} />
            <Skeleton height={76} />
            <Skeleton height={76} />
          </SkeletonGroup>
        )
      ) : capturedItems !== null ? (
        <>
          {validFromParams && fromSlot ? (
            <Text
              testID="saved-meal-capture-banner"
              style={[TYPE_ROLES.body, { color: palette.inkSecondary }]}
            >
              {capturedItems.length > 0
                ? `Pre-filled from ${MEAL_SLOT_LABELS[fromSlot]} · ${fromDate} (${capturedItems.length} ${
                    capturedItems.length === 1 ? 'item' : 'items'
                  }). Source diary entries remain unchanged.`
                : `${MEAL_SLOT_LABELS[fromSlot]} · ${fromDate} has no entries yet. Add foods below to create a saved meal.`}
            </Text>
          ) : null}

          <SavedMealEditorView
            key={validFromParams ? `${fromDate}:${rawSlot}:${capturedItems.length}` : 'blank'}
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
