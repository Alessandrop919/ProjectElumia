import { useLocalSearchParams, useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { ObservatoryCard } from '@/components/ObservatoryCard';
import { ScreenContainer } from '@/components/ScreenContainer';
import { SegmentedControl } from '@/components/SegmentedControl';
import { DiaryPanel } from '@/features/nutrition/DiaryPanel';
import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES, TABULAR_NUMS } from '@/features/theme/tokens';

type NutritionView = 'diary' | 'meals' | 'foods';

const VIEW_OPTIONS = [
  { value: 'diary', label: 'Diary' },
  { value: 'meals', label: 'Meals' },
  { value: 'foods', label: 'Foods' },
] as const;

const VIEW_SHELL_COPY: Record<Exclude<NutritionView, 'diary'>, { code: string; title: string; detail: string }> = {
  meals: {
    code: 'NUT.02 // SAVED MEALS',
    title: 'Saved meal templates',
    detail: 'Reusable multi-item meals appear here for one-tap slot application.',
  },
  foods: {
    code: 'NUT.03 // CUSTOM FOODS',
    title: 'Private custom foods',
    detail: 'Owner-isolated custom food definitions and barcodes appear here.',
  },
};

export default function NutritionScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  // Route parameter, not state: this screen stays mounted and cross-tab links must reset it.
  const params = useLocalSearchParams<{ view?: string; date?: string }>();
  const view: NutritionView =
    params.view === 'meals' || params.view === 'foods' ? params.view : 'diary';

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
        onChange={(next) => router.setParams({ view: next })}
        options={VIEW_OPTIONS}
        testID="nutrition-view"
      />

      {view === 'diary' ? (
        <DiaryPanel
          initialDate={params.date}
          onDateChange={(nextDate) => router.setParams({ date: nextDate })}
          onApplyMeal={(applyDate, applySlot) =>
            router.setParams({ view: 'meals', apply_date: applyDate, apply_slot: applySlot })
          }
        />
      ) : (
        <ObservatoryCard code={VIEW_SHELL_COPY[view].code} testID={`nutrition-panel-${view}`}>
          <Text style={[styles.panelTitle, { color: colors.inkPrimary }]}>
            {VIEW_SHELL_COPY[view].title}
          </Text>
          <Text style={[styles.panelDetail, { color: colors.inkSecondary }]}>
            {VIEW_SHELL_COPY[view].detail}
          </Text>
        </ObservatoryCard>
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
  panelTitle: {
    fontFamily: FONT_FAMILIES.sansSemiBold,
    fontSize: 16,
    lineHeight: 22,
  },
  panelDetail: {
    fontFamily: FONT_FAMILIES.sansRegular,
    fontSize: 14,
    lineHeight: 20,
  },
});
