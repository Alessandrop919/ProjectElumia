// First Light meal page for one day and slot: US-0041 AC-2, AC-3.
import type { NutritionDiaryDayResponse, NutritionDiaryEntryResponse, NutritionMealSlotResponse } from '@elumia/api-client';
import { getNutritionDiaryDay } from '@elumia/api-client';
import { type Href, useRouter } from 'expo-router';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { notifyDiaryChanged, useDiaryChanges } from '@/features/nutrition/diary-changes';
import {
  EditDiaryEntrySheet,
  type EditDiaryEntrySheetProps,
} from '@/features/nutrition/EditDiaryEntrySheet';
import {
  formatKcal,
  formatMacroGrams,
  formatMacroValue,
  MEAL_SLOT_LABELS,
  type MealSlot,
} from '@/features/nutrition/formatting';
import { MealEntryRow } from '@/features/nutrition/MealEntryRow';
import { useTheme } from '@/features/theme/ThemeProvider';
import { apiClient } from '@/lib/api';
import { useFocusLoad } from '@/lib/useFocusLoad';
import { MealFigure } from '@/ui/figures/MealFigure';
import { Button } from '@/ui/primitives/Button';
import { EmptyState } from '@/ui/primitives/EmptyState';
import { IconButton } from '@/ui/primitives/IconButton';
import { LoadError } from '@/ui/primitives/LoadError';
import { Skeleton, SkeletonGroup } from '@/ui/primitives/Skeleton';
import { Screen } from '@/ui/shell/Screen';
import { LINE_WIDTH, MIN_TOUCH_TARGET, RADIUS, SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

const LOAD_ERROR = 'Unable to load meal. Check your connection and try again.';

const MACROS = [
  { key: 'protein', name: 'Protein', field: 'protein_g' },
  { key: 'carbs', name: 'Carbs', field: 'carbs_g' },
  { key: 'fat', name: 'Fat', field: 'fat_g' },
] as const;

export interface MealDayResult {
  data?: NutritionDiaryDayResponse;
  error?: unknown;
  response?: { status: number };
}

export interface MealViewProps {
  date: string;
  slot: MealSlot;
  onBack: () => void;
  testID?: string;
  loadDay?: (date: string) => Promise<MealDayResult>;
  onNavigate?: (href: Href) => void;
  entryRequests?: Pick<EditDiaryEntrySheetProps, 'onSubmit' | 'onDelete' | 'onRestore'>;
}

interface MealLoadState {
  date: string;
  data: NutritionDiaryDayResponse | null;
  loading: boolean;
  error: string | null;
  retry: () => void;
  reload: () => void;
}

const defaultLoadDay = (date: string): Promise<MealDayResult> =>
  getNutritionDiaryDay({ client: apiClient, query: { date } });

function emptySlot(slot: MealSlot): NutritionMealSlotResponse {
  return {
    meal_slot: slot,
    entries: [],
    subtotal: { calories_kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 },
  };
}

/** `25 Dec`, with the year when it is not today's year and `Today, ` on today. */
function formatDay(isoDate: string, todayDate: string | undefined): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  const month = date.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' });
  const year = isoDate.slice(0, 4);
  const text = `${date.getUTCDate()} ${month}${todayDate && !todayDate.startsWith(year) ? ` ${year}` : ''}`;
  return isoDate === todayDate ? `Today, ${text}` : text;
}

/**
 * Loads one day via `useFocusLoad`, keyed by `date` so changing dates resets loading/data
 * cleanly while keeping the header mounted.
 */
function MealLoad({
  date,
  loadDay,
  onChange,
}: {
  date: string;
  loadDay: (date: string) => Promise<MealDayResult>;
  onChange: (state: MealLoadState) => void;
}) {
  const request = useCallback(() => loadDay(date), [date, loadDay]);
  const { data, loading, error, retry, reload } = useFocusLoad(request, LOAD_ERROR);
  useDiaryChanges(reload);

  const retryRef = useRef(retry);
  const reloadRef = useRef(reload);
  useLayoutEffect(() => {
    retryRef.current = retry;
    reloadRef.current = reload;
  });
  useLayoutEffect(() => {
    onChange({
      date,
      data,
      loading,
      error,
      retry: () => retryRef.current(),
      reload: () => void reloadRef.current(),
    });
  }, [date, data, loading, error, onChange]);

  return null;
}

/** Detail page for one meal slot on one day: totals, foods, edit/delete/undo, and actions. */
export function MealView({
  date,
  slot,
  onBack,
  testID = 'nutrition-meal-screen',
  loadDay = defaultLoadDay,
  onNavigate,
  entryRequests,
}: MealViewProps) {
  const router = useRouter();
  const { palette, derived, spectrum } = useTheme().firstLight;

  const [loaded, setLoaded] = useState<MealLoadState | null>(null);
  const [editingEntry, setEditingEntry] = useState<NutritionDiaryEntryResponse | null>(null);

  const report = useCallback((next: MealLoadState) => {
    setLoaded(next);
  }, []);

  const state = loaded?.date === date ? loaded : null;
  const day = state?.data ?? null;
  const loading = !state || state.loading;

  const reloadRef = useRef<() => void>(() => {});
  useLayoutEffect(() => {
    reloadRef.current = () => state?.reload();
  });
  const reload = useCallback(() => reloadRef.current(), []);

  const navigate = (href: Href) => (onNavigate ? onNavigate(href) : router.push(href));

  const slotLabel = MEAL_SLOT_LABELS[slot];
  const mealName = slotLabel.toLowerCase();
  const mealSlot = day ? (day.slots.find((item) => item.meal_slot === slot) ?? emptySlot(slot)) : null;
  const hasEntries = Boolean(mealSlot && mealSlot.entries.length > 0);
  const targetDate = day?.date ?? date;

  const openAddFood = () =>
    navigate(`/(app)/nutrition/lookup?date=${targetDate}&slot=${slot}` as Href);
  const openApplyMeal = () =>
    navigate(`/(app)/nutrition?view=meals&apply_date=${targetDate}&apply_slot=${slot}` as Href);
  const openSaveMeal = () =>
    navigate(`/(app)/nutrition/saved-meals/new?from_date=${targetDate}&from_slot=${slot}` as Href);

  return (
    <Screen testID={testID}>
      <MealLoad key={date} date={date} loadDay={loadDay} onChange={report} />

      <View style={styles.header}>
        <IconButton testID="meal-back-button" icon="back" label="Back" onPress={onBack} />
        <View style={styles.titleBlock}>
          <Text
            accessibilityRole="header"
            testID="meal-title"
            style={[TYPE_ROLES.heading, { color: palette.ink }]}
          >
            {slotLabel}
          </Text>
          <Text testID="meal-date" style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}>
            {formatDay(date, day?.today_date)}
          </Text>
        </View>
        <MealFigure testID="meal-figure" meal={slot} size={FIGURE_SIZE} />
      </View>

      <LoadError
        testID="meal-error"
        message={state?.error ?? null}
        onRetry={() => state?.retry()}
      />

      {mealSlot ? (
        <>
          <View testID="meal-totals" style={styles.section}>
            <Text accessibilityRole="header" style={styles.hidden}>
              Meal totals
            </Text>
            <View
              style={[
                styles.totalsCard,
                { borderColor: derived.line, backgroundColor: derived.glass },
              ]}
            >
              <View style={styles.caloriesRow}>
                <Text
                  testID="meal-total-kcal"
                  style={[TYPE_ROLES.heading, styles.figures, { color: palette.ink }]}
                >
                  {formatKcal(mealSlot.subtotal.calories_kcal)}
                </Text>
                <Text style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}>
                  {hasEntries
                    ? `${mealSlot.entries.length} ${mealSlot.entries.length === 1 ? 'food' : 'foods'}`
                    : 'Empty'}
                </Text>
              </View>
              <View
                role="group"
                aria-label="Macros"
                style={[styles.macroRow, { borderTopColor: derived.line }]}
              >
                {MACROS.map(({ key, name, field }, index) => {
                  const grams = mealSlot.subtotal[field];
                  return (
                    <View
                      key={key}
                      testID={`meal-total-${key}`}
                      accessible
                      aria-label={`${name}, ${formatMacroValue(grams)} grams`}
                      style={[
                        styles.macroCell,
                        index > 0 && { borderLeftWidth: LINE_WIDTH, borderLeftColor: derived.line },
                      ]}
                    >
                      <View style={styles.inline}>
                        <View style={[styles.dot, { backgroundColor: spectrum[key] }]} />
                        <Text style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}>
                          {name}
                        </Text>
                      </View>
                      <Text
                        testID={`meal-total-${key}-value`}
                        style={[TYPE_ROLES.value, styles.figures, { color: palette.ink }]}
                      >
                        {formatMacroGrams(grams)}
                      </Text>
                    </View>
                  );
                })}
              </View>
            </View>
          </View>

          {hasEntries ? (
            <View testID="meal-entries">
              {mealSlot.entries.map((entry) => (
                <MealEntryRow
                  key={entry.id}
                  entry={entry}
                  onPress={() => setEditingEntry(entry)}
                />
              ))}
            </View>
          ) : (
            <EmptyState
              testID="meal-empty"
              figure="foods"
              title={`No foods logged in ${mealName}`}
              description="Add a food or apply a saved meal."
            />
          )}

          <View style={styles.actions}>
            <Button
              testID="meal-add-food-button"
              icon="plus"
              label="Add food"
              accessibilityLabel={`Add food to ${mealName}`}
              onPress={openAddFood}
            />
            <Button
              testID="meal-apply-meal-button"
              variant="secondary"
              label="Apply meal"
              accessibilityLabel={`Apply meal to ${mealName}`}
              onPress={openApplyMeal}
            />
            {hasEntries ? (
              <Button
                testID="meal-save-meal-button"
                variant="ghost"
                icon="food"
                label="Save as meal"
                accessibilityLabel={`Save as meal from ${mealName}`}
                onPress={openSaveMeal}
              />
            ) : null}
          </View>
        </>
      ) : loading ? (
        <SkeletonGroup
          testID="meal-loading"
          label={`Loading ${mealName}`}
          style={styles.skeleton}
        >
          <Skeleton height={96} />
          <Skeleton height={64} />
          <Skeleton height={64} />
        </SkeletonGroup>
      ) : null}

      <EditDiaryEntrySheet
        {...entryRequests}
        visible={Boolean(editingEntry)}
        entry={editingEntry}
        onClose={() => setEditingEntry(null)}
        onSaved={() => {
          setEditingEntry(null);
          reload();
        }}
        onDeleted={reload}
        onRestored={notifyDiaryChanged}
      />
    </Screen>
  );
}

const DOT_SIZE = 7;
// Showcase size of DESIGN_SYSTEM.md Section 7.1.
const FIGURE_SIZE = 56;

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
  hidden: {
    position: 'absolute',
    width: 1,
    height: 1,
    overflow: 'hidden',
  },
  figures: {
    fontVariant: ['tabular-nums'],
  },
  section: {
    gap: SPACING.md,
  },
  totalsCard: {
    borderWidth: LINE_WIDTH,
    borderRadius: RADIUS.control,
    overflow: 'hidden',
  },
  caloriesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.md,
  },
  macroRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    borderTopWidth: LINE_WIDTH,
  },
  macroCell: {
    flexGrow: 1,
    minWidth: MIN_TOUCH_TARGET * 1.5,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    gap: SPACING.xs,
  },
  inline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  dot: {
    width: DOT_SIZE,
    height: DOT_SIZE,
    borderRadius: RADIUS.pill,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  skeleton: {
    gap: SPACING.lg,
  },
});
