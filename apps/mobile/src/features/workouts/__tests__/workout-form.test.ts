import {
  addExerciseBlock,
  addSet,
  changeSet,
  type EditableExerciseBlock,
  type EditableSetRow,
  moveBlock,
  nextLocalId,
  removeSet,
  summarizeBlock,
  validateWorkout,
  type WorkoutFormValues,
} from '@/features/workouts/workout-form';

function makeRow(values: Partial<EditableSetRow> = {}): EditableSetRow {
  return {
    localId: nextLocalId(),
    repsInput: '',
    weightInput: '',
    durationInput: '',
    distanceInput: '',
    rpeInput: '',
    ...values,
  };
}

function makeBlock(
  modality: 'strength' | 'cardio',
  sets: EditableSetRow[],
): EditableExerciseBlock {
  return {
    localId: nextLocalId(),
    exerciseId: modality,
    exerciseSlug: null,
    exerciseName: modality,
    modality,
    muscleGroup: modality === 'strength' ? 'chest' : 'cardio',
    equipment: 'none',
    showRpe: true,
    sets,
  };
}

const strength = (values: Partial<EditableSetRow> = {}) =>
  makeBlock('strength', [makeRow({ repsInput: '8', ...values })]);
const cardio = (values: Partial<EditableSetRow> = {}) =>
  makeBlock('cardio', [makeRow({ durationInput: '25:00', ...values })]);
const manySets = (count: number) =>
  makeBlock(
    'strength',
    Array.from({ length: count }, () => makeRow({ repsInput: '8' })),
  );

function form(values: Partial<WorkoutFormValues> = {}): WorkoutFormValues {
  return {
    title: 'Push',
    dateInput: '2026-03-10',
    timeInput: '12:00',
    performedAtTouched: false,
    durationMinutesInput: '',
    notes: '',
    blocks: [strength()],
    ...values,
  };
}

const NO_ERRORS = {
  titleError: null,
  dateTimeError: null,
  durationError: null,
  notesError: null,
  blocksError: null,
  setErrors: {},
};

/** The form is rejected for this one field and nothing else. */
function expectOnly(values: Partial<WorkoutFormValues>, error: object) {
  expect(validateWorkout(form(values), 'metric')).toEqual({
    ...NO_ERRORS,
    ...error,
    payload: null,
  });
}

function expectSetError(block: EditableExerciseBlock, message: string) {
  expect(validateWorkout(form({ blocks: [block] }), 'metric')).toEqual({
    ...NO_ERRORS,
    setErrors: { [block.sets[0].localId]: message },
    payload: null,
  });
}

const payloadOf = (values: Partial<WorkoutFormValues>, unit: 'metric' | 'imperial' = 'metric') => {
  const result = validateWorkout(form(values), unit);
  expect(result).toMatchObject(NO_ERRORS);
  return result.payload!;
};

describe('validateWorkout session limits', () => {
  it('accepts a title of 1 to 120 characters', () => {
    expect(payloadOf({ title: 'a' }).title).toBe('a');
    expect(payloadOf({ title: ` ${'a'.repeat(120)} ` }).title).toBe('a'.repeat(120));
    expectOnly({ title: '  ' }, { titleError: 'Enter a workout title.' });
    expectOnly({ title: 'a'.repeat(121) }, { titleError: 'Title must be 120 characters or fewer.' });
  });

  it('accepts notes of up to 2000 characters', () => {
    expect(payloadOf({ notes: '' }).notes).toBeNull();
    expect(payloadOf({ notes: 'a'.repeat(2000) }).notes).toBe('a'.repeat(2000));
    expectOnly({ notes: 'a'.repeat(2001) }, { notesError: 'Notes must be 2000 characters or fewer.' });
  });

  it('accepts a duration of 0 to 1440 whole minutes', () => {
    expect(payloadOf({ durationMinutesInput: '' }).duration_seconds).toBeNull();
    expect(payloadOf({ durationMinutesInput: '0' }).duration_seconds).toBe(0);
    expect(payloadOf({ durationMinutesInput: '1440' }).duration_seconds).toBe(86400);
    for (const durationMinutesInput of ['-1', '1441', '1.5']) {
      expectOnly(
        { durationMinutesInput },
        { durationError: 'Enter whole minutes between 0 and 1440.' },
      );
    }
  });

  it('needs 1 to 200 sets', () => {
    expectOnly({ blocks: [] }, { blocksError: 'Add at least one exercise before saving.' });
    expect(payloadOf({ blocks: [manySets(1)] }).sets).toHaveLength(1);
    expect(payloadOf({ blocks: [manySets(200)] }).sets).toHaveLength(200);
    expectOnly(
      { blocks: [manySets(200), manySets(1)] },
      { blocksError: 'A workout cannot exceed 200 total sets.' },
    );
  });
});

describe('validateWorkout date and time', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  const touched = (dateInput: string, timeInput: string) => ({
    performedAtTouched: true,
    dateInput,
    timeInput,
  });

  it('sends performed_at only when the date or time was touched', () => {
    expect(payloadOf({})).not.toHaveProperty('performed_at');
    expect(payloadOf(touched('2026-03-10', '12:00')).performed_at).toBe(
      new Date(2026, 2, 10, 12, 0).toISOString(),
    );
  });

  it.each([
    ['2025-01-01', '00:00'],
    ['2025-12-31', '23:59'],
    ['2024-02-29', '12:00'],
  ])('accepts %s %s', (date, time) => {
    jest.useFakeTimers({ now: new Date(2026, 2, 10, 12, 0) });
    expect(payloadOf(touched(date, time)).performed_at).toBeDefined();
  });

  it.each([
    ['2025-00-01', '12:00'],
    ['2025-13-01', '12:00'],
    ['2025-01-00', '12:00'],
    ['2025-01-32', '12:00'],
    ['2025-02-29', '12:00'],
    ['2025-01-01', '24:00'],
    ['2025-01-01', '12:60'],
  ])('rejects %s %s', (date, time) => {
    jest.useFakeTimers({ now: new Date(2026, 2, 10, 12, 0) });
    expectOnly(touched(date, time), {
      dateTimeError: 'Use YYYY-MM-DD and 24-hour HH:MM format.',
    });
  });

  it('accepts 5 minutes in the future and rejects 1 ms more', () => {
    jest.useFakeTimers({ now: new Date(2026, 2, 10, 11, 55) });
    expect(payloadOf(touched('2026-03-10', '12:00')).performed_at).toBeDefined();

    jest.setSystemTime(new Date(2026, 2, 10, 11, 54, 59, 999));
    expectOnly(touched('2026-03-10', '12:00'), {
      dateTimeError: 'Workout date/time cannot be more than 5 minutes in the future.',
    });
  });
});

describe('validateWorkout set limits', () => {
  it('accepts 1 to 1000 reps', () => {
    for (const reps of ['1', '1000']) {
      expect(payloadOf({ blocks: [strength({ repsInput: reps })] }).sets[0].reps).toBe(Number(reps));
    }
    for (const repsInput of ['0', '1001']) {
      expectSetError(strength({ repsInput }), 'Reps must be a whole number from 1 to 1000.');
    }
  });

  it('accepts RPE from 1 to 10 in 0.5 steps', () => {
    for (const rpe of ['1', '1.5', '10']) {
      expect(payloadOf({ blocks: [strength({ rpeInput: rpe })] }).sets[0].rpe).toBe(Number(rpe));
    }
    for (const rpeInput of ['0.5', '10.5', '1.25']) {
      expectSetError(strength({ rpeInput }), 'RPE must be between 1.0 and 10.0 in 0.5 steps.');
    }
  });

  it('accepts a weight of 0 to 2000 kg', () => {
    expect(payloadOf({ blocks: [strength({ weightInput: '0' })] }).sets[0].weight_kg).toBeNull();
    expect(payloadOf({ blocks: [strength({ weightInput: '2000' })] }).sets[0].weight_kg).toBe(2000);
    expectSetError(strength({ weightInput: '2000.01' }), 'Weight cannot exceed 2000 kg.');
    expectSetError(
      strength({ weightInput: '-0.01' }),
      'Enter a valid KG value (0 or blank for BW).',
    );
  });

  it('accepts a cardio duration of 1 second to 24 hours', () => {
    for (const [durationInput, seconds] of [
      ['00:01', 1],
      ['24:00:00', 86400],
    ] as const) {
      expect(payloadOf({ blocks: [cardio({ durationInput })] }).sets[0].duration_seconds).toBe(
        seconds,
      );
    }
    for (const durationInput of ['00:00', '24:00:01', '']) {
      expectSetError(cardio({ durationInput }), 'Duration must use MM:SS or H:MM:SS (1s..24h).');
    }
  });

  it('accepts a distance of 0 to 1000 km', () => {
    expect(payloadOf({ blocks: [cardio({ distanceInput: '0' })] }).sets[0].distance_km).toBeNull();
    expect(payloadOf({ blocks: [cardio({ distanceInput: '1000' })] }).sets[0].distance_km).toBe(
      1000,
    );
    expectSetError(cardio({ distanceInput: '1000.001' }), 'Distance cannot exceed 1000 km.');
    expectSetError(
      cardio({ distanceInput: '-0.001' }),
      'Enter a valid KM value (0 or blank for duration-only).',
    );
  });

  it('applies the metric limits to converted imperial values', () => {
    const atLimit = payloadOf(
      { blocks: [strength({ weightInput: '4409.25' }), cardio({ distanceInput: '621.37' })] },
      'imperial',
    );
    expect(atLimit.sets[0].weight_kg).toBe(2000);
    expect(atLimit.sets[1].distance_km).toBe(999.998);

    for (const [block, message] of [
      [strength({ weightInput: '4409.26' }), 'Weight cannot exceed 2000 kg.'],
      [cardio({ distanceInput: '621.38' }), 'Distance cannot exceed 1000 km.'],
    ] as const) {
      expect(validateWorkout(form({ blocks: [block] }), 'imperial').setErrors).toEqual({
        [block.sets[0].localId]: message,
      });
    }
  });
});

describe('validateWorkout payload', () => {
  it('converts imperial input and records order and template', () => {
    const values = form({
      blocks: [strength({ weightInput: '225' }), cardio({ distanceInput: '3.1' })],
    });
    expect(validateWorkout(values, 'imperial', 'tpl').payload).toEqual({
      title: 'Push',
      duration_seconds: null,
      notes: null,
      template_id: 'tpl',
      sets: [
        {
          exercise_id: 'strength',
          entry_order: 0,
          set_number: 1,
          reps: 8,
          weight_kg: 102.06,
          rpe: null,
        },
        {
          exercise_id: 'cardio',
          entry_order: 1,
          set_number: 1,
          duration_seconds: 1500,
          distance_km: 4.989,
          rpe: null,
        },
      ],
    });
  });

  it('sends the stored values for untouched weight and distance', () => {
    const { sets } = payloadOf(
      {
        blocks: [
          strength({ weightInput: '225', initialWeightInput: '225', originalWeightKg: 102.0583 }),
          cardio({ distanceInput: '3.1', initialDistanceInput: '3.1', originalDistanceKm: 5 }),
        ],
      },
      'imperial',
    );
    expect(sets[0].weight_kg).toBe(102.0583);
    expect(sets[1].distance_km).toBe(5);
  });
});

describe('block operations', () => {
  const three = () => [strength(), cardio(), strength()];
  const ids = (blocks: readonly EditableExerciseBlock[]) => blocks.map((block) => block.localId);

  it('adds an exercise at the end with one empty set', () => {
    const blocks = [strength()];
    const next = addExerciseBlock(blocks, {
      id: 'row',
      slug: 'row',
      name: 'Row',
      modality: 'strength',
      muscle_group: 'back',
      equipment: 'barbell',
      is_custom: false,
      is_in_use: false,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    });
    expect(blocks).toHaveLength(1);
    expect(next[0]).toBe(blocks[0]);
    expect(next[1]).toEqual({
      localId: expect.any(String),
      exerciseId: 'row',
      exerciseSlug: 'row',
      exerciseName: 'Row',
      modality: 'strength',
      muscleGroup: 'back',
      equipment: 'barbell',
      showRpe: false,
      sets: [
        {
          localId: expect.any(String),
          repsInput: '',
          weightInput: '',
          durationInput: '',
          distanceInput: '',
          rpeInput: '',
        },
      ],
    });
  });

  it('moves a block one place up to each end', () => {
    const blocks = three();
    const [a, b, c] = ids(blocks);
    expect(ids(moveBlock(blocks, 1, -1))).toEqual([b, a, c]);
    expect(ids(moveBlock(blocks, 1, 1))).toEqual([a, c, b]);
    expect(ids(blocks)).toEqual([a, b, c]);
  });

  it.each([
    [0, -1],
    [2, 1],
    [-1, 1],
    [3, -1],
  ] as const)('does not move index %i by %i', (index, direction) => {
    const blocks = three();
    expect(ids(moveBlock(blocks, index, direction))).toEqual(ids(blocks));
  });

  it('adds a copy of the last set to that block only', () => {
    const blocks = [
      makeBlock('strength', [makeRow({ repsInput: '5' }), makeRow({ repsInput: '8' })]),
      cardio(),
    ];
    const next = addSet(blocks, blocks[0].localId);
    const copy = next[0].sets[2];
    expect(copy).toEqual({ ...blocks[0].sets[1], localId: copy.localId });
    expect(copy.localId).not.toBe(blocks[0].sets[1].localId);
    expect(next[1]).toBe(blocks[1]);
    expect(blocks[0].sets).toHaveLength(2);
  });

  it('removes a set, but not the only one', () => {
    const blocks = [makeBlock('strength', [makeRow(), makeRow()])];
    const [first, second] = blocks[0].sets;
    const next = removeSet(blocks, blocks[0].localId, first.localId);
    expect(next[0].sets).toEqual([second]);
    expect(removeSet(next, blocks[0].localId, second.localId)[0].sets).toEqual([second]);
    expect(blocks[0].sets).toHaveLength(2);
  });

  it('changes one value of one set', () => {
    const blocks = [makeBlock('strength', [makeRow(), makeRow()]), strength()];
    const [first, second] = blocks[0].sets;
    const next = changeSet(blocks, blocks[0].localId, second.localId, 'weightInput', '60');
    expect(next[0].sets).toEqual([first, { ...second, weightInput: '60' }]);
    expect(next[1]).toBe(blocks[1]);
    expect(second.weightInput).toBe('');
  });
});

describe('summarizeBlock', () => {
  const lifts = (...sets: Partial<EditableSetRow>[]) =>
    makeBlock(
      'strength',
      sets.map((values) => makeRow({ repsInput: '8', weightInput: '80', ...values })),
    );
  const runs = (...sets: Partial<EditableSetRow>[]) =>
    makeBlock(
      'cardio',
      sets.map((values) => makeRow({ durationInput: '25:00', distanceInput: '5', ...values })),
    );

  it.each([
    ['metric', 'kg'],
    ['imperial', 'lb'],
  ] as const)('sums up equal sets in %s units', (unitSystem, unit) => {
    expect(summarizeBlock(lifts({}, {}, {}, {}), unitSystem)).toBe(`4 × 8 · 80 ${unit}`);
  });

  it.each([
    ['metric', 'km'],
    ['imperial', 'mi'],
  ] as const)('sums up cardio in %s units', (unitSystem, unit) => {
    expect(summarizeBlock(runs({}), unitSystem)).toBe(`25:00 · 5 ${unit}`);
  });

  it('shows ranges from the lowest to the highest value', () => {
    const block = lifts({ repsInput: '10', weightInput: '70' }, { repsInput: '6' }, {});
    expect(summarizeBlock(block, 'metric')).toBe('3 × 6-10 · 70-80 kg');
    const cardioBlock = runs({ durationInput: '1:00:00', distanceInput: '10' }, {});
    expect(summarizeBlock(cardioBlock, 'metric')).toBe('25:00-1:00:00 · 5-10 km');
  });

  it('compares values as numbers, with a comma or a point', () => {
    const block = lifts({ weightInput: '82,5' }, { weightInput: '82.50' });
    expect(summarizeBlock(block, 'metric')).toBe('2 × 8 · 82.5 kg');
    expect(summarizeBlock(runs({ durationInput: '24:60' }, {}), 'metric')).toBe('25:00 · 5 km');
  });

  it.each([
    [{ weightInput: '' }, '1 × 8'],
    [{ weightInput: '0' }, '1 × 8'],
    [{ weightInput: '-0.1' }, '1 × 8'],
    [{ weightInput: 'x' }, '1 × 8'],
    [{ weightInput: '0.1' }, '1 × 8 · 0.1 kg'],
    [{ repsInput: '' }, '80 kg'],
    [{ repsInput: '0' }, '80 kg'],
    [{ repsInput: '1' }, '1 × 1 · 80 kg'],
  ])('leaves out empty strength values: %j', (values, summary) => {
    expect(summarizeBlock(lifts(values), 'metric')).toBe(summary);
  });

  it.each([
    [{ distanceInput: '' }, '25:00'],
    [{ distanceInput: '0' }, '25:00'],
    [{ distanceInput: '0.1' }, '25:00 · 0.1 km'],
    [{ durationInput: '' }, '5 km'],
    [{ durationInput: '0:00' }, '5 km'],
    [{ durationInput: '0:01' }, '00:01 · 5 km'],
    [{ durationInput: '24:00:00' }, '24:00:00 · 5 km'],
    [{ durationInput: '24:00:01' }, '5 km'],
  ])('leaves out empty cardio values: %j', (values, summary) => {
    expect(summarizeBlock(runs(values), 'metric')).toBe(summary);
  });

  it('leaves the empty sets out of the range, not out of the count', () => {
    expect(summarizeBlock(lifts({}, { repsInput: '', weightInput: '' }), 'metric')).toBe(
      '2 × 8 · 80 kg',
    );
  });

  it('is empty when no set has a value', () => {
    expect(summarizeBlock(lifts({ repsInput: '', weightInput: '' }), 'metric')).toBe('');
    expect(summarizeBlock(runs({ durationInput: '', distanceInput: '' }), 'metric')).toBe('');
  });
});
