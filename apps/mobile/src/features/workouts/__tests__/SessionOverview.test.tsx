import type { WorkoutSessionDetailResponse, WorkoutSetResponse } from '@elumia/api-client';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { StyleSheet } from 'react-native';

import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { DEFAULT_LIGHT_THEME } from '@/features/theme/tokens';
import { MuscleFigure, type MuscleGroupFigureKind } from '@/ui/figures/MuscleFigure';
import { ICON_PATHS } from '@/ui/primitives/Icon';
import { PALETTES, SPECTRUM } from '@/ui/tokens';

import { countMuscleGroups } from '../session-overview';
import { SessionOverview, type SessionOverviewProps } from '../SessionOverview';

const set = (id: string, values: Partial<WorkoutSetResponse> = {}): WorkoutSetResponse => ({
  id,
  exercise_id: 'bench',
  exercise_slug: 'barbell-bench-press',
  exercise_name: 'Bench press',
  modality: 'strength',
  muscle_group: 'chest',
  equipment: 'barbell',
  entry_order: 0,
  set_number: 1,
  reps: 8,
  weight_kg: 60,
  duration_seconds: null,
  distance_km: null,
  rpe: null,
  is_pr: false,
  ...values,
});

const run = (id: string, values: Partial<WorkoutSetResponse> = {}): WorkoutSetResponse =>
  set(id, {
    exercise_id: 'run',
    exercise_slug: 'treadmill-run',
    exercise_name: 'Run',
    modality: 'cardio',
    muscle_group: 'cardio',
    equipment: 'cardio_machine',
    entry_order: 1,
    reps: null,
    weight_kg: null,
    duration_seconds: 1500,
    distance_km: 5,
    ...values,
  });

const session = (
  values: Partial<WorkoutSessionDetailResponse> = {},
): WorkoutSessionDetailResponse => ({
  id: 'session-1',
  title: 'Push day',
  performed_at: new Date(2026, 11, 25, 8, 5).toISOString(),
  duration_seconds: 3600,
  notes: null,
  total_volume_kg: 480,
  total_distance_km: 0,
  pr_count: 2,
  template_id: null,
  created_at: '2026-12-25T08:00:00Z',
  updated_at: '2026-12-25T08:00:00Z',
  sets: [
    set('s1', { rpe: 8 }),
    set('s2', { set_number: 2, rpe: 9 }),
    set('s3', {
      exercise_id: 'fly',
      exercise_name: 'Cable fly',
      entry_order: 1,
      muscle_group: 'shoulders',
    }),
  ],
  ...values,
});

async function renderOverview(props: Partial<SessionOverviewProps> = {}) {
  await render(
    <ThemeProvider>
      <SessionOverview session={session()} unitSystem="metric" {...props} />
    </ThemeProvider>,
  );
}

const byId = (id: string) => screen.getByTestId(id);

// Nodes that draw this icon's path inside the element.
const drawn = (id: string, name: keyof typeof ICON_PATHS) =>
  screen.getByTestId(id).queryAll((node) => node.props.d === ICON_PATHS[name]);

const paths = (id: string) =>
  screen
    .getByTestId(id, { includeHiddenElements: true })
    .queryAll((node) => typeof node.props.d === 'string')
    .map((node) => node.props.d);

async function figureOf(group: MuscleGroupFigureKind) {
  await render(
    <ThemeProvider>
      <MuscleFigure group={group} testID="reference" />
    </ThemeProvider>,
  );
  return paths('reference');
}

describe('SessionOverview', () => {
  it('renders strength-only overview with main volume, quieter metrics, muscle groups, records, and a11y labels', async () => {
    await renderOverview();

    expect(screen.getByRole('header', { name: 'Session overview' })).toBeOnTheScreen();
    expect(byId('session-overview-performed-at')).toHaveTextContent('2026-12-25 · 08:05');
    expect(byId('session-overview-performed-at')).toHaveProp(
      'accessibilityLabel',
      'Performed at 2026-12-25 · 08:05',
    );
    expect(byId('session-overview-records')).toHaveTextContent('★ 2 records');
    expect(byId('session-overview-records')).toHaveProp(
      'accessibilityLabel',
      '2 personal records',
    );

    expect(byId('session-overview-main-value')).toHaveTextContent('480 kg');
    expect(byId('session-overview-main')).toHaveProp('accessibilityLabel', 'Volume, 480 kg');

    expect(byId('session-overview-duration')).toHaveTextContent('1:00:00');
    expect(byId('session-overview-metric-duration')).toHaveProp(
      'accessibilityLabel',
      'Duration, 1:00:00',
    );
    expect(byId('session-overview-exercises')).toHaveTextContent('2');
    expect(byId('session-overview-metric-exercises')).toHaveProp(
      'accessibilityLabel',
      '2 exercises',
    );
    expect(byId('session-overview-sets')).toHaveTextContent('3');
    expect(byId('session-overview-metric-sets')).toHaveProp('accessibilityLabel', '3 sets');
    expect(byId('session-overview-average_rpe')).toHaveTextContent('8.5');
    expect(byId('session-overview-metric-average_rpe')).toHaveProp(
      'accessibilityLabel',
      'Average RPE, 8.5',
    );

    expect(screen.queryByTestId('session-overview-distance')).toBeNull();
    expect(byId('session-overview-muscle-chest')).toHaveTextContent('Chest · 2 sets');
    expect(byId('session-overview-muscle-chest')).toHaveProp(
      'accessibilityLabel',
      'Chest, 2 sets',
    );
    expect(byId('session-overview-muscle-shoulders')).toHaveTextContent('Shoulders · 1 set');
    expect(byId('session-overview-muscle-shoulders')).toHaveProp(
      'accessibilityLabel',
      'Shoulders, 1 set',
    );

    // No set stars, no chart, no banner in AC-1 overview: the only images are the metric icons.
    expect(screen.getAllByRole('img').map((node) => node.props['aria-label'])).toEqual([
      'Volume',
      'Duration',
    ]);
  });

  it('marks volume, duration, distance, and calories with one icon each in place of their words', async () => {
    await renderOverview({
      session: session({ total_distance_km: 5, estimated_kcal: 320 }),
    });

    expect(drawn('session-overview-main', 'volume')).not.toHaveLength(0);
    for (const [id, icon] of [
      ['session-overview-metric-distance', 'distance'],
      ['session-overview-metric-duration', 'duration'],
      ['session-overview-calories', 'calories'],
    ] as const) {
      expect(drawn(id, icon)).not.toHaveLength(0);
    }
    for (const name of ['Volume', 'Distance', 'Duration', 'Calories']) {
      expect(screen.getByRole('img', { name })).toBeOnTheScreen();
      expect(screen.queryByText(name)).toBeNull();
    }
    // Metrics without an icon in this task keep their words.
    for (const name of ['Exercises', 'Sets', 'Average RPE']) {
      expect(screen.getByText(name)).toBeOnTheScreen();
    }
  });

  it('orders muscle groups with equal set counts as the catalog does', () => {
    // Neither the input order nor the alphabetical one.
    const groups = countMuscleGroups(
      (['cardio', 'full_body', 'core'] as const).map((muscle_group) => ({
        muscle_group,
        set_count: 2,
      })),
    );

    expect(groups.map((group) => group.muscleGroup)).toEqual(['core', 'full_body', 'cardio']);
  });

  it('draws each muscle group with its own figure, hidden beside its name', async () => {
    const chest = await figureOf('chest');
    const shoulders = await figureOf('shoulders');
    expect(chest).not.toEqual(shoulders);

    await renderOverview();

    expect(paths('session-overview-muscle-chest')).toEqual(chest);
    expect(paths('session-overview-muscle-shoulders')).toEqual(shoulders);
  });

  it('renders cardio-only session with distance as the main number in metric and imperial', async () => {
    const cardioSession = session({
      total_volume_kg: 0,
      total_distance_km: 5,
      duration_seconds: 1500,
      pr_count: 1,
      sets: [run('r1', { entry_order: 0 })],
    });

    await renderOverview({ session: cardioSession, unitSystem: 'metric' });
    expect(byId('session-overview-main-value')).toHaveTextContent('5.00 km');
    expect(byId('session-overview-main')).toHaveProp('accessibilityLabel', 'Distance, 5.00 km');
    expect(byId('session-overview-records')).toHaveTextContent('★ 1 record');
    expect(byId('session-overview-records')).toHaveProp(
      'accessibilityLabel',
      '1 personal record',
    );
    expect(byId('session-overview-muscle-cardio')).toHaveTextContent('Cardio · 1 set');
    expect(screen.queryByTestId('session-overview-average_rpe')).toBeNull();

    await renderOverview({ session: cardioSession, unitSystem: 'imperial' });
    expect(byId('session-overview-main-value')).toHaveTextContent('3.11 mi');
    expect(byId('session-overview-main')).toHaveProp('accessibilityLabel', 'Distance, 3.11 mi');
  });

  it('renders both strength volume and cardio distance in imperial units', async () => {
    await renderOverview({
      unitSystem: 'imperial',
      session: session({
        total_volume_kg: 480,
        total_distance_km: 5,
        pr_count: 0,
        sets: [
          set('b1', { entry_order: 0 }),
          set('b2', { entry_order: 2 }),
          run('r1', { entry_order: 1 }),
        ],
      }),
    });

    expect(byId('session-overview-main-value')).toHaveTextContent('1,058 lb');
    expect(byId('session-overview-main')).toHaveProp('accessibilityLabel', 'Volume, 1,058 lb');
    expect(byId('session-overview-distance')).toHaveTextContent('3.11 mi');
    expect(byId('session-overview-metric-distance')).toHaveProp(
      'accessibilityLabel',
      'Distance, 3.11 mi',
    );
    expect(byId('session-overview-exercises')).toHaveTextContent('3');
    expect(byId('session-overview-sets')).toHaveTextContent('3');
    expect(byId('session-overview-muscle-chest')).toHaveTextContent('Chest · 2 sets');
    expect(byId('session-overview-muscle-cardio')).toHaveTextContent('Cardio · 1 set');
    expect(screen.queryByTestId('session-overview-records')).toBeNull();
  });

  it('omits duration when null or 0, omits RPE when absent, and omits records when 0', async () => {
    await renderOverview({
      session: session({
        duration_seconds: null,
        total_volume_kg: 0,
        total_distance_km: 0,
        pr_count: 0,
        sets: [set('s1', { weight_kg: null, rpe: null })],
      }),
    });

    expect(byId('session-overview-main-value')).toHaveTextContent('1');
    expect(byId('session-overview-main')).toHaveProp('accessibilityLabel', '1 set');
    expect(byId('session-overview-exercises')).toHaveTextContent('1');
    expect(screen.queryByTestId('session-overview-duration')).toBeNull();
    expect(screen.queryByTestId('session-overview-average_rpe')).toBeNull();
    expect(screen.queryByTestId('session-overview-records')).toBeNull();

    await renderOverview({
      session: session({
        duration_seconds: 0,
        total_volume_kg: 480,
        pr_count: 0,
        sets: [set('s1', { rpe: null })],
      }),
    });

    expect(byId('session-overview-main-value')).toHaveTextContent('480 kg');
    expect(screen.queryByTestId('session-overview-duration')).toBeNull();
    expect(screen.queryByTestId('session-overview-average_rpe')).toBeNull();
    expect(screen.queryByTestId('session-overview-records')).toBeNull();
  });

  it('renders calories estimate, missing-weight link to body data, and omits when duration is missing or 0', async () => {
    jest.clearAllMocks();

    await renderOverview({
      session: session({ estimated_kcal: 320, calories_missing_weight_only: false }),
    });
    expect(byId('session-overview-calories-value')).toHaveTextContent('≈ 320 kcal · estimate');
    expect(byId('session-overview-calories')).toHaveProp(
      'accessibilityLabel',
      'Calories burned, approximately 320 kcal, estimate',
    );
    expect(screen.queryByTestId('session-overview-calories-missing-weight')).toBeNull();

    await renderOverview({
      session: session({
        duration_seconds: 1800,
        estimated_kcal: null,
        calories_missing_weight_only: true,
      }),
    });
    expect(screen.queryByTestId('session-overview-calories')).toBeNull();
    expect(byId('session-overview-calories-missing-weight')).toBeOnTheScreen();
    expect(
      screen.getByText('Add your body weight to estimate calories burned.'),
    ).toBeOnTheScreen();
    const link = screen.getByRole('link', { name: 'Add body weight' });
    await fireEvent.press(link);
    expect(router.push).toHaveBeenCalledWith('/(app)/profile/body');

    await renderOverview({
      session: session({
        duration_seconds: null,
        estimated_kcal: null,
        calories_missing_weight_only: false,
      }),
    });
    expect(screen.queryByTestId('session-overview-calories')).toBeNull();
    expect(screen.queryByTestId('session-overview-calories-missing-weight')).toBeNull();

    await renderOverview({
      session: session({ estimated_kcal: 0, calories_missing_weight_only: false }),
    });
    expect(screen.queryByTestId('session-overview-calories')).toBeNull();
    expect(screen.queryByTestId('session-overview-calories-missing-weight')).toBeNull();
  });

  it('renders same-template volume delta in metric and imperial with neutral non-judging color', async () => {
    const lightPalette = PALETTES[DEFAULT_LIGHT_THEME];
    const lightSpectrum = SPECTRUM.light;

    await renderOverview({
      unitSystem: 'metric',
      session: session({ total_volume_kg: 600, previous_template_volume_kg: 480 }),
    });
    const more = byId('session-overview-volume-comparison');
    expect(more).toHaveTextContent('+120 kg vs previous');
    expect(more).toHaveProp('accessibilityLabel', '120 kg more volume than previous session');
    const moreColor = StyleSheet.flatten(more.props.style).color;
    expect(moreColor).toBe(lightPalette.ink);
    expect(moreColor).not.toBe(lightSpectrum.recovery);
    expect(moreColor).not.toBe(lightSpectrum.danger);

    await renderOverview({
      unitSystem: 'imperial',
      session: session({ total_volume_kg: 600, previous_template_volume_kg: 480 }),
    });
    expect(byId('session-overview-volume-comparison')).toHaveTextContent('+265 lb vs previous');
    expect(byId('session-overview-volume-comparison')).toHaveProp(
      'accessibilityLabel',
      '265 lb more volume than previous session',
    );

    await renderOverview({
      unitSystem: 'metric',
      session: session({ total_volume_kg: 435, previous_template_volume_kg: 480 }),
    });
    const less = byId('session-overview-volume-comparison');
    expect(less).toHaveTextContent('−45 kg vs previous');
    expect(less).toHaveProp('accessibilityLabel', '45 kg less volume than previous session');
    const lessColor = StyleSheet.flatten(less.props.style).color;
    expect(lessColor).toBe(lightPalette.ink);
    expect(lessColor).not.toBe(lightSpectrum.danger);
    expect(lessColor).not.toBe(lightSpectrum.dangerText);

    await renderOverview({
      unitSystem: 'metric',
      session: session({ total_volume_kg: 480, previous_template_volume_kg: 480 }),
    });
    const equal = byId('session-overview-volume-comparison');
    expect(equal).toHaveTextContent('0 kg vs previous');
    expect(equal).toHaveProp('accessibilityLabel', 'Equal volume to previous session, 0 kg');
    expect(StyleSheet.flatten(equal.props.style).color).toBe(lightPalette.ink);

    for (const omitted of [
      { total_volume_kg: 480, previous_template_volume_kg: null },
      { total_volume_kg: 480, previous_template_volume_kg: 0 },
      { total_volume_kg: 0, previous_template_volume_kg: 480 },
    ]) {
      await renderOverview({ session: session(omitted) });
      expect(screen.queryByTestId('session-overview-volume-comparison')).toBeNull();
    }
  });
});
