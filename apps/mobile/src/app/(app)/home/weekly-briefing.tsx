import { type Href, useLocalSearchParams, useRouter } from 'expo-router';

import { firstRouteParam } from '@/features/nutrition/formatting';
import { WeeklyBriefingView } from '@/features/observatory/WeeklyBriefingView';

export default function WeeklyBriefingScreen() {
  const router = useRouter();
  const { week_start } = useLocalSearchParams<{ week_start?: string | string[] }>();

  const goBack = () => {
    if (router.canGoBack?.()) {
      router.back();
    } else {
      router.replace('/(app)/home' as Href);
    }
  };

  return (
    <WeeklyBriefingView
      initialWeekStart={firstRouteParam(week_start) || undefined}
      onBack={goBack}
    />
  );
}
