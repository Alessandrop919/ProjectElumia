// First Light Home (US-0030, US-0008): each request has its own skeleton and error.
import {
  getNutritionDiaryDay,
  getWeeklyObservatoryBriefing,
  getWorkoutSummary,
  listWorkouts,
  listWorkoutTemplates,
} from '@elumia/api-client';
import { type Href, useFocusEffect, useNavigation, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';

import { useAuth } from '@/features/auth/AuthProvider';
import { DaySection } from '@/features/home/DaySection';
import { HomeHeader } from '@/features/home/HomeHeader';
import { MealsSection } from '@/features/home/MealsSection';
import { TrendSection } from '@/features/home/TrendSection';
import { WeekSection } from '@/features/home/WeekSection';
import { WorkoutSection } from '@/features/home/WorkoutSection';
import { useDiaryChanges } from '@/features/nutrition/diary-changes';
import { isValidIsoDate } from '@/features/nutrition/formatting';
import { openNutritionDiary } from '@/features/nutrition/open-nutrition-diary';
import { HOME_SESSIONS } from '@/features/workouts/exercise-trend';
import { apiClient } from '@/lib/api';
import { useFocusLoad } from '@/lib/useFocusLoad';
import { quickLogMoment } from '@/ui/shell/QuickLogSheet';
import { Screen } from '@/ui/shell/Screen';

const loadDiary = () => getNutritionDiaryDay({ client: apiClient });
const loadBriefing = () => getWeeklyObservatoryBriefing({ client: apiClient });
const loadSummary = () => getWorkoutSummary({ client: apiClient });
const loadTemplates = () => listWorkoutTemplates({ client: apiClient });
const loadSessions = () =>
  listWorkouts({ client: apiClient, query: { limit: HOME_SESSIONS } });

export default function HomeScreen() {
  const router = useRouter();
  const navigation = useNavigation();
  const { me } = useAuth();
  const profile = me?.profile ?? null;
  const unitSystem = profile?.unit_system ?? 'metric';

  // Read again on every focus, so a screen left open over midnight moves to the new day.
  const [now, setNow] = useState(() => new Date());
  useFocusEffect(useCallback(() => setNow(new Date()), []));
  const today = quickLogMoment(now, profile?.timezone).date;

  // `null` follows today; a chosen past day stays across tab switches until returning to today or restarting.
  const [chosenDate, setChosenDate] = useState<string | null>(null);
  const selectDate = useCallback(
    (next: string | null) => {
      setChosenDate(next === null || !isValidIsoDate(next) || next >= today ? null : next);
    },
    [today],
  );

  const diary = useFocusLoad(
    loadDiary,
    'Unable to load daily nutrition. Check your connection and try again.',
  );
  const templates = useFocusLoad(
    loadTemplates,
    'Unable to load your templates. Check your connection and try again.',
  );
  const briefing = useFocusLoad(
    loadBriefing,
    'Unable to load your weekly alignment. Check your connection and try again.',
  );
  const summary = useFocusLoad(
    loadSummary,
    'Unable to load your weekly summary. Check your connection and try again.',
  );

  const sessions = useFocusLoad(
    loadSessions,
    'Unable to load your sessions. Check your connection and try again.',
  );

  // The quick log sheet adds and undoes entries without taking focus from this screen.
  useDiaryChanges(diary.reload);
  useDiaryChanges(briefing.reload);

  // `withAnchor` puts the tab's first screen under the route, so Back and the tab stay usable.
  const open = (href: string) => router.navigate(href as Href, { withAnchor: true });
  const openSession = (sessionId: string) => open(`/(app)/workouts/${sessionId}`);

  return (
    <Screen
      testID="home-screen"
      side={
        <>
          <WorkoutSection
            templates={templates.data}
            summary={summary.data}
            loading={templates.loading || summary.loading}
            // The summary reports its own error in the week section.
            error={templates.error}
            retry={templates.retry}
            now={now}
            timeZone={profile?.timezone}
            unitSystem={unitSystem}
            onStart={(templateId) => open(`/(app)/workouts/templates/${templateId}/start`)}
            onOpenSession={openSession}
            onLogWorkout={() => open('/(app)/workouts/new')}
          />
          <WeekSection
            briefing={briefing}
            summary={summary}
            unitSystem={unitSystem}
            onOpenBriefing={() => router.navigate('/(app)/home/weekly-briefing' as Href)}
            onOpenSession={openSession}
          />
          <MealsSection
            data={diary.data}
            loading={diary.loading}
            error={diary.error}
            retry={diary.retry}
            onOpenMeal={(meal, date) =>
              open(`/(app)/nutrition/meal?date=${date}&slot=${meal}&from=home`)
            }
            onLogFood={(meal, date) => open(`/(app)/nutrition/lookup?date=${date}&slot=${meal}`)}
            onOpenDiary={() => openNutritionDiary(router, navigation.getParent()?.getState())}
          />
          <TrendSection
            sessions={sessions.data?.items ?? null}
            loading={sessions.loading}
            error={sessions.error}
            retry={sessions.retry}
            unitSystem={unitSystem}
            onOpen={(exerciseId) => open(`/(app)/workouts/insights/${exerciseId}`)}
          />
        </>
      }
    >
      <HomeHeader
        selectedDate={chosenDate}
        today={today}
        onSelectDate={selectDate}
        avatarUri={profile?.avatar_url}
        displayName={profile?.display_name ?? ''}
        onOpenProfile={() => router.navigate('/(app)/profile')}
      />
      <DaySection {...diary} onSetTargets={() => open('/(app)/nutrition/targets')} />
    </Screen>
  );
}
