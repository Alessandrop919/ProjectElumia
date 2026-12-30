// First Light meal entry row with food photo: US-0041 AC-2.
import type { NutritionDiaryEntryResponse } from '@elumia/api-client';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { FoodThumb } from '@/features/nutrition/FoodThumb';
import {
  formatKcal,
  formatKcalValue,
  formatMacroGrams,
  formatMacroValue,
  formatQuantityGrams,
} from '@/features/nutrition/formatting';
import { useTheme } from '@/features/theme/ThemeProvider';
import { Icon } from '@/ui/primitives/Icon';
import { focusRing, NO_OUTLINE, useFocusVisible } from '@/ui/primitives/states';
import { LINE_WIDTH, MIN_TOUCH_TARGET, SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

export interface MealEntryRowProps {
  entry: NutritionDiaryEntryResponse;
  onPress: () => void;
}

/** Displays one logged food entry with its photo, macros, and calories. */
export function MealEntryRow({ entry, onPress }: MealEntryRowProps) {
  const { palette, derived } = useTheme().firstLight;
  const { focusVisible, focusProps } = useFocusVisible();
  const testID = `diary-entry-${entry.id}`;
  const source = entry.source_type === 'custom' ? 'Custom' : 'Open Food Facts';
  const quantity = formatQuantityGrams(entry.quantity_g);
  const { calories_kcal, protein_g, carbs_g, fat_g } = entry.consumed;
  const detail = [TYPE_ROLES.caption, styles.figures, { color: palette.inkSecondary }];
  const macros = [
    { key: 'protein', name: 'Protein', grams: protein_g },
    { key: 'carbs', name: 'Carbs', grams: carbs_g },
    { key: 'fat', name: 'Fat', grams: fat_g },
  ] as const;

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={[
        `Edit ${entry.food_name}`,
        entry.brand,
        quantity,
        source,
        `${formatKcalValue(calories_kcal)} kilocalories`,
        `protein ${formatMacroValue(protein_g)} grams`,
        `carbs ${formatMacroValue(carbs_g)} grams`,
        `fat ${formatMacroValue(fat_g)} grams`,
      ]
        .filter(Boolean)
        .join(', ')}
      onPress={onPress}
      {...focusProps}
      style={({ pressed }) => [
        styles.entry,
        { borderTopColor: derived.line },
        pressed && { backgroundColor: derived.pressed },
        focusVisible && focusRing(palette.ink),
      ]}
    >
      <FoodThumb testID={`${testID}-thumb`} uri={entry.image_url} />
      <View style={styles.identity}>
        <Text style={[TYPE_ROLES.body, { color: palette.ink }]}>{entry.food_name}</Text>
        <View style={styles.meta}>
          {entry.brand ? <Text style={detail}>{entry.brand}</Text> : null}
          <Text testID={`${testID}-quantity`} style={detail}>
            {quantity}
          </Text>
          <View testID={`${testID}-source`} style={styles.symbol}>
            <Icon
              name={entry.source_type === 'custom' ? 'customFood' : 'onlineFood'}
              size={ICON_SIZE}
              color={palette.inkSecondary}
              label={source}
            />
          </View>
          <View testID={`${testID}-macros`} style={[styles.meta, styles.macros]}>
            {macros.map(({ key, name, grams }) => (
              <View key={key} style={styles.symbol}>
                <Icon name={key} size={ICON_SIZE} color={palette.inkSecondary} label={name} />
                <Text testID={`${testID}-${key}`} style={detail}>
                  {formatMacroGrams(grams)}
                </Text>
              </View>
            ))}
          </View>
        </View>
      </View>
      <Text testID={`${testID}-kcal`} style={[TYPE_ROLES.value, styles.figures, { color: palette.ink }]}>
        {formatKcal(calories_kcal)}
      </Text>
    </Pressable>
  );
}

// The room a food name needs beside its calories; with less, the calories go under.
const ENTRY_WIDTH = 180;
const ICON_SIZE = 16;

const styles = StyleSheet.create({
  figures: {
    fontVariant: ['tabular-nums'],
  },
  entry: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: SPACING.sm,
    minHeight: MIN_TOUCH_TARGET,
    paddingVertical: SPACING.sm,
    borderTopWidth: LINE_WIDTH,
    ...NO_OUTLINE,
  },
  identity: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: ENTRY_WIDTH,
    gap: SPACING.xs,
  },
  meta: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: SPACING.sm,
  },
  macros: {
    flexShrink: 1,
  },
  symbol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
});
