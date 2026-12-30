import { fireEvent, render, screen } from '@testing-library/react-native';
import * as ReactNative from 'react-native';

import { type PillarsData, PillarsSection } from '@/features/observatory/PillarsSection';
import { ThemeProvider } from '@/features/theme/ThemeProvider';
import type { UnitSystem } from '@/features/workouts/units';
import { ICON_PATHS } from '@/ui/primitives/Icon';

jest.mock('expo-router', () => ({ router: {} }));

const part = { score: null, effective_weight_pct: 0 };

const full: PillarsData = {
  training: {
    score: 75,
    effective_weight_pct: 40,
    sessions_count: 3,
    weekly_workout_target: 5,
    total_volume_kg: 1000,
    total_distance_km: 10,
    pr_count: 2,
  },
  nutrition: {
    score: 82,
    effective_weight_pct: 35,
    targets_configured: true,
    logged_days: 3,
    elapsed_days: 4,
    avg_calories_kcal: 2100,
    target_calories_kcal: 2000,
    avg_protein_g: 140,
    target_protein_g: 150,
  },
  recovery: {
    score: 60,
    effective_weight_pct: 25,
    sleep: { ...part, days_count: 3, avg_minutes: 432 },
    hrv: { ...part, score: 70, days_count: 2, avg_ms: 52, baseline_ms: 48 },
    steps: { ...part, days_count: 4, avg_steps: 8000, daily_step_target: 9000 },
  },
  days: [],
};

const withoutTargets: PillarsData['nutrition'] = {
  ...full.nutrition,
  targets_configured: false,
  target_calories_kcal: null,
  target_protein_g: null,
};

const noWatch: PillarsData['recovery'] = {
  ...part,
  sleep: { ...part, days_count: 0, avg_minutes: null },
  hrv: { ...part, days_count: 0, avg_ms: null, baseline_ms: null },
  steps: { ...part, days_count: 0, avg_steps: null, daily_step_target: 9000 },
};

/** A week with watch data that no score counts, such as a first day. */
const uncounted = (hrv_ms: number | null, steps: number | null, sleep_minutes: number | null) => ({
  ...full,
  recovery: noWatch,
  days: [{ recovery: { hrv_ms, steps, sleep_minutes } }],
});

const onSetTargets = jest.fn();
const onConnectRecovery = jest.fn();

const show = (data: PillarsData, unitSystem: UnitSystem = 'metric') =>
  render(
    <ThemeProvider>
      <PillarsSection
        data={data}
        unitSystem={unitSystem}
        onSetTargets={onSetTargets}
        onConnectRecovery={onConnectRecovery}
      />
    </ThemeProvider>,
  );

/** The name, value, and note of a detail, or the score of a pillar. */
const expectText = (id: string, expected: string) =>
  expect(screen.getByTestId(`weekly-briefing-${id}`)).toHaveTextContent(expected, { exact: true });

const absent = (...ids: string[]) => {
  for (const id of ids) {
    expect(screen.queryByTestId(`weekly-briefing-${id}`)).toBeNull();
  }
};

// Nodes that draw this icon's path inside the element, also when it is decorative.
const drawn = (id: string, name: keyof typeof ICON_PATHS) =>
  screen
    .getByTestId(`weekly-briefing-${id}`, { includeHiddenElements: true })
    .queryAll((node) => node.props.d === ICON_PATHS[name]);

const originalWindow = ReactNative.Dimensions.get('window');

describe('PillarsSection', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    ReactNative.Dimensions.set({ window: originalWindow });
  });

  it('shows a heading and a score for each pillar, without actions', async () => {
    await show(full);

    expect(screen.getAllByRole('header').map((header) => header.props.children)).toEqual([
      'Training',
      'Nutrition',
      'Recovery',
    ]);
    expectText('training-score', '75');
    expectText('nutrition-score', '82');
    expectText('recovery-score', '60');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it.each<[UnitSystem, string, string]>([
    ['metric', '1,000 kg', '10.00 km'],
    ['imperial', '2,205 lb', '6.21 mi'],
  ])('shows the details in %s units', async (unitSystem, volume, distance) => {
    await show(full, unitSystem);

    expectText('sessions', 'Sessions3 of 5');
    expectText('volume', volume);
    expectText('distance', distance);
    expectText('pr', 'Records2');
    expectText('logged-days', 'Days logged3 of 4');
    expectText('calories', '2100of 2000 kcal');
    expectText('protein', '140gof 150g');
    expectText('sleep', 'Sleep7h 12m3 of 7 days');
    expectText('hrv', 'HRV52 msbaseline 48 ms, 2 of 7 days');
    expectText('steps', 'Steps8,000of 9,000, 4 of 7 days');
  });

  it('gives each pillar one decorative icon', async () => {
    await show(full);

    for (const [pillar, icon] of [
      ['training', 'lift'],
      ['nutrition', 'food'],
      ['recovery', 'sleep'],
    ] as const) {
      expect(drawn(`${pillar}-icon`, icon)).toHaveLength(1);
    }
    // The only named icons are those of the details.
    expect(screen.getAllByRole('img').map((node) => node.props['aria-label'])).toEqual([
      'Volume',
      'Distance',
      'Calories',
      'Protein',
    ]);
  });

  it('shows metric icons in place of names, which stay accessible', async () => {
    await show(full);

    for (const [id, name, icon, label] of [
      ['volume', 'Volume', 'volume', 'Volume, 1,000 kg'],
      ['distance', 'Distance', 'distance', 'Distance, 10.00 km'],
      ['calories', 'Calories', 'calories', 'Calories, 2100, of 2000 kcal'],
      ['protein', 'Protein', 'protein', 'Protein, 140g, of 150g'],
    ] as const) {
      expect(drawn(id, icon)).toHaveLength(1);
      expect(screen.queryByText(name)).toBeNull();
      expect(screen.getByRole('img', { name })).toBeOnTheScreen();
      expect(screen.getByTestId(`weekly-briefing-${id}`)).toHaveProp('aria-label', label);
    }
    expect(screen.getByTestId('weekly-briefing-sleep')).toHaveProp(
      'aria-label',
      'Sleep, 7h 12m, 3 of 7 days',
    );
  });

  it.each(['training', 'nutrition', 'recovery'] as const)(
    'shows a score of 0 and no score for %s',
    async (pillar) => {
      const { rerender } = await show({ ...full, [pillar]: { ...full[pillar], score: 0 } });
      expectText(`${pillar}-score`, '0');

      await rerender(
        <ThemeProvider>
          <PillarsSection
            data={{ ...full, [pillar]: { ...full[pillar], score: null } }}
            unitSystem="metric"
            onSetTargets={onSetTargets}
            onConnectRecovery={onConnectRecovery}
          />
        </ThemeProvider>,
      );
      expectText(`${pillar}-score`, 'No score');
    },
  );

  it.each([
    ['avg_calories_kcal', 'calories', 'protein'],
    ['avg_protein_g', 'protein', 'calories'],
  ])('leaves out a missing %s', async (field, gone, kept) => {
    await show({ ...full, nutrition: { ...full.nutrition, [field]: null } });

    absent(gone);
    expect(screen.getByTestId(`weekly-briefing-${kept}`)).toBeOnTheScreen();
  });

  it('offers the targets instead of the averages without targets', async () => {
    await show({ ...full, nutrition: withoutTargets });

    expectText('logged-days', 'Days logged3 of 4');
    absent('calories', 'protein');
    await fireEvent.press(screen.getByRole('button', { name: 'Set nutrition targets' }));
    expect(onSetTargets).toHaveBeenCalledTimes(1);
    expect(onConnectRecovery).not.toHaveBeenCalled();
  });

  it.each([
    [0, false],
    [1, true],
  ])('without targets, with %i logged days shows them: %s', async (logged_days, shown) => {
    await show({ ...full, nutrition: { ...withoutTargets, logged_days } });

    expect(screen.queryByTestId('weekly-briefing-logged-days') !== null).toBe(shown);
    expect(screen.getByRole('button', { name: 'Set nutrition targets' })).toBeOnTheScreen();
  });

  it('offers the integrations without any watch data', async () => {
    await show({ ...uncounted(null, null, null), recovery: noWatch });

    absent('sleep', 'hrv', 'steps');
    await fireEvent.press(screen.getByRole('button', { name: 'Connect recovery data' }));
    expect(onConnectRecovery).toHaveBeenCalledTimes(1);
    expect(onSetTargets).not.toHaveBeenCalled();
  });

  it.each(['sleep', 'hrv', 'steps'] as const)(
    'keeps the details with a counted day of %s only',
    async (key) => {
      await show({
        ...full,
        recovery: { ...noWatch, [key]: { ...noWatch[key], days_count: 1 } },
      });

      absent('integrations-button');
      expectText('hrv', `HRVNo HRV this week${key === 'hrv' ? 1 : 0} of 7 days`);
    },
  );

  // Carried over from the old view: watch data without a score is not hidden.
  it.each([
    [45, null, null, 'Baseline building'],
    [null, 3000, null, 'No HRV this week'],
    [null, null, 400, 'No HRV this week'],
    [0, null, null, 'Baseline building'],
    [null, 0, null, 'No HRV this week'],
    [null, null, 0, 'No HRV this week'],
  ])(
    'keeps the details for uncounted data (HRV %s, steps %s, sleep %s)',
    async (hrv, steps, sleep, reason) => {
      await show(uncounted(hrv, steps, sleep));

      expectText('hrv', `HRV${reason}0 of 7 days`);
      absent('sleep', 'steps', 'integrations-button');
    },
  );

  it.each([
    [45, 'Baseline building'],
    [null, 'No HRV this week'],
  ])('explains a missing HRV score when a day has HRV %s', async (hrv_ms, reason) => {
    await show({
      ...full,
      recovery: { ...full.recovery, hrv: noWatch.hrv },
      days: [{ recovery: { hrv_ms, steps: null, sleep_minutes: null } }],
    });

    expectText('hrv', `HRV${reason}0 of 7 days`);
    expectText('sleep', 'Sleep7h 12m3 of 7 days');
  });

  it.each([
    [959, '40%'],
    [960, 96],
    [961, 96],
  ])('lays out the training details at width %i', async (width, flexBasis) => {
    ReactNative.Dimensions.set({ window: { ...originalWindow, width } });
    await show(full);

    expect(screen.getByTestId('weekly-briefing-sessions')).toHaveStyle({ flexBasis });
  });
});
