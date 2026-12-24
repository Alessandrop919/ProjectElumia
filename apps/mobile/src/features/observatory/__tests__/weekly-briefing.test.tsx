import type { WeeklyObservatoryBriefingResponse } from '@elumia/api-client';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useFocusEffect, useRouter } from 'expo-router';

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

  beforeEach(() => {
    jest.clearAllMocks();
    mockFetch = jest.fn();
    globalThis.fetch = mockFetch as unknown as typeof fetch;
    mockNavigate = jest.fn();
    (useRouter as jest.Mock).mockReturnValue({ navigate: mockNavigate });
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

  it('reloads on refocus', async () => {
    await renderView(makeBriefing(), makeBriefing({ alignment_score: 90 }));

    const effect = jest.mocked(useFocusEffect).mock.calls.at(-1)![0];
    await act(async () => {
      effect();
    });

    await waitFor(() => expect(screen.getByText('90')).toBeTruthy());
  });
});
