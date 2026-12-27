import { fireEvent, render, screen } from '@testing-library/react-native';

import { type ScoreData, ScoreSection } from '@/features/observatory/ScoreSection';
import { ThemeProvider } from '@/features/theme/ThemeProvider';

jest.mock('expo-router', () => ({ router: {} }));

const pillar = (score: number | null, effective_weight_pct: number) => ({
  score,
  effective_weight_pct,
});
const off = pillar(null, 0);

const scored: ScoreData = {
  alignment_score: 80,
  delta_vs_previous_week: 6,
  is_current_week: true,
  training: pillar(75, 40),
  nutrition: pillar(82, 35),
  recovery: pillar(86, 25),
};
const empty: ScoreData = {
  alignment_score: null,
  delta_vs_previous_week: null,
  is_current_week: true,
  training: off,
  nutrition: off,
  recovery: off,
};

const onLogWorkout = jest.fn();
const onLogFood = jest.fn();

const show = (data: ScoreData) =>
  render(
    <ThemeProvider>
      <ScoreSection data={data} onLogWorkout={onLogWorkout} onLogFood={onLogFood} />
    </ThemeProvider>,
  );

const text = (testID: string) => screen.getByTestId(testID);

describe('ScoreSection', () => {
  beforeEach(() => jest.clearAllMocks());

  it('shows the heading, the score, the change, and the weights without actions', async () => {
    await show(scored);

    expect(screen.getByRole('header')).toHaveTextContent('Weekly alignment');
    expect(text('weekly-briefing-score')).toHaveTextContent('80', { exact: true });
    expect(text('weekly-briefing-reading')).toHaveTextContent('alignment, up 6', { exact: true });
    expect(text('weekly-briefing-formula')).toHaveTextContent(
      'Training 40%, nutrition 35%, recovery 25%',
      { exact: true },
    );
    expect(screen.queryByTestId('weekly-briefing-empty')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it.each([0, 100])('shows a score of %s', async (alignment_score) => {
    await show({ ...scored, alignment_score });

    expect(text('weekly-briefing-score')).toHaveTextContent(String(alignment_score), {
      exact: true,
    });
    expect(screen.queryByTestId('weekly-briefing-empty')).toBeNull();
  });

  it.each([
    [1, 'alignment, up 1'],
    [0, 'alignment, no change'],
    [-1, 'alignment, down 1'],
    [null, 'alignment'],
  ])('writes a change of %s as "%s"', async (delta_vs_previous_week, expected) => {
    await show({ ...scored, delta_vs_previous_week });

    expect(text('weekly-briefing-reading')).toHaveTextContent(expected, { exact: true });
  });

  // The weights are the ones sent, so they are not expected to be recomputed.
  it.each<[string, Partial<ScoreData>, string]>([
    ['training only', { nutrition: off, recovery: off }, 'Training 40%'],
    ['nutrition only', { training: off, recovery: off }, 'Nutrition 35%'],
    ['two pillars', { training: off }, 'Nutrition 35%, recovery 25%'],
    [
      'a pillar at zero',
      { recovery: pillar(0, 25) },
      'Training 40%, nutrition 35%, recovery 25%',
    ],
  ])('lists the weights with %s', async (_, pillars, expected) => {
    await show({ ...scored, ...pillars });

    expect(text('weekly-briefing-formula')).toHaveTextContent(expected, { exact: true });
  });

  it('offers to log on a current week without a score', async () => {
    await show(empty);

    expect(text('weekly-briefing-empty')).toHaveTextContent(
      'No data for this week yet. Log a workout or a meal to start the score.',
      { exact: true },
    );
    expect(screen.queryByTestId('weekly-briefing-score')).toBeNull();
    expect(screen.queryByTestId('weekly-briefing-formula')).toBeNull();
    expect(screen.queryByText('0')).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'Log workout' }));
    expect(onLogWorkout).toHaveBeenCalledTimes(1);
    expect(onLogFood).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole('button', { name: 'Log food' }));
    expect(onLogFood).toHaveBeenCalledTimes(1);
    expect(onLogWorkout).toHaveBeenCalledTimes(1);
  });

  it('offers nothing on a past week without a score', async () => {
    await show({ ...empty, is_current_week: false });

    expect(text('weekly-briefing-empty')).toHaveTextContent('No data for this week', {
      exact: true,
    });
    expect(screen.queryByTestId('weekly-briefing-score')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
