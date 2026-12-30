import type { WorkoutSessionDetailResponse, WorkoutSetResponse } from '@elumia/api-client';

import { buildSessionOverview, formatPerformedAt } from '../session-overview';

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
  pr_count: 0,
  template_id: null,
  created_at: '2026-12-25T08:00:00Z',
  updated_at: '2026-12-25T08:00:00Z',
  sets: [set('s1'), set('s2', { set_number: 2 })],
  ...values,
});

describe('workouts/session-overview.ts', () => {
  it('formats local date and time and falls back on invalid timestamps', () => {
    const iso = new Date(2026, 0, 5, 9, 4).toISOString();
    expect(formatPerformedAt(iso)).toBe('2026-01-05 · 09:04');
    expect(formatPerformedAt('not-a-date')).toBe('not-a-date');
    expect(formatPerformedAt('   ')).toBe('');
  });

  it('computes overview for a strength-only session in metric and imperial', () => {
    const data = session({
      pr_count: 1,
      sets: [
        set('c1', { muscle_group: 'chest', rpe: 8 }),
        set('c2', { muscle_group: 'chest', set_number: 2, rpe: 9 }),
        set('b1', {
          exercise_id: 'row',
          exercise_name: 'Barbell row',
          muscle_group: 'back',
          entry_order: 1,
          rpe: 8.5,
        }),
      ],
    });

    const metric = buildSessionOverview(data, 'metric');
    expect(metric.performedAtText).toBe('2026-12-25 · 08:05');
    expect(metric.performedAtLabel).toBe('Performed at 2026-12-25 · 08:05');
    expect(metric.mainMetric).toEqual({
      id: 'volume',
      label: 'Volume',
      value: '480 kg',
      accessibilityLabel: 'Volume, 480 kg',
    });
    expect(metric.metrics).toEqual([
      {
        id: 'duration',
        label: 'Duration',
        value: '1:00:00',
        accessibilityLabel: 'Duration, 1:00:00',
      },
      { id: 'exercises', label: 'Exercises', value: '2', accessibilityLabel: '2 exercises' },
      { id: 'sets', label: 'Sets', value: '3', accessibilityLabel: '3 sets' },
      { id: 'average_rpe', label: 'Average RPE', value: '8.5', accessibilityLabel: 'Average RPE, 8.5' },
    ]);
    expect(metric.muscleGroups).toEqual([
      { muscleGroup: 'chest', label: 'Chest', setCount: 2 },
      { muscleGroup: 'back', label: 'Back', setCount: 1 },
    ]);
    expect(metric.recordsText).toBe('★ 1 record');
    expect(metric.recordsLabel).toBe('1 personal record');

    const imperial = buildSessionOverview(data, 'imperial');
    expect(imperial.mainMetric).toEqual({
      id: 'volume',
      label: 'Volume',
      value: '1,058 lb',
      accessibilityLabel: 'Volume, 1,058 lb',
    });
  });

  it('computes overview for a cardio-only session with distance as the main metric', () => {
    const data = session({
      total_volume_kg: 0,
      total_distance_km: 5,
      duration_seconds: 1500,
      sets: [run('r1', { entry_order: 0 })],
    });

    const metric = buildSessionOverview(data, 'metric');
    expect(metric.mainMetric).toEqual({
      id: 'distance',
      label: 'Distance',
      value: '5.00 km',
      accessibilityLabel: 'Distance, 5.00 km',
    });
    expect(metric.metrics.map((m) => m.id)).toEqual(['duration', 'exercises', 'sets']);
    expect(metric.muscleGroups).toEqual([
      { muscleGroup: 'cardio', label: 'Cardio', setCount: 1 },
    ]);

    const imperial = buildSessionOverview(data, 'imperial');
    expect(imperial.mainMetric).toEqual({
      id: 'distance',
      label: 'Distance',
      value: '3.11 mi',
      accessibilityLabel: 'Distance, 3.11 mi',
    });
  });

  it('shows volume as main metric and distance as quieter metric when both exist', () => {
    const data = session({
      total_volume_kg: 1200,
      total_distance_km: 3.5,
      sets: [
        set('s1', { entry_order: 0, muscle_group: 'legs' }),
        run('r1', { entry_order: 1, distance_km: 3.5 }),
        run('r2', { entry_order: 1, set_number: 2, distance_km: 0 }),
      ],
    });

    const overview = buildSessionOverview(data, 'metric');
    expect(overview.mainMetric?.id).toBe('volume');
    expect(overview.mainMetric?.value).toBe('1,200 kg');
    expect(overview.metrics.map((m) => [m.id, m.value])).toEqual([
      ['distance', '3.50 km'],
      ['duration', '1:00:00'],
      ['exercises', '2'],
      ['sets', '3'],
    ]);
    expect(overview.muscleGroups).toEqual([
      { muscleGroup: 'cardio', label: 'Cardio', setCount: 2 },
      { muscleGroup: 'legs', label: 'Legs', setCount: 1 },
    ]);
  });

  it('aggregates muscle-group sets and counts entries when an exercise is done twice', () => {
    const data = session({
      sets: [
        set('b3', { entry_order: 2, set_number: 1, weight_kg: 70 }),
        run('r1', { entry_order: 1 }),
        set('b1', { entry_order: 0, set_number: 1 }),
        set('b2', { entry_order: 0, set_number: 2 }),
      ],
    });

    const overview = buildSessionOverview(data, 'metric');
    expect(overview.exerciseCount).toBe(3);
    expect(overview.setCount).toBe(4);
    expect(overview.muscleGroups).toEqual([
      { muscleGroup: 'chest', label: 'Chest', setCount: 3 },
      { muscleGroup: 'cardio', label: 'Cardio', setCount: 1 },
    ]);
  });

  it('sorts tied muscle groups deterministically regardless of set input order', () => {
    const data = session({
      sets: [
        set('l1', { exercise_id: 'squat', muscle_group: 'legs', entry_order: 2 }),
        set('b1', { exercise_id: 'row', muscle_group: 'back', entry_order: 1 }),
        set('c1', { exercise_id: 'bench', muscle_group: 'chest', entry_order: 0 }),
      ],
    });

    const overview = buildSessionOverview(data, 'metric');
    expect(overview.muscleGroups.map((g) => g.muscleGroup)).toEqual(['chest', 'back', 'legs']);
  });

  it('handles RPE boundaries: none, partial, exact limits (1 and 10), invalid (0), and rounding', () => {
    expect(buildSessionOverview(session(), 'metric').averageRpe).toBeNull();

    const partial = buildSessionOverview(
      session({
        sets: [
          set('s1', { rpe: 8 }),
          set('s2', { set_number: 2, rpe: null }),
          set('s3', { set_number: 3, rpe: 9 }),
          set('s4', { set_number: 4, rpe: 9 }),
        ],
      }),
      'metric',
    );
    expect(partial.averageRpe).toBe(8.7);

    const exactLimits = buildSessionOverview(
      session({
        sets: [
          set('s1', { rpe: 1 }),
          set('s2', { set_number: 2, rpe: 10 }),
          set('s3', { set_number: 3, rpe: 0 }),
          set('s4', { set_number: 4, rpe: Number.NaN }),
        ],
      }),
      'metric',
    );
    expect(exactLimits.averageRpe).toBe(5.5);
  });

  it('promotes duration or sets when volume and distance are 0 and omits absent durations', () => {
    const durationMain = buildSessionOverview(
      session({
        total_volume_kg: 0,
        total_distance_km: 0,
        duration_seconds: 1,
        sets: [set('s1', { weight_kg: null })],
      }),
      'metric',
    );
    expect(durationMain.mainMetric).toEqual({
      id: 'duration',
      label: 'Duration',
      value: '00:01',
      accessibilityLabel: 'Duration, 00:01',
    });
    expect(durationMain.metrics.map((m) => m.id)).toEqual(['exercises', 'sets']);

    for (const missingDuration of [null, 0, -10]) {
      const setsMain = buildSessionOverview(
        session({
          total_volume_kg: 0,
          total_distance_km: 0,
          duration_seconds: missingDuration,
          sets: [set('s1', { weight_kg: null }), set('s2', { set_number: 2, weight_kg: null })],
        }),
        'metric',
      );
      expect(setsMain.mainMetric).toEqual({
        id: 'sets',
        label: 'Sets',
        value: '2',
        accessibilityLabel: '2 sets',
      });
      expect(setsMain.metrics.map((m) => m.id)).toEqual(['exercises']);
    }
  });

  it('handles record boundaries (0, negative, 1, >1) and empty sessions', () => {
    expect(buildSessionOverview(session({ pr_count: 0 }), 'metric').recordsText).toBeNull();
    expect(buildSessionOverview(session({ pr_count: -1 }), 'metric').recordsText).toBeNull();
    expect(buildSessionOverview(session({ pr_count: 2 }), 'metric')).toMatchObject({
      prCount: 2,
      recordsText: '★ 2 records',
      recordsLabel: '2 personal records',
    });

    const empty = buildSessionOverview(
      session({
        duration_seconds: null,
        total_volume_kg: 0,
        total_distance_km: 0,
        pr_count: 0,
        sets: [],
      }),
      'metric',
    );
    expect(empty.mainMetric).toBeNull();
    expect(empty.metrics).toEqual([]);
    expect(empty.calories).toBeNull();
    expect(empty.volumeComparison).toBeNull();
    expect(empty.muscleGroups).toEqual([]);
    expect(empty.recordsText).toBeNull();
  });

  it('builds calories estimate, missing-weight prompt, and missing-duration null states with boundaries', () => {
    expect(
      buildSessionOverview(
        session({ estimated_kcal: 320, calories_missing_weight_only: false }),
        'metric',
      ).calories,
    ).toEqual({
      kind: 'estimate',
      value: '≈ 320 kcal',
      qualifier: 'estimate',
      accessibilityLabel: 'Calories burned, approximately 320 kcal, estimate',
    });

    expect(
      buildSessionOverview(
        session({ estimated_kcal: 1, calories_missing_weight_only: false }),
        'metric',
      ).calories,
    ).toEqual({
      kind: 'estimate',
      value: '≈ 1 kcal',
      qualifier: 'estimate',
      accessibilityLabel: 'Calories burned, approximately 1 kcal, estimate',
    });

    expect(
      buildSessionOverview(
        session({ estimated_kcal: 1250, calories_missing_weight_only: false }),
        'metric',
      ).calories,
    ).toEqual({
      kind: 'estimate',
      value: '≈ 1,250 kcal',
      qualifier: 'estimate',
      accessibilityLabel: 'Calories burned, approximately 1,250 kcal, estimate',
    });

    expect(
      buildSessionOverview(
        session({ estimated_kcal: null, calories_missing_weight_only: true }),
        'metric',
      ).calories,
    ).toEqual({ kind: 'missing_weight' });

    expect(
      buildSessionOverview(
        session({ estimated_kcal: undefined, calories_missing_weight_only: true }),
        'metric',
      ).calories,
    ).toEqual({ kind: 'missing_weight' });

    for (const emptyCase of [
      { estimated_kcal: null, calories_missing_weight_only: false },
      { estimated_kcal: undefined, calories_missing_weight_only: undefined },
      { estimated_kcal: 0, calories_missing_weight_only: false },
      { estimated_kcal: 0, calories_missing_weight_only: true },
      { estimated_kcal: -50, calories_missing_weight_only: false },
      { estimated_kcal: Number.NaN, calories_missing_weight_only: false },
    ]) {
      expect(buildSessionOverview(session(emptyCase), 'metric').calories).toBeNull();
    }
  });

  it('builds same-template volume comparison for more, less, equal, imperial, and absent boundaries', () => {
    expect(
      buildSessionOverview(
        session({ total_volume_kg: 600, previous_template_volume_kg: 480 }),
        'metric',
      ).volumeComparison,
    ).toEqual({
      deltaText: '+120 kg',
      text: '+120 kg vs previous',
      accessibilityLabel: '120 kg more volume than previous session',
    });

    expect(
      buildSessionOverview(
        session({ total_volume_kg: 600, previous_template_volume_kg: 480 }),
        'imperial',
      ).volumeComparison,
    ).toEqual({
      deltaText: '+265 lb',
      text: '+265 lb vs previous',
      accessibilityLabel: '265 lb more volume than previous session',
    });

    expect(
      buildSessionOverview(
        session({ total_volume_kg: 435, previous_template_volume_kg: 480 }),
        'metric',
      ).volumeComparison,
    ).toEqual({
      deltaText: '−45 kg',
      text: '−45 kg vs previous',
      accessibilityLabel: '45 kg less volume than previous session',
    });

    expect(
      buildSessionOverview(
        session({ total_volume_kg: 435, previous_template_volume_kg: 480 }),
        'imperial',
      ).volumeComparison,
    ).toEqual({
      deltaText: '−99 lb',
      text: '−99 lb vs previous',
      accessibilityLabel: '99 lb less volume than previous session',
    });

    expect(
      buildSessionOverview(
        session({ total_volume_kg: 480, previous_template_volume_kg: 480 }),
        'metric',
      ).volumeComparison,
    ).toEqual({
      deltaText: '0 kg',
      text: '0 kg vs previous',
      accessibilityLabel: 'Equal volume to previous session, 0 kg',
    });

    expect(
      buildSessionOverview(
        session({ total_volume_kg: 480, previous_template_volume_kg: 480 }),
        'imperial',
      ).volumeComparison,
    ).toEqual({
      deltaText: '0 lb',
      text: '0 lb vs previous',
      accessibilityLabel: 'Equal volume to previous session, 0 lb',
    });

    // Sub-half-unit difference rounds to 0 without a minus/plus sign.
    expect(
      buildSessionOverview(
        session({ total_volume_kg: 480.2, previous_template_volume_kg: 480 }),
        'metric',
      ).volumeComparison,
    ).toEqual({
      deltaText: '0 kg',
      text: '0 kg vs previous',
      accessibilityLabel: 'Equal volume to previous session, 0 kg',
    });

    for (const absentCase of [
      { total_volume_kg: 480, previous_template_volume_kg: null },
      { total_volume_kg: 480, previous_template_volume_kg: undefined },
      { total_volume_kg: 480, previous_template_volume_kg: 0 },
      { total_volume_kg: 480, previous_template_volume_kg: -100 },
      { total_volume_kg: 0, previous_template_volume_kg: 480 },
      { total_volume_kg: 0, previous_template_volume_kg: 0 },
    ]) {
      expect(buildSessionOverview(session(absentCase), 'metric').volumeComparison).toBeNull();
    }
  });
});
