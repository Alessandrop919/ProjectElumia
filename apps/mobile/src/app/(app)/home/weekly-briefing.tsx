import { type Href, useRouter } from 'expo-router';

import { WeeklyBriefingView } from '@/features/observatory/WeeklyBriefingView';

export default function WeeklyBriefingScreen() {
  const router = useRouter();

  const goBack = () => {
    if (router.canGoBack?.()) {
      router.back();
    } else {
      router.replace('/(app)/home' as Href);
    }
  };

  return <WeeklyBriefingView onBack={goBack} />;
}
