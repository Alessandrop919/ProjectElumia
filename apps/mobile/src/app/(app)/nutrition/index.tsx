import { useLocalSearchParams, useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { ScreenContainer } from '@/components/ScreenContainer';
import { SegmentedControl } from '@/components/SegmentedControl';
import { CustomFoodsPanel } from '@/features/nutrition/CustomFoodsPanel';
import { DiaryPanel } from '@/features/nutrition/DiaryPanel';
import { isMealSlot, isValidIsoDate } from '@/features/nutrition/formatting';
import { SavedMealsPanel } from '@/features/nutrition/SavedMealsPanel';
import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES, TABULAR_NUMS } from '@/features/theme/tokens';

type NutritionView = 'diary' | 'meals' | 'foods';

const VIEW_OPTIONS = [
  { value: 'diary', label: 'Diary' },
  { value: 'meals', label: 'Meals' },
  { value: 'foods', label: 'Foods' },
] as const;

export default function NutritionScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  // Route parameter, not state: this screen stays mounted and cross-tab links must reset it.
  const params = useLocalSearchParams<{
    view?: string;
    date?: string;
    apply_date?: string;
    apply_slot?: string;
  }>();
  const view: NutritionView =
    params.view === 'meals' || params.view === 'foods' ? params.view : 'diary';
  const activeDate = params.date && isValidIsoDate(params.date) ? params.date : undefined;
  const applyDate =
    params.apply_date && isValidIsoDate(params.apply_date) ? params.apply_date : undefined;
  const applySlot = isMealSlot(params.apply_slot) ? params.apply_slot : undefined;

  return (
    <ScreenContainer centered={false} testID="nutrition-screen">
      <View style={styles.header}>
        <View style={styles.titleBlock}>
          <Text style={[styles.kicker, { color: colors.inkMuted }]}>
            PRECISION LOG // NUTRITION
          </Text>
          <Text accessibilityRole="header" style={[styles.title, { color: colors.inkPrimary }]}>
            Nutrition
          </Text>
        </View>
      </View>

      <SegmentedControl<NutritionView>
        accessibilityLabel="Nutrition view"
        value={view}
        onChange={(next) => {
          if (params.apply_date || params.apply_slot) {
            router.setParams({
              view: next,
              apply_date: undefined,
              apply_slot: undefined,
            });
          } else {
            router.setParams({ view: next });
          }
        }}
        options={VIEW_OPTIONS}
        testID="nutrition-view"
      />

      {view === 'diary' ? (
        <DiaryPanel
          initialDate={params.date}
          onDateChange={(nextDate) => router.setParams({ date: nextDate })}
          onApplyMeal={(nextApplyDate, nextApplySlot) =>
            router.setParams({ view: 'meals', apply_date: nextApplyDate, apply_slot: nextApplySlot })
          }
        />
      ) : view === 'meals' ? (
        <SavedMealsPanel
          activeDate={activeDate}
          applyDate={applyDate}
          applySlot={applySlot}
          onClearApplyTarget={() =>
            router.setParams({
              apply_date: undefined,
              apply_slot: undefined,
            })
          }
          onApplied={(appliedDate) =>
            router.setParams({
              view: 'diary',
              date: appliedDate,
              apply_date: undefined,
              apply_slot: undefined,
            })
          }
        />
      ) : (
        <CustomFoodsPanel />
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  titleBlock: {
    flexGrow: 1,
    gap: 2,
  },
  kicker: {
    fontFamily: FONT_FAMILIES.monoMedium,
    fontSize: 10,
    lineHeight: 14,
    letterSpacing: 0.7,
    ...TABULAR_NUMS,
  },
  title: {
    fontFamily: FONT_FAMILIES.sansSemiBold,
    fontSize: 22,
    lineHeight: 28,
  },
});
