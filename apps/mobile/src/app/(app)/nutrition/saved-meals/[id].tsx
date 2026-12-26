import type { SavedMealDetailResponse } from '@elumia/api-client';
import { deleteSavedMeal, getSavedMeal, updateSavedMeal } from '@elumia/api-client';
import { type Href, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { ApplySavedMealSheet } from '@/features/nutrition/ApplySavedMealSheet';
import { notifyDiaryChanged } from '@/features/nutrition/diary-changes';
import {
  firstRouteParam,
  getLocalIsoDate,
  isMealSlot,
  isValidIsoDate,
  type MealSlot,
} from '@/features/nutrition/formatting';
import {
  navigateBackToSavedMeals,
  SavedMealEditorView,
  savedMealItemFromResponse,
  type SavedMealSubmitPayload,
  useSavedMealDiscardGuard,
} from '@/features/nutrition/SavedMealEditorView';
import { useTheme } from '@/features/theme/ThemeProvider';
import { apiClient } from '@/lib/api';
import { parseApiError } from '@/lib/api-error';
import { Button } from '@/ui/primitives/Button';
import { Dialog } from '@/ui/primitives/Dialog';
import { IconButton } from '@/ui/primitives/IconButton';
import { LoadError } from '@/ui/primitives/LoadError';
import { Skeleton, SkeletonGroup } from '@/ui/primitives/Skeleton';
import { Screen } from '@/ui/shell/Screen';
import { SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

const LOAD_ERROR = 'Unable to load saved meal. Check your connection and try again.';
const NOT_FOUND_ERROR = 'Saved meal not found.';
const SAVE_ERROR = 'Unable to save meal changes. Check your connection and try again.';
const DELETE_ERROR = 'Unable to delete saved meal. Check your connection and try again.';

// First Light detail screen for a saved meal (edit, apply, delete): US-0032 AC-8, AC-10, AC-11.
export default function SavedMealDetailScreen() {
  const router = useRouter();
  const { palette } = useTheme().firstLight;
  const params = useLocalSearchParams<{
    id?: string | string[];
    date?: string | string[];
    slot?: string | string[];
  }>();

  const mealId = firstRouteParam(params.id).trim();
  const rawDate = firstRouteParam(params.date).trim();
  const rawSlot = firstRouteParam(params.slot).trim();
  const defaultApplyDate = isValidIsoDate(rawDate) ? rawDate : getLocalIsoDate();
  const defaultApplySlot: MealSlot = isMealSlot(rawSlot) ? rawSlot : 'breakfast';

  const [meal, setMeal] = useState<SavedMealDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [dirty, setDirty] = useState(false);
  const [deleteConfirmVisible, setDeleteConfirmVisible] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [applyVisible, setApplyVisible] = useState(false);

  const requestRef = useRef(0);
  const deleteLockRef = useRef(false);

  const loadMeal = useCallback(async () => {
    const request = ++requestRef.current;

    if (!mealId) {
      setMeal(null);
      setLoadError(NOT_FOUND_ERROR);
      setLoading(false);
      return;
    }

    try {
      const result = await getSavedMeal({
        client: apiClient,
        path: { meal_id: mealId },
      });

      if (request !== requestRef.current || result.response?.status === 401) {
        return;
      }

      if (result.data) {
        setMeal(result.data);
        setLoadError(null);
      } else if (result.response?.status === 404) {
        setMeal(null);
        setLoadError(NOT_FOUND_ERROR);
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
      }
    }
  }, [mealId]);

  useEffect(() => {
    void Promise.resolve().then(loadMeal);
  }, [loadMeal]);

  const retryLoad = () => {
    setLoadError(null);
    setLoading(true);
    void loadMeal();
  };

  const goBack = useCallback(() => navigateBackToSavedMeals(router), [router]);

  const { requestLeave, discardModal } = useSavedMealDiscardGuard({
    dirty,
    busy: deleting,
    onDiscard: goBack,
  });

  const initialItems = useMemo(
    () => (meal ? meal.items.map(savedMealItemFromResponse) : []),
    [meal],
  );

  const handleSave = (payload: SavedMealSubmitPayload) => {
    if (!meal) {
      return Promise.resolve({ error: { error: { message: NOT_FOUND_ERROR } } });
    }
    return updateSavedMeal({
      client: apiClient,
      path: { meal_id: meal.id },
      body: {
        name: payload.name,
        items: payload.items,
      },
    });
  };

  const handleConfirmDelete = async () => {
    setDeleteConfirmVisible(false);
    if (!meal || deleteLockRef.current) {
      return;
    }

    deleteLockRef.current = true;
    setDeleting(true);
    setDeleteError(null);

    try {
      const result = await deleteSavedMeal({
        client: apiClient,
        path: { meal_id: meal.id },
      });

      if (result.response?.status === 401) {
        return;
      }

      if (result.response?.ok) {
        goBack();
        return;
      }

      setDeleteError(parseApiError(result.error, DELETE_ERROR).message);
    } catch (err) {
      setDeleteError(parseApiError(err, DELETE_ERROR).message);
    } finally {
      deleteLockRef.current = false;
      setDeleting(false);
    }
  };

  const handleApplied = (appliedDate: string) => {
    setApplyVisible(false);
    router.replace(`/(app)/nutrition?view=diary&date=${appliedDate}` as Href);
  };

  return (
    <Screen testID="saved-meal-detail-screen">
      {discardModal}

      <View style={styles.header}>
        <IconButton
          testID="saved-meal-back-button"
          icon="back"
          label="Back to saved meals"
          disabled={deleting}
          onPress={requestLeave}
        />
        <Text
          accessibilityRole="header"
          style={[TYPE_ROLES.heading, styles.title, { color: palette.ink }]}
        >
          {meal ? meal.name : 'Saved Meal'}
        </Text>
      </View>

      <LoadError testID="saved-meal-detail-load-error" message={loadError} onRetry={retryLoad} />

      {loading && !meal ? (
        loadError ? null : (
          <SkeletonGroup
            testID="saved-meal-detail-loading"
            label="Loading saved meal"
            style={styles.skeleton}
          >
            <Skeleton width="80%" height={20} />
            <Skeleton height={76} />
            <Skeleton height={76} />
          </SkeletonGroup>
        )
      ) : meal ? (
        <>
          <View style={styles.actions}>
            <Button
              testID="saved-meal-detail-apply-button"
              label="Apply"
              disabled={deleting}
              onPress={() => setApplyVisible(true)}
              style={styles.actionButton}
            />
            <Button
              testID="saved-meal-detail-delete-button"
              variant="danger"
              label="Delete Meal"
              loading={deleting}
              disabled={deleting}
              onPress={() => setDeleteConfirmVisible(true)}
              style={styles.actionButton}
            />
          </View>
          {/* Retrying a delete asks for confirmation again. */}
          <LoadError
            testID="saved-meal-delete-error"
            message={deleteError}
            onRetry={() => setDeleteConfirmVisible(true)}
          />

          <SavedMealEditorView
            key={`${meal.id}:${meal.updated_at}`}
            initialName={meal.name}
            initialItems={initialItems}
            submitLabel="Save Meal"
            saveErrorFallback={SAVE_ERROR}
            submitting={deleting}
            onSubmit={handleSave}
            onCancel={requestLeave}
            onSuccess={goBack}
            onDirtyChange={setDirty}
          />

          <Dialog
            testID="saved-meal-delete"
            visible={deleteConfirmVisible}
            title="Delete saved meal?"
            message={`"${meal.name}" will be permanently deleted. Existing diary entries stay intact.`}
            cancelLabel="Cancel"
            confirmLabel="Delete"
            onCancel={() => setDeleteConfirmVisible(false)}
            onConfirm={() => void handleConfirmDelete()}
          />

          <ApplySavedMealSheet
            visible={applyVisible}
            meal={meal}
            defaultDate={defaultApplyDate}
            defaultSlot={defaultApplySlot}
            onClose={() => setApplyVisible(false)}
            onApplied={handleApplied}
            onUndone={notifyDiaryChanged}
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
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.md,
  },
  actionButton: {
    flexGrow: 1,
  },
});
