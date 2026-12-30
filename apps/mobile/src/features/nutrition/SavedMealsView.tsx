// First Light saved meals list: US-0032 AC-8, AC-10, AC-11.
import type { SavedMealSummaryResponse } from '@elumia/api-client';
import { listSavedMeals } from '@elumia/api-client';
import { type Href, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import {
  ApplySavedMealSheet,
  type ApplySavedMealSheetProps,
} from '@/features/nutrition/ApplySavedMealSheet';
import {
  formatMacroSummary,
  getLocalIsoDate,
  isMealSlot,
  isValidIsoDate,
  MEAL_SLOT_LABELS,
  type MealSlot,
} from '@/features/nutrition/formatting';
import { useTheme } from '@/features/theme/ThemeProvider';
import { apiClient } from '@/lib/api';
import { parseApiError } from '@/lib/api-error';
import { Button } from '@/ui/primitives/Button';
import { EmptyState } from '@/ui/primitives/EmptyState';
import { IconButton } from '@/ui/primitives/IconButton';
import { LoadError } from '@/ui/primitives/LoadError';
import { Skeleton, SkeletonGroup } from '@/ui/primitives/Skeleton';
import { focusRing, NO_OUTLINE, useFocusVisible } from '@/ui/primitives/states';
import { LINE_WIDTH, MIN_TOUCH_TARGET, RADIUS, SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

const LOAD_ERROR = 'Unable to load saved meals. Check your connection and try again.';
const NEW_MEAL_HREF = '/(app)/nutrition/saved-meals/new' as Href;

export interface SavedMealsResult {
  data?: SavedMealSummaryResponse[];
  error?: unknown;
  response?: { status?: number };
}

export interface SavedMealsViewProps {
  /** Active diary date (`YYYY-MM-DD`) used as the default target date when applying a meal. */
  activeDate?: string;
  /** Pre-bound target date (`YYYY-MM-DD`) when opened from a diary slot's `Apply meal`. */
  applyDate?: string;
  /** Pre-bound target meal slot when opened from a diary slot's `Apply meal`. */
  applySlot?: MealSlot;
  /** Called when the user clears the diary slot apply target banner. */
  onClearApplyTarget?: () => void;
  /** Called after a meal is applied, with its `entry_date`. */
  onApplied?: (appliedDate: string) => void;
  /** Called after Undo removes applied entries, so the parent can reload the diary. */
  onUndone?: (appliedDate: string) => void;
  testID?: string;
  /** Optional overrides so KitScreen can preview the view. `loadMeals` must be a stable function. */
  loadMeals?: () => Promise<SavedMealsResult>;
  onNavigate?: (href: Href) => void;
  applyRequests?: Pick<ApplySavedMealSheetProps, 'onSubmit' | 'onUndoDelete'>;
}

const defaultLoadMeals = (): Promise<SavedMealsResult> => listSavedMeals({ client: apiClient });

function MealRow({
  meal,
  onOpen,
  onApply,
}: {
  meal: SavedMealSummaryResponse;
  onOpen: () => void;
  onApply: () => void;
}) {
  const { palette, derived } = useTheme().firstLight;
  const { focusVisible, focusProps } = useFocusVisible();
  const itemLabel = `${meal.item_count} ${meal.item_count === 1 ? 'item' : 'items'}`;
  const macros = formatMacroSummary(meal.totals);
  const detail = [TYPE_ROLES.caption, styles.figures, { color: palette.inkSecondary }];

  return (
    <View
      testID={`saved-meal-card-${meal.id}`}
      style={[styles.meal, { borderTopColor: derived.line }]}
    >
      <Pressable
        testID={`saved-meal-open-${meal.id}`}
        accessibilityRole="button"
        accessibilityLabel={`Open ${meal.name}, ${itemLabel}, ${macros}`}
        onPress={onOpen}
        {...focusProps}
        style={({ pressed }) => [
          styles.summary,
          pressed && { backgroundColor: derived.pressed },
          focusVisible && focusRing(palette.ink),
        ]}
      >
        <Text
          testID={`saved-meal-name-${meal.id}`}
          style={[TYPE_ROLES.body, { color: palette.ink }]}
        >
          {meal.name}
        </Text>
        <Text testID={`saved-meal-count-${meal.id}`} style={detail}>
          {itemLabel}
        </Text>
        <Text testID={`saved-meal-macros-${meal.id}`} style={detail}>
          {macros}
        </Text>
      </Pressable>
      <View style={styles.actions}>
        <Button
          testID={`saved-meal-apply-${meal.id}`}
          variant="secondary"
          size="sm"
          label="Apply"
          accessibilityLabel={`Apply ${meal.name}`}
          onPress={onApply}
        />
        <IconButton
          testID={`saved-meal-edit-${meal.id}`}
          icon="edit"
          label={`Edit ${meal.name}`}
          onPress={onOpen}
        />
      </View>
    </View>
  );
}

/** Flat list of saved meals with detail navigation and date/slot diary application. */
export function SavedMealsView({
  activeDate,
  applyDate,
  applySlot,
  onClearApplyTarget,
  onApplied,
  onUndone,
  testID = 'nutrition-panel-meals',
  loadMeals: requestMeals = defaultLoadMeals,
  onNavigate,
  applyRequests,
}: SavedMealsViewProps) {
  const router = useRouter();
  const { palette, derived } = useTheme().firstLight;

  const [meals, setMeals] = useState<SavedMealSummaryResponse[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [applyingMeal, setApplyingMeal] = useState<SavedMealSummaryResponse | null>(null);

  const requestRef = useRef(0);

  const validActiveDate = activeDate && isValidIsoDate(activeDate) ? activeDate : undefined;
  const validApplyDate = applyDate && isValidIsoDate(applyDate) ? applyDate : undefined;
  const validApplySlot = isMealSlot(applySlot) ? applySlot : undefined;
  const defaultDate = validApplyDate ?? validActiveDate ?? getLocalIsoDate();
  const hasApplyTarget = Boolean(validApplyDate || validApplySlot);

  const loadMeals = useCallback(async () => {
    const request = ++requestRef.current;
    try {
      const result = await requestMeals();
      if (request !== requestRef.current) {
        return;
      }
      if (result.data) {
        setMeals(result.data);
        setError(null);
      } else if (result.response?.status !== 401) {
        setError(parseApiError(result.error, LOAD_ERROR).message);
      }
    } catch (err) {
      if (request === requestRef.current) {
        setError(parseApiError(err, LOAD_ERROR).message);
      }
    } finally {
      if (request === requestRef.current) {
        setLoading(false);
      }
    }
  }, [requestMeals]);

  useFocusEffect(
    useCallback(() => {
      void Promise.resolve().then(loadMeals);
    }, [loadMeals]),
  );

  const retryLoad = () => {
    setError(null);
    setLoading(true);
    void loadMeals();
  };

  const navigate = (href: Href) => (onNavigate ? onNavigate(href) : router.push(href));

  const clearApplyTarget = () => {
    if (onClearApplyTarget) {
      onClearApplyTarget();
    } else {
      router.setParams({ apply_date: undefined, apply_slot: undefined });
    }
  };

  const handleApplied = (appliedDate: string) => {
    setApplyingMeal(null);
    if (onApplied) {
      onApplied(appliedDate);
    } else {
      router.setParams({
        view: 'diary',
        date: appliedDate,
        apply_date: undefined,
        apply_slot: undefined,
      });
    }
  };

  return (
    <View testID={testID} style={styles.column}>
      <View testID="saved-meals-controls-card" style={styles.header}>
        <Text
          accessibilityRole="header"
          style={[TYPE_ROLES.heading, styles.title, { color: palette.ink }]}
        >
          Saved meals
        </Text>
        <Button
          testID="saved-meals-new-button"
          size="sm"
          label="New saved meal"
          onPress={() => navigate(NEW_MEAL_HREF)}
        />
      </View>

      {hasApplyTarget ? (
        <View
          testID="saved-meals-apply-target-banner"
          style={[styles.banner, { borderColor: derived.lineStrong }]}
        >
          <Text
            testID="saved-meals-apply-target-text"
            style={[TYPE_ROLES.body, styles.title, styles.figures, { color: palette.ink }]}
          >
            {`Target slot: ${
              validApplySlot ? MEAL_SLOT_LABELS[validApplySlot] : 'Diary'
            } · ${defaultDate}`}
          </Text>
          <Button
            testID="saved-meals-clear-target-button"
            variant="ghost"
            size="sm"
            label="Clear target"
            onPress={clearApplyTarget}
          />
        </View>
      ) : null}

      <LoadError testID="saved-meals-load-error" message={error} onRetry={retryLoad} />

      {meals ? (
        meals.length === 0 ? (
          <View style={styles.empty}>
            <EmptyState
              testID="saved-meals-empty"
              figure="meals"
              title="No saved meals yet"
              description="Create one here, or save a diary slot as a meal."
            />
            <Button
              testID="saved-meals-empty-new-button"
              variant="secondary"
              label="Create saved meal"
              onPress={() => navigate(NEW_MEAL_HREF)}
            />
          </View>
        ) : (
          <View>
            {meals.map((meal) => (
              <MealRow
                key={meal.id}
                meal={meal}
                onOpen={() => navigate(`/(app)/nutrition/saved-meals/${meal.id}` as Href)}
                onApply={() => setApplyingMeal(meal)}
              />
            ))}
          </View>
        )
      ) : loading ? (
        <SkeletonGroup
          testID="saved-meals-loading"
          label="Loading saved meals"
          style={styles.column}
        >
          <Skeleton height={96} />
          <Skeleton height={96} />
          <Skeleton height={96} />
        </SkeletonGroup>
      ) : null}

      <ApplySavedMealSheet
        {...applyRequests}
        visible={applyingMeal !== null}
        meal={applyingMeal}
        defaultDate={defaultDate}
        defaultSlot={validApplySlot ?? 'breakfast'}
        onClose={() => setApplyingMeal(null)}
        onApplied={handleApplied}
        onUndone={onUndone}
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
  banner: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: SPACING.md,
    padding: SPACING.md,
    borderWidth: LINE_WIDTH,
    borderRadius: RADIUS.control,
  },
  empty: {
    alignItems: 'center',
    gap: SPACING.lg,
  },
  meal: {
    gap: SPACING.sm,
    paddingVertical: SPACING.md,
    borderTopWidth: LINE_WIDTH,
  },
  summary: {
    minHeight: MIN_TOUCH_TARGET,
    justifyContent: 'center',
    gap: SPACING.xs,
    ...NO_OUTLINE,
  },
  figures: {
    fontVariant: ['tabular-nums'],
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: SPACING.sm,
  },
});
