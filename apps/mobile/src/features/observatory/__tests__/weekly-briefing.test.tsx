import type { WeeklyObservatoryBriefingResponse } from '@elumia/api-client';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { useFocusEffect, useNavigation, useRouter } from 'expo-router';

import { useAuth } from '@/features/auth/AuthProvider';

import { WeeklyBriefingView } from '../WeeklyBriefingView';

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

describe('WeeklyBriefingView', () => {
  const originalFetch = globalThis.fetch;
  let mockFetch: jest.Mock;
  let mockNavigate: jest.Mock;
  let mockDismissAll: jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
    mockFetch = jest.fn();
    globalThis.fetch = mockFetch as unknown as typeof fetch;
    mockNavigate = jest.fn();
    mockDismissAll = jest.fn();
    (useRouter as jest.Mock).mockReturnValue({ navigate: mockNavigate, dismissAll: mockDismissAll });
    (useNavigation as jest.Mock).mockReturnValue({ getParent: () => undefined });
    (useAuth as jest.Mock).mockReturnValue({ me: { profile: { unit_system: 'metric' } } });
  });

  afterAll(() => {
    globalThis.fetch = originalFetch;
  });

  const text = (testID: string) => screen.getByTestId(testID).props.children;
  const requestedUrl = (call: number) => (mockFetch.mock.calls[call][0] as Request).url;
  const press = (testID: string) => fireEvent.press(screen.getByTestId(testID));
  const loaded = () => waitFor(() => screen.getByTestId('weekly-briefing-index'));

  async function renderView(...briefings: Briefing[]) {
    for (const briefing of briefings) {
      mockFetch.mockImplementationOnce(async () => makeJsonResponse(200, briefing));
    }
    await render(<WeeklyBriefingView />);
    await loaded();
  }

  it.each<[Scores, [number, number, number], string]>([
    [[75, null, null], [100, 0, 0], 'FORMULA · 100% TRAIN'],
    [[75, 82, null], [53.3, 46.7, 0], 'FORMULA · 53.3% TRAIN · 46.7% FUEL'],
    [[75, 82, 60], [40, 35, 25], 'FORMULA · 40% TRAIN · 35% FUEL · 25% RECOV'],
  ])('shows the formula for pillar scores %j', async (scores, weights, formula) => {
    await renderView(makeBriefing({}, scores, weights));

    expect(text('weekly-briefing-formula')).toBe(formula);
    expect(text('weekly-briefing-change')).toBe('+6');
  });

  it.each([
    ['metric', '1,000 kg', '10.00 km'],
    ['imperial', '2,205 lb', '6.21 mi'],
  ])('shows the pillar details in %s units', async (unit_system, volume, distance) => {
    (useAuth as jest.Mock).mockReturnValue({ me: { profile: { unit_system } } });
    await renderView(makeBriefing());

    expect(text('weekly-briefing-sessions')).toBe('3 / 5');
    expect(text('weekly-briefing-volume')).toBe(volume);
    expect(text('weekly-briefing-distance')).toBe(distance);
    expect(text('weekly-briefing-pr')).toBe('★ 2');
    expect(text('weekly-briefing-logged-days')).toBe('3/4 days');
    expect(text('weekly-briefing-calories')).toBe('2100 / 2000 kcal');
    expect(text('weekly-briefing-protein')).toBe('140g / 150g');
    expect(text('weekly-briefing-sleep')).toBe('7h 12m · 3/7 days');
    expect(text('weekly-briefing-hrv')).toBe('52 ms vs 48 ms baseline · 2/7 days');
    expect(text('weekly-briefing-steps')).toBe('8,000 / 9,000 · 4/7 days');
  });

  it('moves between weeks and disables next on the current week', async () => {
    await renderView(makeBriefing(), makeBriefing(PAST), makeBriefing());

    expect(screen.getByTestId('weekly-briefing-next-button')).toBeDisabled();
    expect(requestedUrl(0)).not.toContain('week_start');

    await press('weekly-briefing-previous-button');
    await loaded();
    expect(requestedUrl(1)).toContain('week_start=2026-12-14');
    expect(text('weekly-briefing-dates')).toBe('2026-12-14 .. 2026-12-20');
    expect(screen.getByTestId('weekly-briefing-next-button')).toBeEnabled();

    await press('weekly-briefing-next-button');
    await loaded();
    expect(requestedUrl(2)).not.toContain('week_start');
    expect(screen.getByTestId('weekly-briefing-next-button')).toBeDisabled();
  });

  it('never shows an older response after fast week changes', async () => {
    await renderView(makeBriefing());

    let resolveOlder!: (response: Response) => void;
    mockFetch.mockImplementationOnce(
      () => new Promise<Response>((resolve) => (resolveOlder = resolve)),
    );
    mockFetch.mockImplementationOnce(async () =>
      makeJsonResponse(200, makeBriefing({ ...PAST, alignment_score: 41 })),
    );
    await press('weekly-briefing-previous-button');
    await press('weekly-briefing-previous-button');
    await loaded();
    expect(requestedUrl(2)).toContain('week_start=2026-12-07');

    await act(async () => {
      resolveOlder(makeJsonResponse(200, makeBriefing({ ...PAST, alignment_score: 13 })));
    });
    expect(screen.getByText('41')).toBeTruthy();
    expect(screen.queryByText('13')).toBeNull();
  });

  it('offers the log buttons on an empty current week only', async () => {
    await renderView(emptyBriefing(), emptyBriefing(PAST));

    expect(screen.getByText('—')).toBeTruthy();
    expect(screen.getByText('No data for this week')).toBeTruthy();
    await press('weekly-briefing-log-workout-button');
    expect(mockNavigate).toHaveBeenCalledWith('/(app)/workouts/new', { withAnchor: true });
    await press('weekly-briefing-log-food-button');
    expect(mockNavigate).toHaveBeenCalledWith('/(app)/nutrition/lookup?slot=breakfast', {
      withAnchor: true,
    });

    await press('weekly-briefing-previous-button');
    await loaded();
    expect(screen.getByText('No data for this week')).toBeTruthy();
    expect(screen.queryByTestId('weekly-briefing-log-workout-button')).toBeNull();
    expect(screen.queryByTestId('weekly-briefing-log-food-button')).toBeNull();
  });

  it.each([
    [45, 'Baseline building · 0/7 days'],
    [null, 'No HRV this week · 0/7 days'],
  ])('explains a missing HRV score when a day has HRV %s', async (hrvMs, value) => {
    await renderView(noHrvScore(hrvMs));

    expect(text('weekly-briefing-hrv')).toBe(value);
  });

  it.each([
    [45, null, 'Baseline building · 0/7 days'],
    [null, 3000, 'No HRV this week · 0/7 days'],
  ])('keeps the recovery rows for unscored data (HRV %s, steps %s)', async (hrvMs, count, value) => {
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
      days: [{ ...day, recovery: { ...day.recovery, steps: count } }],
    });

    expect(text('weekly-briefing-hrv')).toBe(value);
    expect(screen.queryByTestId('weekly-briefing-integrations-button')).toBeNull();
  });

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

  it('shows loading, then an error, and retries the selected week', async () => {
    await renderView(makeBriefing());

    let resolve!: (response: Response) => void;
    mockFetch.mockImplementationOnce(() => new Promise<Response>((done) => (resolve = done)));
    await press('weekly-briefing-previous-button');
    expect(screen.getByTestId('weekly-briefing-loading')).toBeTruthy();

    await act(async () => {
      resolve(
        makeJsonResponse(503, {
          error: { code: 'unavailable', message: 'Briefing offline.', details: null },
        }),
      );
    });
    expect(text('weekly-briefing-error-message')).toBe('Briefing offline.');
    expect(screen.queryByTestId('weekly-briefing-loading')).toBeNull();

    mockFetch.mockImplementationOnce(async () => makeJsonResponse(200, makeBriefing(PAST)));
    await press('weekly-briefing-error-retry');
    await loaded();
    expect(requestedUrl(2)).toContain('week_start=2026-12-14');
    expect(screen.queryByTestId('weekly-briefing-error')).toBeNull();
  });

  const row = (date: string) => within(screen.getByTestId(`weekly-briefing-day-${date}`));

  it('shows each day with its score, tags, and recovery line', async () => {
    await renderView(makeBriefing({ days: WEEK }));

    expect(row('2026-12-21').getByText('MON 2026-12-21')).toBeTruthy();
    expect(text('weekly-briefing-day-2026-12-21-score')).toBe(80);
    expect(text('weekly-briefing-day-2026-12-21-recovery')).toBe(
      'SLEEP 7h 12m · HRV 45 ms · STEPS 8,000',
    );
    expect(row('2026-12-21').getByText('[pr: ★ 2]')).toBeTruthy();
    expect(row('2026-12-21').queryByText('[rest]')).toBeNull();
    expect(row('2026-12-21').getByText(/Samsung Health · Walking · 30:00/)).toBeTruthy();

    expect(row('2026-12-22').getByText('[rest]')).toBeTruthy();
    expect(row('2026-12-22').getByText('[in progress]')).toBeTruthy();
    expect(text('weekly-briefing-day-2026-12-22-score')).toBe('—');
    expect(text('weekly-briefing-day-2026-12-22-recovery')).toBe(
      'SLEEP — · HRV — · STEPS 3,000 (not counted yet)',
    );
    expect(row('2026-12-22').getByText('Meals not counted yet')).toBeTruthy();

    expect(row('2026-12-23').getByText('[upcoming]')).toBeTruthy();
    expect(row('2026-12-23').queryByText('[rest]')).toBeNull();
    expect(row('2026-12-23').queryAllByRole('button')).toHaveLength(0);
    expect(screen.getAllByText(/not counted yet/)).toHaveLength(2);
  });

  it('does not mark meals as uncounted without targets', async () => {
    const base = makeBriefing({ days: WEEK });
    await renderView({ ...base, nutrition: { ...base.nutrition, targets_configured: false } });

    expect(screen.queryByText('Meals not counted yet')).toBeNull();
  });

  it('links each day to its workouts, activities, history, and diary', async () => {
    await renderView(makeBriefing({ days: WEEK }));

    await press('weekly-briefing-workout-w2');
    expect(mockNavigate).toHaveBeenLastCalledWith('/(app)/workouts/w2', { withAnchor: true });
    await press('weekly-briefing-external-x1');
    expect(mockNavigate).toHaveBeenLastCalledWith('/(app)/workouts/external/x1', {
      withAnchor: true,
    });
    expect(screen.queryByTestId('weekly-briefing-day-2026-12-21-history')).toBeNull();
    await press('weekly-briefing-day-2026-12-22-history');
    expect(mockNavigate).toHaveBeenLastCalledWith('/(app)/workouts?view=history');
    expect(screen.getByTestId('weekly-briefing-day-2026-12-21-diary')).toHaveProp(
      'accessibilityLabel',
      'Open nutrition diary, 1850 kcal · 120g protein, 2026-12-21',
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
    await press('weekly-briefing-day-2026-12-21-diary');
    expect(mockDismissAll).toHaveBeenCalledTimes(2);
  });

  it('reloads on refocus', async () => {
    await renderView(makeBriefing(), makeBriefing({ alignment_score: 90 }));

    const effect = jest.mocked(useFocusEffect).mock.calls.at(-1)![0];
    await act(async () => {
      effect();
    });

    await waitFor(() => expect(screen.getByText('90')).toBeTruthy());
  });

  describe('targets modal', () => {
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

    it('saves only the name and both targets, then reloads the same week', async () => {
      const nextMe = { onboarding_state: 'completed' };
      await renderView(makeBriefing(), makeBriefing(PAST));
      await press('weekly-briefing-previous-button');
      await loaded();

      await press('weekly-briefing-targets-button');
      expect(screen.getByTestId('briefing-targets-workout-input')).toHaveProp('value', '5');
      expect(screen.getByTestId('briefing-targets-step-input')).toHaveProp('value', '9000');
      await type('briefing-targets-workout-input', '3');
      await type('briefing-targets-step-input', '12000');
      mockFetch.mockImplementationOnce(async () => makeJsonResponse(200, nextMe));
      mockFetch.mockImplementationOnce(async () => makeJsonResponse(200, makeBriefing(PAST)));
      await press('briefing-targets-save-button');

      await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(4));
      const request = mockFetch.mock.calls[2][0] as Request;
      expect(request.method).toBe('PUT');
      expect(await request.json()).toEqual({
        display_name: 'Ada',
        weekly_workout_target: 3,
        daily_step_target: 12000,
      });
      expect(setMeProfile).toHaveBeenCalledWith(nextMe);
      expect(requestedUrl(3)).toContain('week_start=2026-12-14');
      expect(screen.queryByTestId('briefing-targets-modal')).toBeNull();
    });

    it.each([
      ['0', '999'],
      ['15', '50001'],
      ['', ''],
      ['3.5', '8000.5'],
    ])('sends nothing for workouts "%s" and steps "%s"', async (workouts, steps) => {
      await renderView(makeBriefing());

      await press('weekly-briefing-targets-button');
      await type('briefing-targets-workout-input', workouts);
      await type('briefing-targets-step-input', steps);
      await press('briefing-targets-save-button');

      expect(text('briefing-targets-workout-input-error')).toBe(
        'Enter a whole number from 1 to 14.',
      );
      expect(text('briefing-targets-step-input-error')).toBe(
        'Enter a whole number from 1000 to 50000.',
      );
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['1', '1000'],
      ['14', '50000'],
    ])('saves the bounds %s workouts and %s steps', async (workouts, steps) => {
      await renderView(makeBriefing());

      await press('weekly-briefing-targets-button');
      await type('briefing-targets-workout-input', workouts);
      await type('briefing-targets-step-input', steps);
      mockFetch.mockImplementationOnce(async () =>
        makeJsonResponse(200, { onboarding_state: 'completed' }),
      );
      mockFetch.mockImplementationOnce(async () => makeJsonResponse(200, makeBriefing()));
      await press('briefing-targets-save-button');

      await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(3));
      expect(await (mockFetch.mock.calls[1][0] as Request).json()).toEqual({
        display_name: 'Ada',
        weekly_workout_target: Number(workouts),
        daily_step_target: Number(steps),
      });
    });

    it('flags only the invalid field and sends nothing', async () => {
      await renderView(makeBriefing());

      await press('weekly-briefing-targets-button');
      await type('briefing-targets-workout-input', '3');
      await type('briefing-targets-step-input', '999');
      await press('briefing-targets-save-button');

      expect(screen.queryByTestId('briefing-targets-workout-input-error')).toBeNull();
      expect(text('briefing-targets-step-input-error')).toBe(
        'Enter a whole number from 1000 to 50000.',
      );
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it('keeps the modal and its input when saving fails', async () => {
      await renderView(makeBriefing());

      await press('weekly-briefing-targets-button');
      await type('briefing-targets-workout-input', '3');
      mockFetch.mockImplementationOnce(async () =>
        makeJsonResponse(503, {
          error: { code: 'unavailable', message: 'Profile offline.', details: null },
        }),
      );
      await press('briefing-targets-save-button');

      await waitFor(() => screen.getByTestId('briefing-targets-error'));
      expect(text('briefing-targets-error-message')).toBe('Profile offline.');
      expect(screen.getByTestId('briefing-targets-workout-input')).toHaveProp('value', '3');
      expect(setMeProfile).not.toHaveBeenCalled();
      expect(mockFetch).toHaveBeenCalledTimes(2);

      await press('briefing-targets-cancel-button');
      expect(screen.queryByTestId('briefing-targets-modal')).toBeNull();
    });
  });
});
