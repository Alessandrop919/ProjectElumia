import type {
  ExerciseHistoryEntry,
  ExerciseHistorySet,
  WorkoutSessionSummaryResponse,
} from '@elumia/api-client';

import {
  buildExerciseTrend,
  HOME_SESSIONS,
  pickHomeExercise,
  TREND_SESSIONS,
} from '../exercise-trend';

jest.mock('@/lib/api', () => ({ apiClient: {} }));

const TODAY = new Date(2026, 11, 27);

type Values = Partial<ExerciseHistorySet>;

const set = (values: Values, isBest = true): ExerciseHistorySet => ({
  set_id: 'set',
  entry_order: 0,
  set_number: 1,
  is_best: isBest,
  weight_kg: null,
  reps: null,
  distance_km: null,
  duration_seconds: null,
  rpe: null,
  ...values,
});

const entry = (
  id: string,
  values: Values,
  overrides: Partial<ExerciseHistoryEntry> = {},
): ExerciseHistoryEntry => ({
  session_id: id,
  session_title: 'Session',
  performed_at: '2026-12-18T12:00:00',
  is_record_event: false,
  sets: [set(values)],
  ...overrides,
});

/** `sessions` are the best sets, newest first. */
const trend = (
  sessions: Values[],
  modality: 'strength' | 'cardio' = 'strength',
  unitSystem: 'metric' | 'imperial' = 'metric',
) =>
  buildExerciseTrend(
    sessions.map((values, i) => entry(`s${i}`, values)),
    { name: 'Bench Press', modality, unitSystem },
    TODAY,
  );

const weight = { weight_kg: 80, reps: 6 };
const bodyweight = { reps: 12 };
const run = { distance_km: 5, duration_seconds: 1500 };
const timed = { duration_seconds: 1500 };

const times = (length: number, values: Values) => Array<Values>(length).fill(values);

describe('buildExerciseTrend', () => {
  it('draws the best set of each session, oldest to newest', () => {
    const result = buildExerciseTrend(
      [
        entry('new', {}, { sets: [set({ weight_kg: 100 }, false), set(weight)] }),
        entry('old', { weight_kg: 72.5, reps: 1 }, { performed_at: '2026-12-11T12:00:00' }),
      ],
      { name: 'Bench Press', modality: 'strength', unitSystem: 'metric' },
      TODAY,
    );
    expect(result.points).toEqual([
      {
        id: 'old',
        value: 72.5,
        text: '72.5',
        unit: 'kg',
        detail: '1 rep',
        date: '11 December',
        record: false,
      },
      {
        id: 'new',
        value: 80,
        text: '80',
        unit: 'kg',
        detail: '6 reps',
        date: '18 December',
        record: false,
      },
    ]);
    expect(result.margin).toBe(2);
    expect(result.chartLabel).toBe('Bench Press, weight of the best set');
    expect(result.summary).toBe('Weight of the best set, last 2 sessions');
    expect(result.leftOutText).toBeUndefined();
  });

  it('tells equal weights apart by their repetitions', () => {
    const result = trend([
      { weight_kg: 80, reps: 8 },
      { weight_kg: 80, reps: 6 },
    ]);
    expect(result.points).toMatchObject([
      { id: 's1', value: 80, detail: '6 reps' },
      { id: 's0', value: 80, detail: '8 reps' },
    ]);
  });

  it('writes repetitions, distances, and durations', () => {
    expect(trend([{ reps: 1 }])).toMatchObject({
      margin: 2,
      chartLabel: 'Bench Press, repetitions of the best set',
      points: [{ value: 1, text: '1', unit: 'rep' }],
    });
    expect(trend([bodyweight]).points[0]).toMatchObject({ text: '12', unit: 'reps' });
    expect(trend([bodyweight]).points[0].detail).toBeUndefined();
    expect(trend([run], 'cardio')).toMatchObject({
      margin: 0.2,
      chartLabel: 'Bench Press, distance of the best set',
      points: [{ value: 5, text: '5.00', unit: 'km', detail: '25:00' }],
    });
    expect(trend([timed], 'cardio')).toMatchObject({
      margin: 60,
      chartLabel: 'Bench Press, duration of the best set',
      points: [{ value: 1500, text: '25:00', unit: '' }],
    });
    expect(trend([timed], 'cardio').points[0].detail).toBeUndefined();
  });

  it('keeps the same values and margin in both unit systems', () => {
    const metric = trend([weight, { weight_kg: 82.5, reps: 3 }]);
    const imperial = trend([weight, { weight_kg: 82.5, reps: 3 }], 'strength', 'imperial');
    expect(imperial.points.map((p) => p.value)).toEqual(metric.points.map((p) => p.value));
    expect(imperial.margin).toBe(metric.margin);
    expect(imperial.points[1]).toMatchObject({ text: '176.4', unit: 'lb' });
    expect(trend([run], 'cardio', 'imperial')).toMatchObject({
      margin: 0.2,
      points: [{ value: 5, text: '3.11', unit: 'mi' }],
    });
  });

  it('chooses weight or distance on a 4 to 4 tie', () => {
    const strength = trend([...times(4, bodyweight), ...times(4, weight)]);
    expect(strength.points).toHaveLength(4);
    expect(strength.points[0].unit).toBe('kg');
    const cardio = trend([...times(4, timed), ...times(4, run)], 'cardio');
    expect(cardio.points).toHaveLength(4);
    expect(cardio.points[0].unit).toBe('km');
  });

  it('counts a weight or distance of 0 as missing', () => {
    expect(trend([{ weight_kg: 0, reps: 8 }]).points[0]).toMatchObject({
      value: 8,
      unit: 'reps',
    });
    expect(
      trend([{ distance_km: 0, duration_seconds: 60 }], 'cardio').points[0],
    ).toMatchObject({ value: 60, text: '01:00' });
  });

  it.each([
    ['strength', weight, bodyweight, 'without a weight'],
    ['strength', bodyweight, weight, 'with a weight'],
    ['cardio', run, timed, 'without a distance'],
    ['cardio', timed, run, 'with a distance'],
  ] as const)('counts the %s sessions left out %#', (modality, drawn, other, why) => {
    const none = trend(times(3, drawn), modality);
    expect(none.leftOutText).toBeUndefined();
    const one = trend([other, drawn, drawn], modality);
    expect(one.points).toHaveLength(2);
    expect(one.leftOutText).toBe(`1 session ${why} is left out`);
    expect(one.summary).toContain('last 3 sessions');
    const several = trend([other, other, drawn, drawn, drawn], modality);
    expect(several.points).toHaveLength(3);
    expect(several.leftOutText).toBe(`2 sessions ${why} are left out`);
  });

  it('leaves out a session without a best set', () => {
    const result = buildExerciseTrend(
      [entry('a', weight), entry('b', weight, { sets: [set(weight, false)] })],
      { name: 'Bench Press', modality: 'strength', unitSystem: 'metric' },
      TODAY,
    );
    expect(result.points.map((p) => p.id)).toEqual(['a']);
    expect(result.leftOutText).toBe('1 session without a weight is left out');
  });

  it('marks a drawn record and drops a record that is left out', () => {
    const build = (values: Values) =>
      buildExerciseTrend(
        [entry('r', values, { is_record_event: true }), entry('a', weight), entry('b', weight)],
        { name: 'Bench Press', modality: 'strength', unitSystem: 'metric' },
        TODAY,
      ).points.map((p) => p.record);
    expect(build(weight)).toEqual([false, false, true]);
    expect(build(bodyweight)).toEqual([false, false]);
  });

  it('adds the year to a date outside the current one', () => {
    const result = buildExerciseTrend(
      [
        entry('next', weight, { performed_at: '2027-01-01T00:00:00' }),
        entry('first', weight, { performed_at: '2026-01-01T00:00:00' }),
        entry('last', weight, { performed_at: '2025-12-31T23:59:59' }),
      ],
      { name: 'Bench Press', modality: 'strength', unitSystem: 'metric' },
      TODAY,
    );
    expect(result.points.map((p) => p.date)).toEqual([
      '31 December 2025',
      '1 January',
      '1 January 2027',
    ]);
  });

  it('reads the latest 8 sessions only', () => {
    expect(TREND_SESSIONS).toBe(8);
    for (const length of [7, 8]) {
      expect(trend(times(length, weight)).points).toHaveLength(length);
    }
    const nine = trend(times(9, weight));
    expect(nine.points.map((p) => p.id)).toEqual(
      ['s7', 's6', 's5', 's4', 's3', 's2', 's1', 's0'],
    );
    expect(nine.summary).toBe('Weight of the best set, last 8 sessions');
    expect(nine.leftOutText).toBeUndefined();
  });

  it('names one session, and none', () => {
    expect(trend([weight]).summary).toBe('Weight of the best set, 1 session');
    expect(trend([])).toMatchObject({ points: [], summary: undefined, leftOutText: undefined });
  });
});

/** Each item is `[exercise, entry_order]`. */
const session = (...exercises: [string, number][]) =>
  ({
    exercises: exercises.map(([id, order]) => ({
      exercise_id: id,
      exercise_name: id.toUpperCase(),
      modality: 'strength',
      entry_order: order,
    })),
  }) as WorkoutSessionSummaryResponse;

const picked = (...sessions: WorkoutSessionSummaryResponse[]) =>
  pickHomeExercise(sessions)?.exerciseId;

describe('pickHomeExercise', () => {
  it('returns the exercise in the most sessions', () => {
    expect(pickHomeExercise([session(['a', 0]), session(['b', 0]), session(['b', 0])])).toEqual({
      exerciseId: 'b',
      name: 'B',
      modality: 'strength',
    });
  });

  it('counts an exercise in two blocks of one session once', () => {
    expect(
      picked(session(['a', 1], ['a', 2], ['b', 0]), session(['b', 0]), session(['a', 0])),
    ).toBe('b');
  });

  it('breaks a tie with the most recent session', () => {
    expect(picked(session(['a', 0]), session(['b', 0]))).toBe('a');
    expect(picked(session(['b', 0]), session(['a', 0]))).toBe('b');
  });

  it('breaks a tie in one session with the lowest entry order', () => {
    expect(picked(session(['a', 1], ['b', 0]), session(['a', 0], ['b', 1]))).toBe('b');
  });

  it('reads the latest 20 sessions only', () => {
    expect(HOME_SESSIONS).toBe(20);
    const older = (length: number) => Array(length).fill(session(['b', 0]));
    const newest = Array(10).fill(session(['a', 0]));
    // 10 to 9 in 19 sessions, a tie in 20, and the 21st is not read.
    expect(picked(...newest, ...older(9))).toBe('a');
    expect(picked(...newest, ...older(10))).toBe('a');
    expect(picked(...newest, ...older(11))).toBe('a');
    // The 20th session is read: without it, `b` would only tie with the more recent `a`.
    expect(picked(...Array(9).fill(session(['a', 0])), session(), ...older(10))).toBe('b');
  });

  it('returns nothing without sessions', () => {
    expect(pickHomeExercise([])).toBeNull();
  });
});
