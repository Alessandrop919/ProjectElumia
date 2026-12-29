// Weekly Briefing (US-0031, US-0044 AC-5): header, week navigation, the sections of one week,
// and the targets sheet. Each week loads through its own `WeekLoad`.
import type { WeeklyObservatoryBriefingResponse } from '@elumia/api-client';
import { getWeeklyObservatoryBriefing } from '@elumia/api-client';
import { type Href, useNavigation, useRouter } from 'expo-router';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/features/auth/AuthProvider';
import { useDiaryChanges } from '@/features/nutrition/diary-changes';
import { isValidIsoDate, stepIsoDate } from '@/features/nutrition/formatting';
import { openNutritionDiary } from '@/features/nutrition/open-nutrition-diary';
import { BriefingTargetsSheet } from '@/features/observatory/BriefingTargetsSheet';
import { DaysSection } from '@/features/observatory/DaysSection';
import { PillarsSection } from '@/features/observatory/PillarsSection';
import { ScoreSection } from '@/features/observatory/ScoreSection';
import { weekText } from '@/features/observatory/week-text';
import { useTheme } from '@/features/theme/ThemeProvider';
import { openHistory } from '@/features/workouts/open-history';
import { apiClient } from '@/lib/api';
import { useFocusLoad } from '@/lib/useFocusLoad';
import { Button } from '@/ui/primitives/Button';
import { IconButton } from '@/ui/primitives/IconButton';
import { LoadError } from '@/ui/primitives/LoadError';
import { Skeleton, SkeletonGroup } from '@/ui/primitives/Skeleton';
import { quickLogMoment } from '@/ui/shell/QuickLogSheet';
import { Screen } from '@/ui/shell/Screen';
import { SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

const BRIEFING_ERROR = 'Unable to load your weekly briefing. Check your connection and try again.';
const FIRST_WEEK_START = '2000-01-03';

function weekStartOf(isoDate: string): string {
  const day = new Date(`${isoDate}T00:00:00Z`).getUTCDay();
  return stepIsoDate(isoDate, -((day + 6) % 7));
}

function parseInitialWeekStart(raw: string | undefined, today: string): string | null {
  if (!raw) {
    return null;
  }
  const trimmed = raw.trim();
  if (!isValidIsoDate(trimmed)) {
    return null;
  }
  if (new Date(`${trimmed}T00:00:00Z`).getUTCDay() !== 1) {
    return null;
  }
  const currentMonday = weekStartOf(today);
  if (trimmed < FIRST_WEEK_START || trimmed > currentMonday) {
    return null;
  }
  return trimmed;
}

interface WeekState {
  week: string | null;
  data: WeeklyObservatoryBriefingResponse | null;
  loading: boolean;
  error: string | null;
  retry: () => void;
}

/**
 * Loads one week and reports it. It is mounted anew for each week (`key`), because
 * `useFocusLoad` keeps the last data when its request changes. It draws nothing, so that the
 * header and the week navigation stay mounted, with their focus, across weeks.
 */
function WeekLoad({
  week,
  onChange,
}: {
  week: string | null;
  onChange: (state: WeekState) => void;
}) {
  const request = useCallback(
    () =>
      getWeeklyObservatoryBriefing({
        client: apiClient,
        query: week ? { week_start: week } : undefined,
      }),
    [week],
  );
  const { data, loading, error, retry, reload } = useFocusLoad(request, BRIEFING_ERROR);
  useDiaryChanges(reload);

  const retryRef = useRef(retry);
  useLayoutEffect(() => {
    retryRef.current = retry;
  });
  useLayoutEffect(() => {
    onChange({ week, data, loading, error, retry: () => retryRef.current() });
  }, [week, data, loading, error, onChange]);

  return null;
}

export function WeeklyBriefingView({
  onBack,
  initialWeekStart,
}: {
  onBack: () => void;
  /** Optional Monday (`YYYY-MM-DD`) to open on; invalid or missing opens today's week. */
  initialWeekStart?: string;
}) {
  const router = useRouter();
  const navigation = useNavigation();
  const { palette } = useTheme().firstLight;
  const { me } = useAuth();
  const unitSystem = me?.profile?.unit_system ?? 'metric';
  const todayDate = quickLogMoment(new Date(), me?.profile?.timezone).date;
  const todayWeek = weekStartOf(todayDate);
  const parsedInitialWeek = parseInitialWeekStart(initialWeekStart, todayDate);

  // `null` is the current week: the server resolves it in the user's timezone.
  const [week, setWeek] = useState<string | null>(() => parsedInitialWeek);
  const [prevInitialWeek, setPrevInitialWeek] = useState<string | null>(parsedInitialWeek);
  if (parsedInitialWeek !== prevInitialWeek) {
    setPrevInitialWeek(parsedInitialWeek);
    setWeek(parsedInitialWeek);
  }
  const [currentWeek, setCurrentWeek] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<WeekState | null>(null);
  const [editingTargets, setEditingTargets] = useState(false);

  const report = useCallback((state: WeekState) => {
    setLoaded(state);
    if (state.data?.is_current_week) {
      setCurrentWeek(state.data.week_start_date);
    }
  }, []);

  // What was reported for another week is never shown.
  const state = loaded?.week === week ? loaded : null;
  const data = state?.data ?? null;
  const loading = !state || (state.loading && !data);
  const weekStart = data?.week_start_date ?? week ?? currentWeek;
  const thisYear = Number(todayDate.slice(0, 4));
  const isCurrentWeek =
    week === null ||
    Boolean(data?.is_current_week) ||
    (currentWeek !== null ? week >= currentWeek : week >= todayWeek);

  const changeWeek = (days: number) => {
    if (!weekStart) {
      return;
    }
    const next = stepIsoDate(weekStart, days);
    const knownCurrent = currentWeek ?? todayWeek;
    setWeek(next >= knownCurrent ? null : next);
  };

  // `withAnchor` puts the tab's first screen under the route, so Back and the tab stay usable.
  const open = (href: string) => router.navigate(href as Href, { withAnchor: true });
  // The briefing lives in the Home stack: the other tabs' stacks are in the parent state.
  const openWorkoutsHistory = () => openHistory(router, navigation.getParent()?.getState());
  const openDiary = (date: string) =>
    openNutritionDiary(router, navigation.getParent()?.getState(), date);
  const logFood = () => {
    const { date, slot } = quickLogMoment(new Date(), me?.profile?.timezone);
    open(`/(app)/nutrition/lookup?date=${date}&slot=${slot}`);
  };

  return (
    <>
      <WeekLoad key={week ?? 'current'} week={week} onChange={report} />
      <Screen
        testID="weekly-briefing-screen"
        // Always there, so the two columns do not move while a week loads or fails.
        side={
          <>
            {data ? (
              <DaysSection
                data={data}
                onOpenWorkout={(id) => open(`/(app)/workouts/${id}`)}
                onOpenExternalActivity={(id) => open(`/(app)/workouts/external/${id}`)}
                onOpenHistory={openWorkoutsHistory}
                onOpenDiary={openDiary}
              />
            ) : loading ? (
              <>
                <Skeleton width="30%" height={27} />
                <Skeleton height={72} />
                <Skeleton height={120} />
              </>
            ) : null}
          </>
        }
      >
        <View style={styles.header}>
          <IconButton
            testID="weekly-briefing-back-button"
            icon="back"
            label="Back"
            onPress={onBack}
          />
          <Text
            accessibilityRole="header"
            style={[TYPE_ROLES.heading, styles.grow, { color: palette.ink }]}
          >
            Weekly Briefing
          </Text>
          <Button
            testID="weekly-briefing-targets-button"
            variant="secondary"
            label="Targets"
            onPress={() => setEditingTargets(true)}
          />
        </View>

        <View style={styles.weekRow}>
          <IconButton
            testID="weekly-briefing-previous-button"
            icon="back"
            label="Previous week"
            disabled={!weekStart}
            onPress={() => changeWeek(-7)}
          />
          <View aria-live="polite" style={styles.grow}>
            {isCurrentWeek && (
              <Text style={[TYPE_ROLES.label, styles.centered, { color: palette.ink }]}>
                This week
              </Text>
            )}
            {weekStart && (
              <Text
                testID="weekly-briefing-dates"
                style={[TYPE_ROLES.caption, styles.centered, { color: palette.inkSecondary }]}
              >
                {weekText(weekStart, stepIsoDate(weekStart, 6), thisYear)}
              </Text>
            )}
          </View>
          <IconButton
            testID="weekly-briefing-next-button"
            icon="next"
            label="Next week"
            disabled={isCurrentWeek}
            onPress={() => changeWeek(7)}
          />
        </View>

        <LoadError
          testID="weekly-briefing-error"
          message={state?.error ?? null}
          onRetry={() => state?.retry()}
        />

        {!data && loading ? (
          <SkeletonGroup
            testID="weekly-briefing-loading"
            label="Loading the week"
            style={styles.skeleton}
          >
            <Skeleton width="40%" height={78} />
            <Skeleton height={120} />
            <Skeleton height={100} />
            <Skeleton height={100} />
          </SkeletonGroup>
        ) : null}

        {data ? (
          <>
            <ScoreSection
              data={data}
              onLogWorkout={() => open('/(app)/workouts/new')}
              onLogFood={logFood}
            />
            <PillarsSection
              data={data}
              unitSystem={unitSystem}
              onSetTargets={() => open('/(app)/nutrition/targets')}
              onConnectRecovery={() => open('/(app)/profile/integrations')}
            />
          </>
        ) : null}
      </Screen>
      <BriefingTargetsSheet
        visible={editingTargets}
        onClose={() => setEditingTargets(false)}
        onSaved={() => {
          setEditingTargets(false);
          state?.retry();
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  // Wraps, so large text puts `Targets` on a new line instead of cutting the title.
  header: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: SPACING.md,
  },
  grow: {
    flexGrow: 1,
    flexShrink: 1,
  },
  weekRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  centered: {
    textAlign: 'center',
  },
  skeleton: {
    gap: SPACING.lg,
  },
});
