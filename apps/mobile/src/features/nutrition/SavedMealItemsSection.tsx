// First Light macro rollup and item list of the saved meal editor: US-0032 AC-8, AC-11.
import type { NutritionTotalsResponse } from '@elumia/api-client';
import { StyleSheet, Text, View } from 'react-native';

import {
  computeScaledTotals,
  formatKcalValue,
  formatMacroGrams,
  formatMacroSummary,
  parseQuantityGrams,
  roundNutritionValue,
} from '@/features/nutrition/formatting';
// Type only: the editor renders this section, so a value import would be a cycle.
import type { SavedMealItemDraft } from '@/features/nutrition/SavedMealEditorView';
import { useTheme } from '@/features/theme/ThemeProvider';
import { Button } from '@/ui/primitives/Button';
import { EmptyState } from '@/ui/primitives/EmptyState';
import { TextField } from '@/ui/primitives/TextField';
import { LINE_WIDTH, RADIUS, SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

export const MAX_SAVED_MEAL_ITEMS = 30;

export interface SavedMealItemsSectionProps {
  items: readonly SavedMealItemDraft[];
  /** Error message per item `localId`. */
  quantityErrors?: Readonly<Record<string, string>>;
  itemsError?: string | null;
  /** Locks every control, such as while saving. */
  disabled?: boolean;
  onAddFood: () => void;
  onQuantityChange: (localId: string, text: string) => void;
  onMoveItem: (index: number, delta: -1 | 1) => void;
  onRemoveItem: (localId: string) => void;
}

const per100g = (item: SavedMealItemDraft) => ({
  calories_kcal_100g: item.caloriesKcal100g,
  protein_g_100g: item.proteinG100g,
  carbs_g_100g: item.carbsG100g,
  fat_g_100g: item.fatG100g,
});

/** Sums before rounding, so per-item rounding does not add up. Invalid quantities are left out. */
function computeRollupTotals(items: readonly SavedMealItemDraft[]): NutritionTotalsResponse {
  let calories = 0;
  let protein = 0;
  let carbs = 0;
  let fat = 0;

  for (const item of items) {
    const grams = parseQuantityGrams(item.quantityInput);
    if (grams === null) {
      continue;
    }
    const scale = grams / 100;
    calories += Math.max(0, item.caloriesKcal100g) * scale;
    protein += Math.max(0, item.proteinG100g) * scale;
    carbs += Math.max(0, item.carbsG100g) * scale;
    fat += Math.max(0, item.fatG100g) * scale;
  }

  return {
    calories_kcal: roundNutritionValue(calories, 1),
    protein_g: roundNutritionValue(protein, 1),
    carbs_g: roundNutritionValue(carbs, 1),
    fat_g: roundNutritionValue(fat, 1),
  };
}

export function SavedMealItemsSection({
  items,
  quantityErrors = {},
  itemsError,
  disabled = false,
  onAddFood,
  onQuantityChange,
  onMoveItem,
  onRemoveItem,
}: SavedMealItemsSectionProps) {
  const { palette, derived, spectrum } = useTheme().firstLight;

  const totals = computeRollupTotals(items);
  const excess = items.length - MAX_SAVED_MEAL_ITEMS;
  const rollupCells = [
    {
      key: 'kcal',
      label: 'Calories',
      dotColor: null,
      value: formatKcalValue(totals.calories_kcal),
    },
    {
      key: 'protein',
      label: 'Protein',
      dotColor: spectrum.protein,
      value: formatMacroGrams(totals.protein_g),
    },
    {
      key: 'carbs',
      label: 'Carbs',
      dotColor: spectrum.carbs,
      value: formatMacroGrams(totals.carbs_g),
    },
    { key: 'fat', label: 'Fat', dotColor: spectrum.fat, value: formatMacroGrams(totals.fat_g) },
  ];

  return (
    <View style={styles.container}>
      <View testID="saved-meal-rollup-card" style={styles.section}>
        <Text accessibilityRole="header" style={[TYPE_ROLES.heading, { color: palette.ink }]}>
          Macro totals
        </Text>
        <View style={[styles.rollup, { borderColor: derived.line }]}>
          {rollupCells.map((cell) => (
            <View key={cell.key} style={styles.rollupCell}>
              <View style={styles.rollupLabel}>
                {cell.dotColor ? (
                  <View style={[styles.dot, { backgroundColor: cell.dotColor }]} />
                ) : null}
                <Text style={[TYPE_ROLES.micro, { color: palette.inkSecondary }]}>
                  {cell.label}
                </Text>
              </View>
              <Text
                testID={`saved-meal-rollup-${cell.key}`}
                style={[TYPE_ROLES.value, { color: palette.ink }]}
              >
                {cell.value}
              </Text>
            </View>
          ))}
        </View>
      </View>

      <View testID="saved-meal-items-card" style={styles.section}>
        <View style={styles.header}>
          <View>
            <Text accessibilityRole="header" style={[TYPE_ROLES.heading, { color: palette.ink }]}>
              Items
            </Text>
            <Text
              testID="saved-meal-items-count"
              style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}
            >
              {`${items.length} of ${MAX_SAVED_MEAL_ITEMS}`}
            </Text>
          </View>
          <Button
            testID="saved-meal-add-food-button"
            label="+ Add food"
            accessibilityLabel="Add food"
            variant="secondary"
            size="sm"
            disabled={disabled || items.length >= MAX_SAVED_MEAL_ITEMS}
            onPress={onAddFood}
          />
        </View>

        {excess > 0 ? (
          <View
            accessibilityRole="alert"
            testID="saved-meal-item-cap-notice"
            style={[
              styles.capNotice,
              { borderColor: spectrum.danger, backgroundColor: derived.glass },
            ]}
          >
            <Text
              testID="saved-meal-item-cap-notice-text"
              style={[TYPE_ROLES.body, { color: palette.ink }]}
            >
              {`Saved meals support up to ${MAX_SAVED_MEAL_ITEMS} items (currently ${items.length}). Remove ${excess} ${
                excess === 1 ? 'item' : 'items'
              } before saving.`}
            </Text>
          </View>
        ) : null}

        {itemsError ? (
          <Text
            accessibilityRole="alert"
            testID="saved-meal-items-error"
            style={[TYPE_ROLES.caption, { color: spectrum.dangerText }]}
          >
            {itemsError}
          </Text>
        ) : null}

        {items.length === 0 ? (
          <EmptyState
            testID="saved-meal-items-empty"
            title="No food items yet"
            description={`Add foods from your Custom Foods or Open Food Facts (1–${MAX_SAVED_MEAL_ITEMS} items).`}
          />
        ) : (
          <View style={[styles.list, { borderColor: derived.line }]}>
            {items.map((item, index) => {
              const grams = parseQuantityGrams(item.quantityInput);
              const testID = `saved-meal-item-${index}`;

              return (
                <View
                  key={item.localId}
                  testID={testID}
                  style={[
                    styles.row,
                    index > 0 && { borderTopWidth: LINE_WIDTH, borderTopColor: derived.line },
                  ]}
                >
                  <View style={styles.rowHeader}>
                    <View style={styles.identity}>
                      <Text
                        testID={`${testID}-name`}
                        style={[TYPE_ROLES.label, { color: palette.ink }]}
                      >
                        {item.foodName}
                      </Text>
                      {item.brand ? (
                        <Text style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}>
                          {item.brand}
                        </Text>
                      ) : null}
                    </View>
                    <Text
                      testID={`${testID}-badge`}
                      style={[TYPE_ROLES.micro, { color: palette.inkSecondary }]}
                    >
                      {item.sourceType === 'custom' ? 'Custom' : 'Open Food Facts'}
                    </Text>
                  </View>

                  <Text
                    testID={`${testID}-macros`}
                    style={[TYPE_ROLES.caption, { color: palette.inkSecondary }]}
                  >
                    {grams === null
                      ? 'Enter valid grams (0.1–5,000 g)'
                      : formatMacroSummary(computeScaledTotals(per100g(item), grams))}
                  </Text>

                  <TextField
                    testID={`${testID}-quantity`}
                    label="Quantity (g)"
                    accessibilityLabel={`Quantity of ${item.foodName} in grams`}
                    keyboardType="decimal-pad"
                    placeholder="100"
                    helperText="0.1–5,000 g (dot or comma)"
                    value={item.quantityInput}
                    onChangeText={(text) => onQuantityChange(item.localId, text)}
                    error={quantityErrors[item.localId]}
                    editable={!disabled}
                  />

                  <View style={styles.actions}>
                    <Button
                      testID={`${testID}-move-up`}
                      label="Move up"
                      accessibilityLabel={`Move ${item.foodName} up`}
                      variant="ghost"
                      size="sm"
                      disabled={disabled || index === 0}
                      onPress={() => onMoveItem(index, -1)}
                    />
                    <Button
                      testID={`${testID}-move-down`}
                      label="Move down"
                      accessibilityLabel={`Move ${item.foodName} down`}
                      variant="ghost"
                      size="sm"
                      disabled={disabled || index === items.length - 1}
                      onPress={() => onMoveItem(index, 1)}
                    />
                    <Button
                      testID={`${testID}-remove`}
                      label="Remove"
                      accessibilityLabel={`Remove ${item.foodName}`}
                      variant="danger"
                      size="sm"
                      disabled={disabled}
                      onPress={() => onRemoveItem(item.localId)}
                    />
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: SPACING.xxl,
  },
  section: {
    gap: SPACING.md,
  },
  // Wraps at large text sizes instead of truncating a number.
  rollup: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.md,
    paddingVertical: SPACING.md,
    borderTopWidth: LINE_WIDTH,
    borderBottomWidth: LINE_WIDTH,
  },
  rollupCell: {
    flexGrow: 1,
    gap: SPACING.xs,
  },
  rollupLabel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  dot: {
    width: SPACING.sm,
    height: SPACING.sm,
    borderRadius: RADIUS.pill,
  },
  header: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  capNotice: {
    borderWidth: LINE_WIDTH,
    borderRadius: RADIUS.control,
    padding: SPACING.lg,
  },
  list: {
    borderTopWidth: LINE_WIDTH,
    borderBottomWidth: LINE_WIDTH,
  },
  row: {
    paddingVertical: SPACING.lg,
    gap: SPACING.sm,
  },
  rowHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  identity: {
    flexGrow: 1,
    flexShrink: 1,
    gap: SPACING.xs,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
});
