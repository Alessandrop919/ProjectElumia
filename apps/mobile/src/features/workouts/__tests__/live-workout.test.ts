import type { ExerciseResponse, WorkoutTemplateDetailResponse } from '@elumia/api-client';

import {
  buildSaveRequest,
  completeSet,
  deserializeLiveWorkout,
  extendRest,
  finishWorkout,
  getElapsedSeconds,
  getRestRemainingSeconds,
  getSetCounts,
  getSetError,
  type LiveWorkout,
  markSaveUncertain,
  serializeLiveWorkout,
  skipRest,
  startLiveWorkout,
  undoSet,
  updateLiveBlocks,
} from '@/features/workouts/live-workout';
import {
  addExerciseBlock,
  addSet,
  changeSet,
  moveBlock,
  removeSet,
} from '@/features/workouts/workout-form';

const START = new Date(2026, 2, 10, 18, 0, 0, 0).getTime();
const at = (seconds: number) => START + seconds * 1000;

const exercise = (modality: 'strength' | 'cardio') =>
  ({
    id: modality,
    slug: null,
    name: modality,
    modality,
    muscle_group: modality === 'strength' ? 'chest' : 'cardio',
    equipment: 'none',
  }) as unknown as ExerciseResponse;

const target = {
  target_reps_min: 6,
  target_reps_max: 8,
  suggested_weight_kg: 100,
  target_duration_seconds: null,
  target_distance_km: null,
};

const template = {
  id: 'tpl-1',
  name: 'Push Day',
  exercises: [
    {
      exercise_id: 'bench',
      exercise_slug: null,
      exercise_name: 'Bench',
      modality: 'strength',
      muscle_group: 'chest',
      equipment: 'barbell',
      sets: [target, target],
    },
    {
      exercise_id: 'run',
      exercise_slug: null,
      exercise_name: 'Run',
      modality: 'cardio',
      muscle_group: 'cardio',
      equipment: 'none',
      sets: [{ ...target, suggested_weight_kg: null, target_duration_seconds: 600 }],
    },
  ],
} as unknown as WorkoutTemplateDetailResponse;

const ids = (w: LiveWorkout) => w.blocks.flatMap((b) => b.sets.map((row) => row.localId));

const edit = (w: LiveWorkout, set: number, field: Parameters<typeof changeSet>[3], value: string) =>
  updateLiveBlocks(w, (blocks) => {
    const id = ids(w)[set];
    const block = blocks.find((b) => b.sets.some((row) => row.localId === id))!;
    return changeSet(blocks, block.localId, id, field, value);
  });

/** The template with every set valid. */
function ready(unitSystem: 'metric' | 'imperial' = 'metric'): LiveWorkout {
  const started = startLiveWorkout({ unitSystem, template }, START);
  return edit(edit(started, 0, 'repsInput', '8'), 1, 'repsInput', '8');
}

const complete = (w: LiveWorkout, set: number, seconds = 0) =>
  completeSet(w, ids(w)[set], at(seconds));

describe('start', () => {
  it('starts from a template or empty', () => {
    const w = startLiveWorkout({ unitSystem: 'metric', template }, START);
    expect(w).toMatchObject({ title: 'Push Day', templateId: 'tpl-1', startedAt: START });
    expect(w.currentSetId).toBe(ids(w)[0]);
    expect(w.blocks[0].sets[0].repsHint).toBe('6-8');
    expect(getSetCounts(w)).toEqual({ completed: 0, total: 3 });
    expect(getElapsedSeconds(w, START)).toBe(0);

    const empty = startLiveWorkout({ unitSystem: 'metric' }, START);
    expect(empty).toMatchObject({ title: 'Workout', templateId: null, currentSetId: null });
    const added = updateLiveBlocks(empty, (b) => addExerciseBlock(b, exercise('strength')));
    expect(added.currentSetId).toBe(ids(added)[0]);
  });
});

describe('check-off', () => {
  it('moves to the next open set after it, else the first open one', () => {
    const middle = complete(ready(), 1);
    expect(middle.currentSetId).toBe(ids(middle)[2]);
    const last = complete(middle, 2);
    expect(last.currentSetId).toBe(ids(last)[0]);
    const all = complete(last, 0);
    expect(all.currentSetId).toBeNull();
    expect(all.rest).toBeNull();
  });

  it('reopens a set, makes it current, and stops the rest', () => {
    const w = complete(complete(ready(), 0), 1);
    const undone = undoSet(w, ids(w)[0]);
    expect(undone.currentSetId).toBe(ids(w)[0]);
    expect(undone.rest).toBeNull();
    expect(undoSet(undone, ids(w)[0])).toBe(undone);
  });

  it('ignores an unknown or already completed set', () => {
    const w = complete(ready(), 0);
    expect(completeSet(w, 'nope', START)).toBe(w);
    expect(complete(w, 0, 10)).toBe(w);
    expect(getSetError(w, 'nope')).toBeNull();
  });

  it.each([
    ['repsInput', ['1', '1000'], ['', '0', '1001']],
    ['weightInput', ['', '0', '2000'], ['-1', '2000.01']],
  ] as const)('checks %s at its limits', (field, valid, invalid) => {
    for (const value of valid) {
      const w = edit(ready(), 0, field, value);
      expect(getSetError(w, ids(w)[0])).toBeNull();
      expect(complete(w, 0).completedSetIds).toHaveLength(1);
    }
    for (const value of invalid) {
      const w = edit(ready(), 0, field, value);
      expect(getSetError(w, ids(w)[0])).toEqual(expect.any(String));
      expect(complete(w, 0)).toBe(w);
    }
  });

  it.each([
    ['rpeInput', ['1', '10'], ['0.5', '10.5']],
    ['durationInput', ['00:01', '24:00:00'], ['', '00:00', '24:00:01']],
    ['distanceInput', ['', '1000'], ['-1', '1000.01']],
  ] as const)('checks cardio %s at its limits', (field, valid, invalid) => {
    const base = updateLiveBlocks(ready(), (blocks) =>
      blocks.map((b) => ({ ...b, showRpe: true })),
    );
    for (const value of valid) {
      const w = edit(base, 2, field, value);
      expect(getSetError(w, ids(w)[2])).toBeNull();
    }
    for (const value of invalid) {
      const w = edit(base, 2, field, value);
      expect(complete(w, 2)).toBe(w);
    }
  });
});

describe('rest', () => {
  it('counts 90 seconds from the clock and never below zero', () => {
    const w = complete(ready(), 0);
    expect(w.rest).toEqual({ setId: ids(w)[0], restEndsAt: at(90), totalSeconds: 90 });
    expect(getRestRemainingSeconds(w, START)).toBe(90);
    expect(getRestRemainingSeconds(w, at(90) - 1)).toBe(1);
    expect(getRestRemainingSeconds(w, at(90))).toBe(0);
    expect(getRestRemainingSeconds(w, at(90) + 1)).toBe(0);
    expect(skipRest(w).rest).toBeNull();
    expect(complete(w, 1, 30).rest).toMatchObject({ restEndsAt: at(120), totalSeconds: 90 });
  });

  it('extends the total only when the remaining rest exceeds it', () => {
    const w = complete(ready(), 0);
    expect(extendRest(w, at(15)).rest).toMatchObject({ restEndsAt: at(105), totalSeconds: 90 });
    expect(extendRest(w, at(14)).rest?.totalSeconds).toBe(91);
    expect(extendRest(w, at(90))).toBe(w);
    expect(extendRest(skipRest(w), START).rest).toBeNull();
  });

  it('stops when its set is removed or no set is open', () => {
    const w = complete(ready(), 0);
    const block = w.blocks[0].localId;
    expect(updateLiveBlocks(w, (b) => removeSet(b, block, ids(w)[1])).rest).not.toBeNull();
    const removed = updateLiveBlocks(w, (b) => removeSet(b, block, ids(w)[0]));
    expect(removed.rest).toBeNull();
    expect(removed.completedSetIds).toEqual([]);
    const onlyDone = updateLiveBlocks(complete(w, 1), (b) => b.slice(0, 1));
    expect(onlyDone.rest).toBeNull();
    expect(onlyDone.currentSetId).toBeNull();
    // A new set copies the last one, and is open and current.
    const added = updateLiveBlocks(onlyDone, (b) => addSet(b, block));
    expect(added.currentSetId).toBe(ids(added)[2]);
    expect(getSetCounts(added)).toEqual({ completed: 2, total: 3 });
  });
});

describe('elapsed time and finish', () => {
  it('stops at the first Finish until a set changes', () => {
    expect(getElapsedSeconds(ready(), START - 1000)).toBe(0);
    const finished = finishWorkout(complete(ready(), 0), at(600));
    expect(getElapsedSeconds(finishWorkout(finished, at(700)), at(900))).toBe(600);
    expect(updateLiveBlocks(finished, (b) => moveBlock(b, 0, 1)).finishedAt).toBe(at(600));
    expect(edit(finished, 0, 'repsInput', '9').finishedAt).toBeNull();
    expect(undoSet(finished, ids(finished)[0]).finishedAt).toBeNull();
    expect(complete(finished, 1).finishedAt).toBeNull();
    const block = finished.blocks[0].localId;
    expect(updateLiveBlocks(finished, (b) => addSet(b, block)).finishedAt).toBeNull();
    expect(markSaveUncertain(finished).saveUncertain).toBe(true);
  });
});

describe('request to save', () => {
  it('sends only completed sets, renumbered, with the measured times', () => {
    const w = { ...complete(complete(ready(), 1), 2), notes: ' Good ' };
    const { payload } = buildSaveRequest(finishWorkout(w, at(125) + 999), at(500));
    expect(payload).toMatchObject({
      title: 'Push Day',
      template_id: 'tpl-1',
      notes: 'Good',
      performed_at: new Date(START).toISOString(),
      duration_seconds: 125,
    });
    expect(payload?.sets).toMatchObject([
      { exercise_id: 'bench', entry_order: 0, set_number: 1, reps: 8, weight_kg: 100 },
      { exercise_id: 'run', entry_order: 1, set_number: 1, duration_seconds: 600 },
    ]);

    const cardioOnly = buildSaveRequest(complete(ready(), 2), START).payload;
    expect(cardioOnly?.sets).toMatchObject([{ exercise_id: 'run', entry_order: 0 }]);
  });

  it('has no template_id for an empty workout', () => {
    let w = startLiveWorkout({ unitSystem: 'metric' }, START);
    w = updateLiveBlocks(w, (b) => addExerciseBlock(b, exercise('strength')));
    w = complete(edit(w, 0, 'repsInput', '5'), 0);
    expect(buildSaveRequest(w, START).payload).not.toHaveProperty('template_id');
  });

  it.each([
    [86399, 86399],
    [86400, 86400],
    [86401, 86400],
  ])('caps a duration of %i seconds', (elapsed, sent) => {
    expect(buildSaveRequest(complete(ready(), 0), at(elapsed)).payload?.duration_seconds).toBe(
      sent,
    );
  });

  it('is blocked by an invalid completed set, title, or notes', () => {
    const w = complete(ready(), 0);
    const broken = edit(w, 0, 'repsInput', '0');
    expect(broken.completedSetIds).toHaveLength(1);
    const result = buildSaveRequest(broken, START);
    expect(result.payload).toBeNull();
    expect(Object.keys(result.setErrors)).toEqual([ids(broken)[0]]);
    // An invalid open set is not sent, so it does not block.
    expect(buildSaveRequest(edit(w, 1, 'repsInput', '0'), START).payload).not.toBeNull();

    const title = (length: number) =>
      buildSaveRequest({ ...w, title: 'a'.repeat(length) }, START).payload;
    expect(title(0)).toBeNull();
    expect(title(1)).not.toBeNull();
    expect(title(120)).not.toBeNull();
    expect(title(121)).toBeNull();
    const notes = (length: number) =>
      buildSaveRequest({ ...w, notes: 'a'.repeat(length) }, START).payload;
    expect(notes(2000)).not.toBeNull();
    expect(notes(2001)).toBeNull();
    expect(buildSaveRequest(ready(), START).payload).toBeNull();
  });
});

describe('text', () => {
  it('restores after midnight with new IDs that keep their meaning', () => {
    const startedAt = new Date(2026, 2, 10, 23, 59, 30).getTime();
    let w = startLiveWorkout({ unitSystem: 'metric', template }, startedAt);
    w = completeSet(edit(w, 1, 'repsInput', '8'), ids(w)[1], startedAt + 10_000);
    const restored = deserializeLiveWorkout(serializeLiveWorkout(w, 'u1'), 'u1')!;
    const later = new Date(2026, 2, 11, 0, 0, 30).getTime();

    expect(ids(restored).some((id) => ids(w).includes(id))).toBe(false);
    expect(restored.completedSetIds).toEqual([ids(restored)[1]]);
    expect(restored.currentSetId).toBe(ids(restored)[2]);
    expect(restored.rest).toEqual({ ...w.rest, setId: ids(restored)[1] });
    expect(getElapsedSeconds(restored, later)).toBe(60);
    expect(getRestRemainingSeconds(restored, later)).toBe(40);
    expect(buildSaveRequest(restored, later).payload?.performed_at).toBe(
      new Date(startedAt).toISOString(),
    );
  });

  it('keeps the unit it started with', () => {
    let w = ready('imperial');
    expect(w.blocks[0].sets[0].weightInput).toBe('220.5');
    w = edit(w, 1, 'weightInput', '100');
    w = edit(w, 2, 'distanceInput', '1');
    w = complete(complete(complete(w, 0), 1), 2);
    // Restored after the profile changed to metric: no unit is passed in.
    const restored = deserializeLiveWorkout(serializeLiveWorkout(w, 'u1'), 'u1')!;
    expect(restored.unitSystem).toBe('imperial');
    expect(buildSaveRequest(restored, START).payload?.sets).toMatchObject([
      { weight_kg: 100 },
      { weight_kg: 45.36 },
      { distance_km: 1.609 },
    ]);
  });

  const saved = () => JSON.parse(serializeLiveWorkout(complete(ready(), 0), 'u1'));
  const read = (value: unknown) => deserializeLiveWorkout(JSON.stringify(value), 'u1');

  it('rejects corrupt text, another version, and another user', () => {
    expect(read(saved())).not.toBeNull();
    expect(deserializeLiveWorkout('{', 'u1')).toBeNull();
    expect(read(null)).toBeNull();
    expect(read({ ...saved(), version: 0 })).toBeNull();
    expect(read({ ...saved(), version: 2 })).toBeNull();
    expect(read({ ...saved(), userId: 'u2' })).toBeNull();
  });

  it.each([
    ['unitSystem', 'stone'],
    ['templateId', 1],
    ['title', null],
    ['notes', null],
    ['blocks', {}],
    ['completedSetIds', [1]],
    ['currentSetId', 1],
    ['startedAt', null],
    ['startedAt', 8.64e15 + 1],
    ['rest', { setId: 'x' }],
    ['finishedAt', 'now'],
    ['saveUncertain', 0],
  ])('rejects a bad %s', (field, value) => {
    const text = saved();
    text.workout[field] = value;
    expect(read(text)).toBeNull();
  });

  it('rejects a bad block or set row', () => {
    const block = saved();
    block.workout.blocks[0].modality = 'yoga';
    expect(read(block)).toBeNull();
    const row = saved();
    delete row.workout.blocks[0].sets[0].repsInput;
    expect(read(row)).toBeNull();
  });
});
