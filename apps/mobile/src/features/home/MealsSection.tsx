// Home meals section (US-0030 AC-5, US-0044 AC-3): the four meals of the shown day and one way into the diary.
// The data comes by props; the section asks for nothing.
import type {
  NutritionDiaryDayResponse,
  NutritionDiaryEntryResponse,
  NutritionMealSlotResponse,
} from '@elumia/api-client';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { MEAL_SLOTS, type MealSlot } from '@/features/nutrition/formatting';
import { useTheme } from '@/features/theme/ThemeProvider';
import { MealFigure } from '@/ui/figures/MealFigure';
import { Button } from '@/ui/primitives/Button';
import { IconButton } from '@/ui/primitives/IconButton';
import { LoadError } from '@/ui/primitives/LoadError';
import { Skeleton, SkeletonGroup } from '@/ui/primitives/Skeleton';
import { focusRing, NO_OUTLINE, useFocusVisible } from '@/ui/primitives/states';
import { LINE_WIDTH, MIN_TOUCH_TARGET, RADIUS, SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

// DESIGN_SYSTEM.md Section 7.1: figures in lists are 24 to 32.
const MEAL_FIGURE_SIZE = 32;

const format = (calories: number) => Math.round(Math.max(0, calories)).toLocaleString('en-US');

/** The part of the diary day that the list reads. */
export type MealsDay = (
  | { date: string; today_date?: string }
  | { date?: string; today_date: string }
) & {
  consumed: Pick<NutritionDiaryDayResponse['consumed'], 'calories_kcal'>;
  slots: (Pick<NutritionMealSlotResponse, 'meal_slot'> & {
    entries: Pick<NutritionDiaryEntryResponse, 'food_name'>[];
    subtotal: Pick<NutritionMealSlotResponse['subtotal'], 'calories_kcal'>;
  })[];
};

export interface MealsSectionProps {
  /** The diary of the shown day, or `null` before the first load. */
  data: MealsDay | null;
  loading: boolean;
  /** Shown above the data when there is some. */
  error: string | null;
  retry: () => void;
  /** `date` is the loaded diary's `date` (falling back to `today_date` when omitted). */
  onOpenMeal: (meal: MealSlot, date: string) => void;
  /** `date` is the loaded diary's `date` (falling back to `today_date` when omitted). */
  onLogFood: (meal: MealSlot, date: string) => void;
  /** `date` is the loaded diary's `date` when loaded. */
  onOpenDiary: (date?: string) => void;
  /** True when showing a past day rather than today; inferred from `data` or defaults to `false`. */
  isPastDay?: boolean;
}

function MealRow({
  id,
  label,
  slot,
  date,
  onOpenMeal,
  onLogFood,
}: {
  id: MealSlot;
  label: string;
  slot: MealsDay['slots'][number] | undefined;
  date: string;
  onOpenMeal: (meal: MealSlot, date: string) => void;
  onLogFood: (meal: MealSlot, date: string) => void;
}) {
  const { palette, derived } = useTheme().firstLight;
  const { focusVisible, focusProps } = useFocusVisible();
  const secondary = { color: palette.inkSecondary };
  const foods = slot?.entries.map(({ food_name }) => food_name).join(', ');
  const kcal = slot && foods ? format(slot.subtotal.calories_kcal) : null;
  const accessibilityLabel =
    kcal !== null
      ? `Open ${label}, ${foods}, ${kcal} kilocalories`
      : `Open ${label}, nothing logged`;

  return (
    <View testID={`home-meal-${id}`} style={[styles.row, { borderTopColor: derived.line }]}>
      <Pressable
        testID={`home-meal-${id}-open`}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        onPress={() => onOpenMeal(id, date)}
        {...focusProps}
        style={({ pressed }) => [
          styles.meal,
          pressed && { backgroundColor: derived.pressed },
          focusVisible && focusRing(palette.ink),
        ]}
      >
        <MealFigure testID={`home-meal-${id}-figure`} meal={id} size={MEAL_FIGURE_SIZE} />
        {/* The calories wrap under the names; the figure stays beside both. */}
        <View style={styles.body}>
          <View style={styles.names}>
            <Text style={[TYPE_ROLES.label, { color: palette.ink }]}>{label}</Text>
            <Text style={[TYPE_ROLES.caption, secondary]}>{foods || 'Nothing logged'}</Text>
          </View>
          {kcal !== null ? (
            <Text style={[TYPE_ROLES.value, styles.figures, { color: palette.ink }]}>
              {kcal}
              <Text style={[TYPE_ROLES.micro, secondary]}> kcal</Text>
            </Text>
          ) : null}
        </View>
      </Pressable>
      <IconButton
        testID={`home-meals-add-${id}`}
        icon="plus"
        label={`Add to ${id}`}
        onPress={() => onLogFood(id, date)}
      />
    </View>
  );
}

export function MealsSection({
  data,
  loading,
  error,
  retry,
  onOpenMeal,
  onLogFood,
  onOpenDiary,
  isPastDay,
}: MealsSectionProps) {
  const { palette } = useTheme().firstLight;
  const secondary = { color: palette.inkSecondary };
  const mealDate = data ? (data.date ?? data.today_date) : undefined;
  const pastDay =
    isPastDay ?? Boolean(data?.date && data?.today_date && data.date !== data.today_date);

  return (
    <View testID="home-meals-section" style={styles.section}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={[TYPE_ROLES.heading, { color: palette.ink }]}>
          Meals
        </Text>
        {data && (
          <Text testID="home-meals-total" style={[TYPE_ROLES.caption, styles.figures, secondary]}>
            {`${format(data.consumed.calories_kcal)} kcal`}
          </Text>
        )}
      </View>
      <LoadError testID="home-meals-error" message={error} onRetry={retry} />
      {data && mealDate !== undefined ? (
        <View>
          {MEAL_SLOTS.map(({ id, label }) => (
            <MealRow
              key={id}
              id={id}
              label={label}
              slot={data.slots.find(({ meal_slot }) => meal_slot === id)}
              date={mealDate}
              onOpenMeal={onOpenMeal}
              onLogFood={onLogFood}
            />
          ))}
        </View>
      ) : loading ? (
        <SkeletonGroup
          testID="home-meals-loading"
          label={pastDay ? 'Loading meals' : "Loading today's meals"}
          style={styles.skeleton}
        >
          {MEAL_SLOTS.map(({ id }) => (
            <Skeleton key={id} height={56} />
          ))}
        </SkeletonGroup>
      ) : null}
      {/* The diary needs none of this data, so the way into it stays. */}
      <Button
        testID="home-nutrition-diary-button"
        variant="secondary"
        label="Open diary"
        onPress={() => onOpenDiary(mealDate)}
        style={styles.diary}
      />
    </View>
  );
}

// Below this, the calories go under the names, so large text keeps a readable line.
const NAMES_WIDTH = 160;

const styles = StyleSheet.create({
  section: {
    gap: SPACING.md,
  },
  header: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    columnGap: SPACING.md,
  },
  figures: {
    fontVariant: ['tabular-nums'],
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.lg,
    paddingVertical: SPACING.md,
    borderTopWidth: LINE_WIDTH,
  },
  meal: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    minHeight: MIN_TOUCH_TARGET,
    borderRadius: RADIUS.control,
    ...NO_OUTLINE,
  },
  body: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: SPACING.lg,
  },
  names: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: NAMES_WIDTH,
  },
  skeleton: {
    gap: SPACING.md,
  },
  diary: {
    alignSelf: 'flex-start',
  },
});
