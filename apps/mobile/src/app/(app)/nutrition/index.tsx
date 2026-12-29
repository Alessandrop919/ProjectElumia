import { type Href, useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { CustomFoodsView } from '@/features/nutrition/CustomFoodsView';
import { notifyDiaryChanged, useDiaryChanges } from '@/features/nutrition/diary-changes';
import { DiaryView } from '@/features/nutrition/DiaryView';
import { isMealSlot, isValidIsoDate } from '@/features/nutrition/formatting';
import { SavedMealsView } from '@/features/nutrition/SavedMealsView';
import { useTheme } from '@/features/theme/ThemeProvider';
import { Button } from '@/ui/primitives/Button';
import { SegmentedControl } from '@/ui/primitives/SegmentedControl';
import { Screen } from '@/ui/shell/Screen';
import { MIN_TOUCH_TARGET, SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

type NutritionView = 'diary' | 'meals' | 'foods';

const VIEW_OPTIONS = [
  { value: 'diary', label: 'Diary' },
  { value: 'meals', label: 'Meals' },
  { value: 'foods', label: 'Foods' },
] as const;

export default function NutritionScreen() {
  const router = useRouter();
  const navigation = useNavigation();
  const { palette } = useTheme().firstLight;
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
  // The diary stays mounted behind the other views, so applying a meal must reload it.
  const [diaryReloadKey, setDiaryReloadKey] = useState(0);
  const reloadDiary = useCallback(() => setDiaryReloadKey((key) => key + 1), []);
  useDiaryChanges(reloadDiary);

  const stack = navigation.getState?.();
  const prevRoute = stack && stack.index > 0 ? stack.routes[stack.index - 1] : undefined;
  const fromMeal = prevRoute?.name === 'meal';

  return (
    // Outside `Screen`, so a view switch keeps its day and a late Undo still reaches it.
    <DiaryView
      initialDate={params.date}
      onDateChange={(nextDate) => router.setParams({ date: nextDate })}
      reloadKey={diaryReloadKey}
    >
      {({ main, side }) => (
        <Screen testID="nutrition-screen" side={view === 'diary' ? side : undefined}>
          <View style={styles.header}>
            <Text
              accessibilityRole="header"
              style={[TYPE_ROLES.heading, styles.title, { color: palette.ink }]}
            >
              Nutrition
            </Text>
            {view === 'diary' ? (
              <Button
                testID="diary-targets-button"
                variant="secondary"
                size="sm"
                label="Targets"
                onPress={() => router.push('/(app)/nutrition/targets' as Href)}
              />
            ) : null}
          </View>

          <SegmentedControl<NutritionView>
            testID="nutrition-view"
            label="Nutrition view"
            value={view}
            options={VIEW_OPTIONS}
            onChange={(next) => {
              // A write whose response was lost reports nothing, so coming back reads the day again.
              if (next === 'diary' && view !== 'diary') {
                reloadDiary();
              }
              if (params.apply_date || params.apply_slot) {
                router.setParams({ view: next, apply_date: undefined, apply_slot: undefined });
              } else {
                router.setParams({ view: next });
              }
            }}
          />

          {view === 'diary' ? (
            main
          ) : view === 'meals' ? (
            <SavedMealsView
              activeDate={activeDate}
              applyDate={applyDate}
              applySlot={applySlot}
              onApplied={(appliedDate) => {
                notifyDiaryChanged();
                if (fromMeal) {
                  if (applyDate && applySlot) {
                    router.back();
                  } else {
                    const diaryHref = `/(app)/nutrition?view=diary&date=${appliedDate}` as Href;
                    // Pop the pushed `index` first so `dismissTo` hits root `index(0)` instead of matching itself.
                    if (
                      typeof router.dismiss === 'function' &&
                      typeof router.dismissTo === 'function'
                    ) {
                      router.dismiss(1);
                      router.dismissTo(diaryHref);
                    } else if (typeof router.dismissAll === 'function') {
                      router.dismissAll();
                      router.navigate(diaryHref);
                    } else {
                      router.back();
                    }
                  }
                  return;
                }
                router.setParams({
                  view: 'diary',
                  date: appliedDate,
                  apply_date: undefined,
                  apply_slot: undefined,
                });
              }}
              onUndone={notifyDiaryChanged}
            />
          ) : (
            <CustomFoodsView />
          )}
        </Screen>
      )}
    </DiaryView>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: SPACING.md,
    // The same height with and without the button, so the control below does not move.
    minHeight: MIN_TOUCH_TARGET,
  },
  title: {
    flexGrow: 1,
    flexShrink: 1,
  },
});
