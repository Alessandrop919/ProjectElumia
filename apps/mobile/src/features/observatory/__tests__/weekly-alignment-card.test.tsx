import type { WeeklyObservatoryBriefingResponse } from '@elumia/api-client';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useFocusEffect, useRouter } from 'expo-router';

import { AlignmentRing } from '../AlignmentRing';
import { WeeklyAlignmentHeroCard } from '../WeeklyAlignmentHeroCard';

describe('AlignmentRing', () => {
  it('shows a score of 0 as 0, with no progress arc', async () => {
    await render(<AlignmentRing score={0} delta={null} />);

    expect(screen.getByText('0')).toBeTruthy();
    expect(screen.queryByText('—')).toBeNull();
    expect(screen.queryByTestId('alignment-ring-progress')).toBeNull();
  });

  it('shows a score of 100 as a closed arc', async () => {
    await render(<AlignmentRing score={100} delta={null} />);

    expect(screen.getByText('100')).toBeTruthy();
    // react-native-svg passes an offset of 0 to the host element as null.
    expect(screen.getByTestId('alignment-ring-progress').props.strokeDashoffset ?? 0).toBe(0);
  });

  it('leaves three quarters of the arc undrawn for a score of 25', async () => {
    await render(<AlignmentRing score={25} delta={null} />);

    // Default size 96 gives a radius of 44.
    expect(screen.getByTestId('alignment-ring-progress').props.strokeDashoffset).toBeCloseTo(
      2 * Math.PI * 44 * 0.75,
    );
  });

  it('shows a dash for a missing score, never 0', async () => {
    await render(<AlignmentRing score={null} delta={null} />);

    expect(screen.getByText('—')).toBeTruthy();
    expect(screen.queryByText('0')).toBeNull();
    expect(screen.queryByTestId('alignment-ring-progress')).toBeNull();
    expect(
      screen.getByLabelText(
        'Weekly alignment score not available. No comparison with the previous week.',
      ),
    ).toBeTruthy();
  });

  it.each([
    [6, 'Up 6 points from the previous week.'],
    [1, 'Up 1 point from the previous week.'],
    [-4, 'Down 4 points from the previous week.'],
    [0, 'Unchanged from the previous week.'],
    [null, 'No comparison with the previous week.'],
  ])('reads a change of %s as a sentence', async (delta, sentence) => {
    await render(<AlignmentRing score={72} delta={delta} />);

    expect(screen.getByLabelText(`Weekly alignment score 72 out of 100. ${sentence}`)).toBeTruthy();
  });
});

type Scores = [train: number | null, fuel: number | null, recov: number | null];

function makeBriefing(
  [train, fuel, recov]: Scores,
  weights: [number, number, number],
  overrides: Partial<WeeklyObservatoryBriefingResponse> = {},
): WeeklyObservatoryBriefingResponse {
  const empty = { score: null, effective_weight_pct: 0 };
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
      total_volume_kg: 0,
      total_distance_km: 0,
      pr_count: 0,
    },
    nutrition: {
      score: fuel,
      effective_weight_pct: weights[1],
      targets_configured: true,
      logged_days: 3,
      elapsed_days: 3,
      avg_calories_kcal: 2000,
      target_calories_kcal: 2000,
      avg_protein_g: 150,
      target_protein_g: 150,
    },
    recovery: {
      score: recov,
      effective_weight_pct: weights[2],
      sleep: { ...empty, days_count: 0, avg_minutes: null },
      hrv: { ...empty, days_count: 0, avg_ms: null, baseline_ms: null },
      steps: { ...empty, days_count: 0, avg_steps: null, daily_step_target: 9000 },
    },
    days: [],
    ...overrides,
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

describe('WeeklyAlignmentHeroCard', () => {
  const originalFetch = globalThis.fetch;
  let mockFetch: jest.Mock;
  let mockNavigate: jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
    mockFetch = jest.fn();
    globalThis.fetch = mockFetch as unknown as typeof fetch;
    mockNavigate = jest.fn();
    (useRouter as jest.Mock).mockReturnValue({ navigate: mockNavigate });
  });

  afterAll(() => {
    globalThis.fetch = originalFetch;
  });

  async function renderCard(briefing: WeeklyObservatoryBriefingResponse) {
    mockFetch.mockImplementation(async () => makeJsonResponse(200, briefing));
    await render(<WeeklyAlignmentHeroCard />);
    await waitFor(() => {
      expect(screen.getByTestId('home-alignment-open-button')).toBeTruthy();
    });
  }

  const text = (testID: string) => screen.getByTestId(testID).props.children;

  it.each<[Scores, [number, number, number], string[], string]>([
    [[75, null, null], [100, 0, 0], ['75 · 100%', 'N/A', 'N/A'], 'FORMULA · 100% TRAIN'],
    [
      [75, 82, null],
      [53.3, 46.7, 0],
      ['75 · 53.3%', '82 · 46.7%', 'N/A'],
      'FORMULA · 53.3% TRAIN · 46.7% FUEL',
    ],
    [
      [75, 82, 0],
      [40, 35, 25],
      ['75 · 40%', '82 · 35%', '0 · 25%'],
      'FORMULA · 40% TRAIN · 35% FUEL · 25% RECOV',
    ],
  ])('shows the server pillars for scores %j', async (scores, weights, values, formula) => {
    await renderCard(makeBriefing(scores, weights));

    expect(text('home-alignment-train')).toBe(values[0]);
    expect(text('home-alignment-fuel')).toBe(values[1]);
    expect(text('home-alignment-recov')).toBe(values[2]);
    expect(text('home-alignment-formula')).toBe(formula);
    expect(text('home-alignment-targets')).toBe('TARGETS · 5 workouts/week · 9000 steps/day');
  });

  it.each([
    [6, '[delta: +6]'],
    [-4, '[delta: -4]'],
    [null, '[prev: n/a]'],
  ])('shows a change of %s and the current week status', async (delta, tag) => {
    await renderCard(
      makeBriefing([75, 82, null], [53.3, 46.7, 0], { delta_vs_previous_week: delta }),
    );

    expect(text('home-alignment-change-tag-text')).toBe(tag);
    expect(text('home-alignment-status-tag-text')).toBe('[status: in progress]');
  });

  it('shows a dash, N/A bars, and the empty text when there is no data', async () => {
    await renderCard(
      makeBriefing([null, null, null], [0, 0, 0], {
        alignment_score: null,
        delta_vs_previous_week: null,
      }),
    );

    expect(screen.getByText('—')).toBeTruthy();
    expect(screen.getAllByText('N/A')).toHaveLength(3);
    expect(screen.getByTestId('home-alignment-empty')).toBeTruthy();
    expect(screen.queryByTestId('home-alignment-formula')).toBeNull();
  });

  it('opens the Weekly Briefing when tapped', async () => {
    await renderCard(makeBriefing([75, 82, null], [53.3, 46.7, 0]));

    await fireEvent.press(screen.getByTestId('home-alignment-open-button'));

    expect(mockNavigate).toHaveBeenCalledWith('/(app)/home/weekly-briefing');
  });

  it('retries a failed load and reloads on refocus', async () => {
    mockFetch.mockImplementationOnce(async () =>
      makeJsonResponse(503, {
        error: { code: 'unavailable', message: 'Briefing offline.', details: null },
      }),
    );
    mockFetch.mockImplementation(async () =>
      makeJsonResponse(200, makeBriefing([75, 82, null], [53.3, 46.7, 0])),
    );
    await render(<WeeklyAlignmentHeroCard />);
    await waitFor(() => {
      expect(text('home-alignment-error-message')).toBe('Briefing offline.');
    });

    await fireEvent.press(screen.getByTestId('home-alignment-error-retry'));
    await waitFor(() => {
      expect(screen.getByTestId('home-alignment-open-button')).toBeTruthy();
    });
    expect(screen.queryByTestId('home-alignment-error')).toBeNull();

    const effect = jest.mocked(useFocusEffect).mock.calls.at(-1)![0];
    await act(async () => {
      effect();
    });
    expect(mockFetch).toHaveBeenCalledTimes(3);
  });
});
