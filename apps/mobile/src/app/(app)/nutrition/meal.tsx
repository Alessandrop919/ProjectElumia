import { type Href, useFocusEffect, useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useCallback, useEffect } from 'react';
import { BackHandler, Platform } from 'react-native';

import { firstRouteParam, isMealSlot, isValidIsoDate } from '@/features/nutrition/formatting';
import { MealView } from '@/features/nutrition/MealView';

const HOME_HREF = '/(app)/home' as Href;

export default function NutritionMealScreen() {
  const router = useRouter();
  const navigation = useNavigation();
  const params = useLocalSearchParams<{
    date?: string | string[];
    slot?: string | string[];
    from?: string | string[];
  }>();

  const rawDate = firstRouteParam(params.date).trim();
  const rawSlot = firstRouteParam(params.slot).trim();
  const from = firstRouteParam(params.from).trim();
  const fromHome = from === 'home';
  const validDate = isValidIsoDate(rawDate);
  const validSlot = isMealSlot(rawSlot);
  const valid = validDate && validSlot;
  const diaryHref = (
    validDate ? `/(app)/nutrition?view=diary&date=${rawDate}` : '/(app)/nutrition?view=diary'
  ) as Href;

  useEffect(() => {
    if (!valid) {
      router.replace(diaryHref);
    }
  }, [valid, diaryHref, router]);

  const hasNutritionStackHistory = useCallback(() => {
    const stack = navigation.getState?.();
    if (stack) {
      return stack.index > 0;
    }
    return typeof router.canGoBack === 'function' ? router.canGoBack() : false;
  }, [navigation, router]);

  const goBack = useCallback(() => {
    const hasStackHistory = hasNutritionStackHistory();
    if (fromHome) {
      // Opened from Home with `withAnchor`; drop the meal above Diary before returning.
      if (hasStackHistory && typeof router.dismissAll === 'function') {
        router.dismissAll();
      }
      router.navigate(HOME_HREF);
      return;
    }
    if (hasStackHistory) {
      router.back();
    } else {
      router.replace(diaryHref);
    }
  }, [diaryHref, fromHome, hasNutritionStackHistory, router]);

  useFocusEffect(
    useCallback(() => {
      // react-native-web has no BackHandler and logs an error when it is used.
      if (!valid || Platform.OS === 'web') {
        return;
      }
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        if (fromHome) {
          goBack();
          return true;
        }
        if (!hasNutritionStackHistory()) {
          goBack();
          return true;
        }
        return false;
      });
      return () => subscription.remove();
    }, [fromHome, goBack, hasNutritionStackHistory, valid]),
  );

  if (!valid) {
    return null;
  }

  return <MealView date={rawDate} slot={rawSlot} onBack={goBack} />;
}
