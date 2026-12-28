import { type Href, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect } from 'react';

import { firstRouteParam, isMealSlot, isValidIsoDate } from '@/features/nutrition/formatting';
import { MealView } from '@/features/nutrition/MealView';

export default function NutritionMealScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ date?: string | string[]; slot?: string | string[] }>();

  const rawDate = firstRouteParam(params.date).trim();
  const rawSlot = firstRouteParam(params.slot).trim();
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

  if (!valid) {
    return null;
  }

  const goBack = () => {
    if (typeof router.canGoBack === 'function' ? router.canGoBack() : false) {
      router.back();
    } else {
      router.replace(diaryHref);
    }
  };

  return <MealView date={rawDate} slot={rawSlot} onBack={goBack} />;
}
