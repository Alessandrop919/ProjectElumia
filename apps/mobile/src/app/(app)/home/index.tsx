// First Light Home (US-0030, US-0008, US-0044): each request has its own skeleton and error.
import {
  getNutritionDiaryDay,
  getWeeklyObservatoryBriefing,
  getWorkoutSummary,
  listWorkouts,
  listWorkoutTemplates,
  type NutritionDiaryDayResponse,
  type WeeklyObservatoryBriefingResponse,
  type WorkoutSessionSummaryResponse,
  type WorkoutSummaryResponse,
  type WorkoutTemplateSummaryResponse,
} from '@elumia/api-client';
import { type Href, useFocusEffect, useNavigation, useRouter } from 'expo-router';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';

import { useAuth } from '@/features/auth/AuthProvider';
import { DaySection } from '@/features/home/DaySection';
import { HomeHeader } from '@/features/home/HomeHeader';
import { MealsSection } from '@/features/home/MealsSection';
import { TrendSection } from '@/features/home/TrendSection';
import { WeekSection, weekStartOf } from '@/features/home/WeekSection';
import { WorkoutSection } from '@/features/home/WorkoutSection';
import { useDiaryChanges } from '@/features/nutrition/diary-changes';
import { isValidIsoDate } from '@/features/nutrition/formatting';
import { openNutritionDiary } from '@/features/nutrition/open-nutrition-diary';
import { HOME_SESSIONS } from '@/features/workouts/exercise-trend';
import { apiClient } from '@/lib/api';
import { useFocusLoad } from '@/lib/useFocusLoad';
import { quickLogMoment } from '@/ui/shell/QuickLogSheet';
import { Screen } from '@/ui/shell/Screen';

const loadTemplates = () => listWorkoutTemplates({ client: apiClient });
const loadSessions = () =>
  listWorkouts({ client: apiClient, query: { limit: HOME_SESSIONS } });

const DIARY_ERROR = 'Unable to load daily nutrition. Check your connection and try again.';
const TEMPLATES_ERROR = 'Unable to load your templates. Check your connection and try again.';
const BRIEFING_ERROR = 'Unable to load your weekly alignment. Check your connection and try again.';
const SUMMARY_ERROR = 'Unable to load your weekly summary. Check your connection and try again.';
const SESSIONS_ERROR = 'Unable to load your sessions. Check your connection and try again.';
const NOOP = () => {};

interface LoadState<TKey, TData> {
  key: TKey;
  data: TData | null;
  loading: boolean;
  error: string | null;
  retry: () => void;
}

interface RequestResult<T> {
  data?: T;
  error?: unknown;
  response?: { status: number };
}

/**
 * Loads one resource via `useFocusLoad`, keyed by `loadKey` so switching days or weeks resets
 * to the loading state immediately and ignores late answers from earlier choices.
 */
function FocusQueryLoad<TKey, TData>({
  loadKey,
  request,
  errorMessage,
  reloadOnDiaryChange = false,
  onChange,
}: {
  loadKey: TKey;
  request: () => Promise<RequestResult<TData>>;
  errorMessage: string;
  reloadOnDiaryChange?: boolean;
  onChange: (state: LoadState<TKey, TData>) => void;
}) {
  const { data, loading, error, retry, reload } = useFocusLoad(request, errorMessage);
  useDiaryChanges(reloadOnDiaryChange ? reload : NOOP);

  const retryRef = useRef(retry);
  useLayoutEffect(() => {
    retryRef.current = retry;
  });
  useLayoutEffect(() => {
    onChange({
      key: loadKey,
      data,
      loading,
      error,
      retry: () => retryRef.current(),
    });
  }, [loadKey, data, loading, error, onChange]);

  return null;
}

function readLoadState<TKey, TData>(
  loaded: LoadState<TKey, TData> | null,
  activeKey: TKey,
): Omit<LoadState<TKey, TData>, 'key'> {
  const current = loaded?.key === activeKey ? loaded : null;
  return {
    data: current?.data ?? null,
    loading: current ? current.loading : true,
    error: current?.error ?? null,
    retry: current?.retry ?? NOOP,
  };
}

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
  const activeChosenDate = chosenDate !== null && chosenDate < today ? chosenDate : null;
  const isPastDay = activeChosenDate !== null;
  const weekStart = activeChosenDate ? weekStartOf(activeChosenDate) : null;
  const selectDate = useCallback(
    (next: string | null) => {
      setChosenDate(next === null || !isValidIsoDate(next) || next >= today ? null : next);
    },
    [today],
  );

  const diaryRequest = useCallback(
    () =>
      getNutritionDiaryDay({
        client: apiClient,
        query: activeChosenDate ? { date: activeChosenDate } : undefined,
      }),
    [activeChosenDate],
  );
  const briefingRequest = useCallback(
    () =>
      getWeeklyObservatoryBriefing({
        client: apiClient,
        query: weekStart ? { week_start: weekStart } : undefined,
      }),
    [weekStart],
  );
  const summaryRequest = useCallback(
    () =>
      getWorkoutSummary({
        client: apiClient,
        query: weekStart ? { week_start: weekStart } : undefined,
      }),
    [weekStart],
  );

  const [loadedDiary, setLoadedDiary] = useState<LoadState<string | null, NutritionDiaryDayResponse> | null>(null);
  const [loadedBriefing, setLoadedBriefing] =
    useState<LoadState<string | null, WeeklyObservatoryBriefingResponse> | null>(null);
  const [loadedSummary, setLoadedSummary] =
    useState<LoadState<string | null, WorkoutSummaryResponse> | null>(null);
  const [loadedTemplates, setLoadedTemplates] =
    useState<LoadState<boolean, WorkoutTemplateSummaryResponse[]> | null>(null);
  const [loadedSessions, setLoadedSessions] =
    useState<LoadState<boolean, { items: WorkoutSessionSummaryResponse[] }> | null>(null);

  const diary = readLoadState(loadedDiary, activeChosenDate);
  const briefing = readLoadState(loadedBriefing, weekStart);
  const summary = readLoadState(loadedSummary, weekStart);
  const templates = readLoadState(loadedTemplates, isPastDay);
  const sessions = readLoadState(loadedSessions, isPastDay);

  const dayBriefing = activeChosenDate
    ? briefing.data?.days?.find(({ date }) => date === activeChosenDate)
    : undefined;
  const dayWorkouts = activeChosenDate
    ? briefing.data
      ? (dayBriefing?.workouts ?? [])
      : null
    : undefined;

  // `withAnchor` puts the tab's first screen under the route, so Back and the tab stay usable.
  const open = (href: string) => router.navigate(href as Href, { withAnchor: true });
  const openSession = (sessionId: string) => open(`/(app)/workouts/${sessionId}`);

  return (
    <>
      <FocusQueryLoad
        key={`diary:${activeChosenDate ?? 'today'}`}
        loadKey={activeChosenDate}
        request={diaryRequest}
        errorMessage={DIARY_ERROR}
        reloadOnDiaryChange
        onChange={setLoadedDiary}
      />
      <FocusQueryLoad
        key={`briefing:${weekStart ?? 'current'}`}
        loadKey={weekStart}
        request={briefingRequest}
        errorMessage={BRIEFING_ERROR}
        reloadOnDiaryChange
        onChange={setLoadedBriefing}
      />
      <FocusQueryLoad
        key={`summary:${weekStart ?? 'current'}`}
        loadKey={weekStart}
        request={summaryRequest}
        errorMessage={SUMMARY_ERROR}
        onChange={setLoadedSummary}
      />
      {!isPastDay && (
        <>
          <FocusQueryLoad
            key="templates:today"
            loadKey={false}
            request={loadTemplates}
            errorMessage={TEMPLATES_ERROR}
            onChange={setLoadedTemplates}
          />
          <FocusQueryLoad
            key="sessions:today"
            loadKey={false}
            request={loadSessions}
            errorMessage={SESSIONS_ERROR}
            onChange={setLoadedSessions}
          />
        </>
      )}
      <Screen
        testID="home-screen"
        side={
          <>
            <WorkoutSection
              templates={templates.data}
              summary={summary.data}
              loading={isPastDay ? briefing.loading : templates.loading || summary.loading}
              // On today, the summary reports its own error in the week section.
              error={isPastDay ? briefing.error : templates.error}
              retry={isPastDay ? briefing.retry : templates.retry}
              now={now}
              timeZone={profile?.timezone}
              unitSystem={unitSystem}
              isPastDay={isPastDay}
              dayWorkouts={dayWorkouts}
              onStart={(templateId) => open(`/(app)/workouts/templates/${templateId}/start`)}
              onOpenSession={openSession}
              onLogWorkout={() => open('/(app)/workouts/new')}
            />
            <WeekSection
              briefing={briefing}
              summary={summary}
              unitSystem={unitSystem}
              selectedDate={activeChosenDate}
              today={today}
              onOpenBriefing={() =>
                router.navigate(
                  (weekStart
                    ? `/(app)/home/weekly-briefing?week_start=${weekStart}`
                    : '/(app)/home/weekly-briefing') as Href,
                )
              }
              onOpenSession={openSession}
            />
            <MealsSection
              data={diary.data}
              loading={diary.loading}
              error={diary.error}
              retry={diary.retry}
              isPastDay={isPastDay}
              onOpenMeal={(meal, date) =>
                open(`/(app)/nutrition/meal?date=${date}&slot=${meal}&from=home`)
              }
              onLogFood={(meal, date) => open(`/(app)/nutrition/lookup?date=${date}&slot=${meal}`)}
              onOpenDiary={(date) =>
                openNutritionDiary(
                  router,
                  navigation.getParent()?.getState(),
                  date ?? activeChosenDate ?? undefined,
                )
              }
            />
            {!isPastDay && (
              <TrendSection
                sessions={sessions.data?.items ?? null}
                loading={sessions.loading}
                error={sessions.error}
                retry={sessions.retry}
                unitSystem={unitSystem}
                onOpen={(exerciseId) => open(`/(app)/workouts/insights/${exerciseId}`)}
              />
            )}
          </>
        }
      >
        <HomeHeader
          selectedDate={activeChosenDate}
          today={today}
          onSelectDate={selectDate}
          avatarUri={profile?.avatar_url}
          displayName={profile?.display_name ?? ''}
          onOpenProfile={() => router.navigate('/(app)/profile')}
        />
        <DaySection
          {...diary}
          isPastDay={isPastDay}
          onSetTargets={() => open('/(app)/nutrition/targets')}
        />
      </Screen>
    </>
  );
}
