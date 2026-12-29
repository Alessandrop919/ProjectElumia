import type { WeeklyObservatoryBriefingResponse } from '@elumia/api-client';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { useFocusEffect, useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import WeeklyBriefingScreen from '@/app/(app)/home/weekly-briefing';
import { useAuth } from '@/features/auth/AuthProvider';

jest.mock('@/features/auth/AuthProvider', () => ({ useAuth: jest.fn() }));

type Briefing = WeeklyObservatoryBriefingResponse;
type Scores = [train: number | null, fuel: number | null, recov: number | null];

function makeBriefing(
  overrides: Partial<Briefing> = {},
  [train, fuel, recov]: Scores = [75, 82, 60],
  weights: [number, number, number] = [40, 35, 25],
): Briefing {
  const part = { score: null, effective_weight_pct: 0 };
  return {
    timezone: 'UTC',
    week_start_date: '2026-12-21',
    week_end_date: '2026-12-27',
    is_current_week: true,
    alignment_score: 78,
    previous_week_alignment_score: 72,
    delta_vs_previous_week: 6,
    training: {
      score: train,
      effective_weight_pct: weights[0],
      sessions_count: 3,
      weekly_workout_target: 5,
      total_volume_kg: 1000,
      total_distance_km: 10,
      pr_count: 2,
    },
    nutrition: {
      score: fuel,
      effective_weight_pct: weights[1],
      targets_configured: true,
      logged_days: 3,
      elapsed_days: 4,
      avg_calories_kcal: 2100,
      target_calories_kcal: 2000,
      avg_protein_g: 140,
      target_protein_g: 150,
    },
    recovery: {
      score: recov,
      effective_weight_pct: weights[2],
      sleep: { ...part, days_count: 3, avg_minutes: 432 },
      hrv: { ...part, score: 70, days_count: 2, avg_ms: 52, baseline_ms: 48 },
      steps: { ...part, days_count: 4, avg_steps: 8000, daily_step_target: 9000 },
    },
    days: [],
    ...overrides,
  };
}

const PAST = { week_start_date: '2026-12-14', week_end_date: '2026-12-20', is_current_week: false };

function emptyBriefing(overrides: Partial<Briefing> = {}): Briefing {
  const base = makeBriefing({}, [null, null, null], [0, 0, 0]);
  return { ...base, alignment_score: null, delta_vs_previous_week: null, ...overrides };
}

function noHrvScore(hrvMs: number | null): Briefing {
  const base = makeBriefing();
  return {
    ...base,
    recovery: {
      ...base.recovery,
      hrv: { score: null, effective_weight_pct: 0, days_count: 0, avg_ms: null, baseline_ms: null },
    },
    days: [
      {
        date: '2026-12-21',
        status: 'completed',
        alignment_score: null,
        training_score: null,
        nutrition_score: null,
        recovery_score: null,
        workouts: [],
        external_activities: [],
        nutrition: {
          entry_count: 0,
          consumed: { calories_kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 },
        },
        recovery: { hrv_ms: hrvMs, sleep_minutes: null, steps: null, steps_counted: true },
      },
    ],
  };
}

type Day = Briefing['days'][number];

function makeDay(date: string, overrides: Partial<Day> = {}): Day {
  return {
    date,
    status: 'completed',
    alignment_score: 80,
    training_score: null,
    nutrition_score: 80,
    recovery_score: null,
    workouts: [],
    external_activities: [],
    nutrition: {
      entry_count: 2,
      consumed: { calories_kcal: 1850, protein_g: 120, carbs_g: 0, fat_g: 0 },
    },
    recovery: { hrv_ms: 45.4, sleep_minutes: 432, steps: 8000, steps_counted: true },
    ...overrides,
  };
}

const WORKOUT = { duration_seconds: 3600, modalities: ['strength' as const], pr_count: 1 };

const WEEK: Day[] = [
  makeDay('2026-12-21', {
    workouts: [
      { ...WORKOUT, id: 'w1', title: 'Push day' },
      { ...WORKOUT, id: 'w2', title: 'Run', duration_seconds: null },
    ],
    external_activities: [{ record_id: 'x1', activity_type: 'walking', duration_seconds: 1800 }],
  }),
  makeDay('2026-12-22', {
    status: 'in_progress',
    alignment_score: null,
    nutrition_score: null,
    recovery: { hrv_ms: null, sleep_minutes: null, steps: 3000, steps_counted: false },
  }),
  makeDay('2026-12-23', {
    status: 'future',
    alignment_score: null,
    nutrition_score: null,
    recovery: { hrv_ms: null, sleep_minutes: null, steps: null, steps_counted: true },
  }),
];

function makeJsonResponse(status: number, body: unknown): Response {
  const payload = JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: (name: string) => (name.toLowerCase() === 'content-type' ? 'application/json' : null),
    },
    text: async () => payload,
    json: async () => body,
  } as unknown as Response;
}

describe('Weekly Briefing', () => {
  const originalFetch = globalThis.fetch;
  let mockFetch: jest.Mock;
  let mockNavigate: jest.Mock;
  let mockDismissAll: jest.Mock;
  let mockBack: jest.Mock;
  let mockReplace: jest.Mock;
  let canGoBack: boolean;

  beforeEach(() => {
    jest.clearAllMocks();
    // The year in the dates depends on today.
    jest.useFakeTimers({ now: new Date('2026-12-25T12:00:00Z'), advanceTimers: true });
    mockFetch = jest.fn();
    globalThis.fetch = mockFetch as unknown as typeof fetch;
    mockNavigate = jest.fn();
    mockDismissAll = jest.fn();
    mockBack = jest.fn();
    mockReplace = jest.fn();
    canGoBack = true;
    (useRouter as jest.Mock).mockReturnValue({
      navigate: mockNavigate,
      dismissAll: mockDismissAll,
      back: mockBack,
      replace: mockReplace,
      canGoBack: () => canGoBack,
    });
    (useNavigation as jest.Mock).mockReturnValue({ getParent: () => undefined });
    (useLocalSearchParams as jest.Mock).mockReturnValue({});
    (useAuth as jest.Mock).mockReturnValue({ me: { profile: { unit_system: 'metric' } } });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  afterAll(() => {
    globalThis.fetch = originalFetch;
  });

  const text = (testID: string) => screen.getByTestId(testID).props.children;
  const part = (testID: string) => within(screen.getByTestId(`weekly-briefing-${testID}`));
  const requestedUrl = (call: number) => (mockFetch.mock.calls[call][0] as Request).url;
  const press = (testID: string) => fireEvent.press(screen.getByTestId(testID));
  const loaded = () => waitFor(() => screen.getByTestId('weekly-briefing-index'));
  const answer = (status: number, body: unknown) =>
    mockFetch.mockImplementationOnce(async () => makeJsonResponse(status, body));
  const offline = { error: { code: 'unavailable', message: 'Briefing offline.', details: null } };

  /** Keeps the next request open until the returned function answers it. */
  function hold() {
    let resolve!: (response: Response) => void;
    mockFetch.mockImplementationOnce(() => new Promise<Response>((done) => (resolve = done)));
    return (status: number, body: unknown) =>
      act(async () => resolve(makeJsonResponse(status, body)));
  }

  /** What the screen does when it regains focus. */
  const refocus = () => {
    const effect = jest.mocked(useFocusEffect).mock.calls.at(-1)![0];
    return act(async () => {
      effect();
    });
  };

  const renderScreen = () =>
    render(
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 390, height: 844 },
          insets: { top: 0, left: 0, right: 0, bottom: 0 },
        }}
      >
        <WeeklyBriefingScreen />
      </SafeAreaProvider>,
    );

  async function renderView(...briefings: Briefing[]) {
    for (const briefing of briefings) {
      answer(200, briefing);
    }
    await renderScreen();
    await loaded();
  }

  it.each([
    [true, 1, 0],
    [false, 0, 1],
  ])('goes back with a previous screen %s, or to Home', async (previous, backs, replaces) => {
    canGoBack = previous;
    await renderView(makeBriefing());

    expect(screen.getByRole('header', { name: 'Weekly Briefing' })).toBeTruthy();
    await press('weekly-briefing-back-button');

    expect(mockBack).toHaveBeenCalledTimes(backs);
    expect(mockReplace).toHaveBeenCalledTimes(replaces);
    if (replaces) expect(mockReplace).toHaveBeenCalledWith('/(app)/home');
  });

  it.each<[Scores, [number, number, number], string]>([
    [[75, null, null], [100, 0, 0], 'Training 100%'],
    [[75, 82, null], [53.3, 46.7, 0], 'Training 53.3%, nutrition 46.7%'],
    [[75, 82, 60], [40, 35, 25], 'Training 40%, nutrition 35%, recovery 25%'],
  ])('shows the weights for pillar scores %j', async (scores, weights, formula) => {
    await renderView(makeBriefing({}, scores, weights));

    expect(text('weekly-briefing-formula')).toBe(formula);
    expect(text('weekly-briefing-score')).toBe(78);
    expect(text('weekly-briefing-change')).toBe(', up 6');
  });

  it.each([
    ['metric', '1,000 kg', '10.00 km'],
    ['imperial', '2,205 lb', '6.21 mi'],
  ])('shows the pillar details in %s units', async (unit_system, volume, distance) => {
    (useAuth as jest.Mock).mockReturnValue({ me: { profile: { unit_system } } });
    await renderView(makeBriefing());

    expect(part('sessions').getByText('3 of 5')).toBeTruthy();
    expect(part('volume').getByText(volume)).toBeTruthy();
    expect(part('distance').getByText(distance)).toBeTruthy();
  });

  it('moves between weeks, with the dates in words', async () => {
    await renderView(makeBriefing(), makeBriefing(PAST), makeBriefing());

    expect(screen.getByText('This week')).toBeTruthy();
    expect(text('weekly-briefing-dates')).toBe('21 to 27 December');
    expect(screen.getByTestId('weekly-briefing-next-button')).toBeDisabled();
    expect(requestedUrl(0)).not.toContain('week_start');

    await press('weekly-briefing-previous-button');
    await loaded();
    expect(requestedUrl(1)).toContain('week_start=2026-12-14');
    expect(text('weekly-briefing-dates')).toBe('14 to 20 December');
    expect(screen.queryByText('This week')).toBeNull();
    expect(screen.getByTestId('weekly-briefing-next-button')).toBeEnabled();

    await press('weekly-briefing-next-button');
    await loaded();
    expect(requestedUrl(2)).not.toContain('week_start');
    expect(screen.getByTestId('weekly-briefing-next-button')).toBeDisabled();
  });

  it('never shows one week under the dates of another, or an older response', async () => {
    await renderView(makeBriefing());

    const older = hold();
    const newer = hold();
    await press('weekly-briefing-previous-button');
    expect(screen.getByTestId('weekly-briefing-loading')).toBeTruthy();
    expect(screen.queryByTestId('weekly-briefing-index')).toBeNull();
    expect(screen.queryByTestId('weekly-briefing-days')).toBeNull();
    await press('weekly-briefing-previous-button');
    expect(text('weekly-briefing-dates')).toBe('7 to 13 December');
    expect(requestedUrl(2)).toContain('week_start=2026-12-07');

    await older(200, makeBriefing({ ...PAST, alignment_score: 13 }));
    expect(screen.queryByTestId('weekly-briefing-index')).toBeNull();

    await newer(200, makeBriefing({ ...PAST, week_start_date: '2026-12-07', alignment_score: 41 }));
    expect(text('weekly-briefing-score')).toBe(41);
  });

  it('names the year of a week that ended in another year', async () => {
    jest.setSystemTime(new Date('2027-01-10T12:00:00Z'));
    await renderView(makeBriefing());

    expect(text('weekly-briefing-dates')).toBe('21 to 27 December 2026');
  });

  it('takes the year of today from the profile timezone', async () => {
    // 20:00 UTC on 31 December is already 2027 there.
    jest.setSystemTime(new Date('2026-12-31T20:00:00Z'));
    (useAuth as jest.Mock).mockReturnValue({
      me: { profile: { unit_system: 'metric', timezone: 'Pacific/Kiritimati' } },
    });
    await renderView(makeBriefing());

    expect(text('weekly-briefing-dates')).toBe('21 to 27 December 2026');
  });

  it('offers the log buttons on an empty current week only', async () => {
    // 20:00 UTC on Sunday is 10:00 on Monday there, so the food goes to breakfast.
    jest.useFakeTimers({ now: new Date('2026-12-20T20:00:00Z') });
    (useAuth as jest.Mock).mockReturnValue({
      me: { profile: { unit_system: 'metric', timezone: 'Pacific/Kiritimati' } },
    });
    await renderView(emptyBriefing(), emptyBriefing(PAST));

    expect(screen.queryByTestId('weekly-briefing-score')).toBeNull();
    expect(screen.getByTestId('weekly-briefing-empty')).toBeTruthy();
    await press('weekly-briefing-log-workout-button');
    expect(mockNavigate).toHaveBeenCalledWith('/(app)/workouts/new', { withAnchor: true });
    await press('weekly-briefing-log-food-button');
    expect(mockNavigate).toHaveBeenCalledWith(
      '/(app)/nutrition/lookup?date=2026-12-21&slot=breakfast',
      { withAnchor: true },
    );

    await press('weekly-briefing-previous-button');
    await loaded();
    expect(screen.getByText('No data for this week')).toBeTruthy();
    expect(screen.queryByTestId('weekly-briefing-log-workout-button')).toBeNull();
    expect(screen.queryByTestId('weekly-briefing-log-food-button')).toBeNull();
  });

  it.each([
    [45, null, 'Baseline building'],
    [null, 3000, 'No HRV this week'],
  ])(
    'keeps the recovery details for unscored data (HRV %s, steps %s)',
    async (hrvMs, steps, value) => {
      const base = noHrvScore(hrvMs);
      const [day] = base.days;
      const none = { score: null, effective_weight_pct: 0, days_count: 0 };
      await renderView({
        ...base,
        recovery: {
          ...base.recovery,
          sleep: { ...none, avg_minutes: null },
          steps: { ...none, avg_steps: null, daily_step_target: 9000 },
        },
        days: [{ ...day, recovery: { ...day.recovery, steps } }],
      });

      expect(part('hrv').getByText(value)).toBeTruthy();
      expect(screen.queryByTestId('weekly-briefing-integrations-button')).toBeNull();
    },
  );

  it('links to targets and integrations when data is missing', async () => {
    const base = makeBriefing();
    const none = { score: null, effective_weight_pct: 0, days_count: 0 };
    await renderView({
      ...base,
      nutrition: { ...base.nutrition, targets_configured: false },
      recovery: {
        ...base.recovery,
        sleep: { ...none, avg_minutes: null },
        hrv: { ...none, avg_ms: null, baseline_ms: null },
        steps: { ...none, avg_steps: null, daily_step_target: 9000 },
      },
    });

    await press('weekly-briefing-set-targets-button');
    expect(mockNavigate).toHaveBeenCalledWith('/(app)/nutrition/targets', { withAnchor: true });
    await press('weekly-briefing-integrations-button');
    expect(mockNavigate).toHaveBeenCalledWith('/(app)/profile/integrations', { withAnchor: true });
  });

  it('keeps the week buttons usable after an error on the second week, and retries it', async () => {
    await renderView(makeBriefing());

    const respond = hold();
    await press('weekly-briefing-previous-button');
    await respond(503, offline);

    expect(screen.getByText('Briefing offline.')).toBeTruthy();
    expect(screen.queryByTestId('weekly-briefing-loading')).toBeNull();
    expect(screen.queryByTestId('weekly-briefing-index')).toBeNull();
    expect(text('weekly-briefing-dates')).toBe('14 to 20 December');
    expect(screen.getByTestId('weekly-briefing-previous-button')).toBeEnabled();
    expect(screen.getByTestId('weekly-briefing-next-button')).toBeEnabled();

    answer(200, makeBriefing(PAST));
    await press('weekly-briefing-error-retry');
    await loaded();
    expect(requestedUrl(2)).toContain('week_start=2026-12-14');
    expect(screen.queryByTestId('weekly-briefing-error')).toBeNull();
  });

  it('drops the error of a week that was left', async () => {
    await renderView(makeBriefing());

    answer(503, offline);
    await press('weekly-briefing-previous-button');
    await waitFor(() => screen.getByTestId('weekly-briefing-error'));

    hold();
    await press('weekly-briefing-previous-button');
    expect(screen.queryByTestId('weekly-briefing-error')).toBeNull();
    expect(screen.getByTestId('weekly-briefing-loading')).toBeTruthy();
  });

  it('allows no week change until the current week is known', async () => {
    answer(503, offline);
    await renderScreen();
    await waitFor(() => screen.getByTestId('weekly-briefing-error'));

    expect(screen.getByTestId('weekly-briefing-previous-button')).toBeDisabled();
    expect(screen.getByTestId('weekly-briefing-next-button')).toBeDisabled();
    expect(screen.queryByTestId('weekly-briefing-dates')).toBeNull();
  });

  it('shows no error and no skeleton on a 401', async () => {
    answer(401, offline);
    await renderScreen();

    await waitFor(() => expect(screen.queryByTestId('weekly-briefing-loading')).toBeNull());
    expect(screen.queryByTestId('weekly-briefing-error')).toBeNull();
  });

  it('reloads on refocus, and keeps the data when that fails', async () => {
    await renderView(makeBriefing(), makeBriefing({ alignment_score: 90 }));

    await refocus();
    await waitFor(() => expect(text('weekly-briefing-score')).toBe(90));

    answer(503, offline);
    await refocus();
    await waitFor(() => screen.getByTestId('weekly-briefing-error'));
    expect(text('weekly-briefing-score')).toBe(90);
  });

  const isSelected = (date: string) =>
    expect(screen.getByTestId(`weekly-briefing-day-${date}`)).toBeTruthy();

  it('keeps the selected day on refocus, and starts over in another week', async () => {
    await renderView(
      makeBriefing({ days: WEEK }),
      makeBriefing({ days: WEEK }),
      makeBriefing({ ...PAST, days: WEEK }),
      makeBriefing({ days: WEEK }),
    );

    isSelected('2026-12-22');
    await press('weekly-briefing-moon-2026-12-21');
    await refocus();
    isSelected('2026-12-21');

    await press('weekly-briefing-previous-button');
    await loaded();
    await press('weekly-briefing-next-button');
    await loaded();
    isSelected('2026-12-22');
  });

  it('shows the selected day with its score and details', async () => {
    await renderView(makeBriefing({ days: WEEK }));

    expect(text('weekly-briefing-day-2026-12-22-score')).toBe('No score');
    expect(text('weekly-briefing-day-2026-12-22-recovery')).toBe(
      'Rest day. 3,000 steps (not counted yet)',
    );
    expect(screen.getByText('Meals not counted yet')).toBeTruthy();

    await press('weekly-briefing-moon-2026-12-21');
    expect(text('weekly-briefing-day-2026-12-21-score')).toBe(80);
    expect(text('weekly-briefing-day-2026-12-21-recovery')).toBe(
      '7h 12m sleep, HRV 45 ms, 8,000 steps',
    );
    expect(screen.getByText('Samsung Health, Walking, 30:00')).toBeTruthy();

    await press('weekly-briefing-moon-2026-12-23');
    expect(text('weekly-briefing-day-2026-12-23-score')).toBe('Not here yet');
    expect(screen.queryByTestId('weekly-briefing-day-2026-12-23-diary')).toBeNull();
  });

  it('does not mark meals as uncounted without targets', async () => {
    const base = makeBriefing({ days: WEEK });
    await renderView({ ...base, nutrition: { ...base.nutrition, targets_configured: false } });

    expect(screen.queryByText('Meals not counted yet')).toBeNull();
  });

  it('links each day to its workouts, activities, history, and diary', async () => {
    await renderView(makeBriefing({ days: WEEK }));

    await press('weekly-briefing-day-2026-12-22-history');
    expect(mockNavigate).toHaveBeenLastCalledWith('/(app)/workouts?view=history');

    await press('weekly-briefing-moon-2026-12-21');
    await press('weekly-briefing-workout-w2');
    expect(mockNavigate).toHaveBeenLastCalledWith('/(app)/workouts/w2', { withAnchor: true });
    await press('weekly-briefing-external-x1');
    expect(mockNavigate).toHaveBeenLastCalledWith('/(app)/workouts/external/x1', {
      withAnchor: true,
    });
    expect(screen.queryByTestId('weekly-briefing-day-2026-12-21-history')).toBeNull();
    expect(screen.getByTestId('weekly-briefing-day-2026-12-21-diary')).toHaveProp(
      'accessibilityLabel',
      'Open nutrition diary, 1850 kcal, 120g protein, Monday 21 December',
    );
    await press('weekly-briefing-day-2026-12-21-diary');
    expect(mockNavigate).toHaveBeenLastCalledWith('/(app)/nutrition?view=diary&date=2026-12-21');
  });

  it('closes leftover screens of the other tabs using the parent tabs state', async () => {
    const tabs = {
      routes: [
        { name: 'workouts', state: { routes: [{ name: 'index' }, { name: 'exercises' }] } },
        { name: 'nutrition', state: { routes: [{ name: 'index' }, { name: 'lookup' }] } },
      ],
    };
    (useNavigation as jest.Mock).mockReturnValue({ getParent: () => ({ getState: () => tabs }) });
    await renderView(makeBriefing({ days: WEEK }));

    await press('weekly-briefing-day-2026-12-22-history');
    expect(mockDismissAll).toHaveBeenCalledTimes(1);
    await press('weekly-briefing-day-2026-12-22-diary');
    expect(mockDismissAll).toHaveBeenCalledTimes(2);
  });

  describe('targets sheet', () => {
    let setMeProfile: jest.Mock;

    beforeEach(() => {
      setMeProfile = jest.fn();
      (useAuth as jest.Mock).mockReturnValue({
        me: {
          profile: {
            display_name: 'Ada',
            unit_system: 'metric',
            weekly_workout_target: 5,
            daily_step_target: 9000,
          },
        },
        setMeProfile,
      });
    });

    const type = (testID: string, value: string) =>
      fireEvent.changeText(screen.getByTestId(testID), value);

    it('saves, then reloads the same week and keeps the selected day', async () => {
      const nextMe = { onboarding_state: 'completed' };
      const week = makeBriefing({ ...PAST, days: WEEK });
      await renderView(makeBriefing(), week);
      await press('weekly-briefing-previous-button');
      await loaded();
      await press('weekly-briefing-moon-2026-12-21');

      await press('weekly-briefing-targets-button');
      await type('briefing-targets-workout-input', '3');
      await type('briefing-targets-step-input', '12000');
      answer(200, nextMe);
      answer(200, { ...week, alignment_score: 91 });
      await press('briefing-targets-save-button');

      await waitFor(() => expect(text('weekly-briefing-score')).toBe(91));
      expect((mockFetch.mock.calls[2][0] as Request).method).toBe('PUT');
      expect(setMeProfile).toHaveBeenCalledWith(nextMe);
      expect(requestedUrl(3)).toContain('week_start=2026-12-14');
      expect(screen.queryByTestId('briefing-targets-modal')).toBeNull();
      isSelected('2026-12-21');
    });

    it('closes on Cancel without saving or reloading', async () => {
      await renderView(makeBriefing());

      await press('weekly-briefing-targets-button');
      expect(screen.getByTestId('briefing-targets-workout-input')).toHaveProp('value', '5');
      await press('briefing-targets-cancel-button');

      expect(screen.queryByTestId('briefing-targets-modal')).toBeNull();
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });
  });

  describe('week_start route param', () => {
    it('opens on the requested past week when week_start is a valid past Monday', async () => {
      (useLocalSearchParams as jest.Mock).mockReturnValue({ week_start: '2026-12-14' });
      await renderView(makeBriefing(PAST), makeBriefing());

      expect(requestedUrl(0)).toContain('week_start=2026-12-14');
      expect(text('weekly-briefing-dates')).toBe('14 to 20 December');
      expect(screen.queryByText('This week')).toBeNull();
      expect(screen.getByTestId('weekly-briefing-next-button')).toBeEnabled();

      await press('weekly-briefing-next-button');
      await loaded();
      expect(requestedUrl(1)).not.toContain('week_start');
      expect(screen.getByText('This week')).toBeTruthy();
      expect(screen.getByTestId('weekly-briefing-next-button')).toBeDisabled();
    });

    it('treats current-week week_start as This week with Next disabled', async () => {
      (useLocalSearchParams as jest.Mock).mockReturnValue({ week_start: '2026-12-21' });
      await renderView(makeBriefing());

      expect(requestedUrl(0)).toContain('week_start=2026-12-21');
      expect(screen.getByText('This week')).toBeTruthy();
      expect(screen.getByTestId('weekly-briefing-next-button')).toBeDisabled();
    });

    it.each([
      'not-a-date',
      '2026-02-30',
      '2026-12-22', // Tuesday, not Monday
      '1999-12-27', // before first allowed week
      '2026-12-28', // future Monday relative to 2026-12-25
    ])('falls back to today when week_start is invalid (%s)', async (invalidWeek) => {
      (useLocalSearchParams as jest.Mock).mockReturnValue({ week_start: invalidWeek });
      await renderView(makeBriefing());

      expect(requestedUrl(0)).not.toContain('week_start');
      expect(screen.getByText('This week')).toBeTruthy();
      expect(screen.getByTestId('weekly-briefing-next-button')).toBeDisabled();
    });
  });
});
