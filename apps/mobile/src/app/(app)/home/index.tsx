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
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/features/auth/AuthProvider';
import { DaySection } from '@/features/home/DaySection';
import { MealsSection } from '@/features/home/MealsSection';
import { TrendSection } from '@/features/home/TrendSection';
import { WeekSection } from '@/features/home/WeekSection';
import { WorkoutSection } from '@/features/home/WorkoutSection';
import { useDiaryChanges } from '@/features/nutrition/diary-changes';
import { openNutritionDiary } from '@/features/nutrition/open-nutrition-diary';
import { monthDayText, weekdayOf } from '@/features/observatory/week-text';
import { useTheme } from '@/features/theme/ThemeProvider';
import { HOME_SESSIONS } from '@/features/workouts/exercise-trend';
import { apiClient } from '@/lib/api';
import { useFocusLoad } from '@/lib/useFocusLoad';
import { Avatar } from '@/ui/primitives/Avatar';
import { Logo } from '@/ui/primitives/Logo';
import { focusRing, NO_OUTLINE, useFocusVisible } from '@/ui/primitives/states';
import { quickLogMoment } from '@/ui/shell/QuickLogSheet';
import { Screen } from '@/ui/shell/Screen';
import { RADIUS, SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

const loadDiary = () => getNutritionDiaryDay({ client: apiClient });
const loadBriefing = () => getWeeklyObservatoryBriefing({ client: apiClient });
const loadSummary = () => getWorkoutSummary({ client: apiClient });
const loadTemplates = () => listWorkoutTemplates({ client: apiClient });
const loadSessions = () =>
  listWorkouts({ client: apiClient, query: { limit: HOME_SESSIONS } });

/** Today in `timeZone`, such as "Friday, 25 December". */
function dateText(now: Date, timeZone: string | null | undefined) {
  const { date } = quickLogMoment(now, timeZone);
  return `${weekdayOf(date)}, ${monthDayText(date)}`;
}

export default function HomeScreen() {
  const router = useRouter();
  const navigation = useNavigation();
  const { me } = useAuth();
  const { palette } = useTheme().firstLight;
  const { focusVisible, focusProps } = useFocusVisible();
  const profile = me?.profile ?? null;
  const unitSystem = profile?.unit_system ?? 'metric';

  // Read again on every focus, so a screen left open over midnight moves to the new day.
  const [now, setNow] = useState(() => new Date());
  useFocusEffect(useCallback(() => setNow(new Date()), []));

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
      <View style={styles.header}>
        <Logo testID="home-logo" showWordmark={false} />
        <Text
          accessibilityRole="header"
          style={[TYPE_ROLES.label, styles.date, { color: palette.ink }]}
        >
          {dateText(now, profile?.timezone)}
        </Text>
        <Pressable
          testID="home-open-profile-button"
          accessibilityRole="button"
          accessibilityLabel="Open profile"
          onPress={() => router.navigate('/(app)/profile')}
          {...focusProps}
          style={[styles.avatar, focusVisible && focusRing(palette.ink)]}
        >
          <Avatar
            testID="home-avatar"
            uri={profile?.avatar_url}
            name={profile?.display_name ?? ''}
          />
        </Pressable>
      </View>
      <DaySection {...diary} onSetTargets={() => open('/(app)/nutrition/targets')} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  date: {
    flex: 1,
  },
  avatar: {
    borderRadius: RADIUS.pill,
    ...NO_OUTLINE,
  },
});
