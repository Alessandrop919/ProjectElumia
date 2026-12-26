import type {
  WorkoutSessionDetailResponse,
  WorkoutSessionSummaryResponse,
} from '@elumia/api-client';

import { toSetStarGroups } from '@/features/workouts/set-star-groups';

type Row = [order: number, set: number, weight: number | null, reps: number | null];

// Only the fields the adapter reads.
function detail(rows: Row[]): WorkoutSessionDetailResponse {
  return {
    sets: rows.map(([entry_order, set_number, weight_kg, reps]) => ({
      id: `${entry_order}-${set_number}`,
      exercise_id: 'ex',
      entry_order,
      set_number,
      weight_kg,
      reps,
    })),
  } as WorkoutSessionDetailResponse;
}

function summary(exercises: { order: number; rows: Row[] }[]): WorkoutSessionSummaryResponse {
  return {
    exercises: exercises.map(({ order, rows }) => ({
      entry_order: order,
      sets: rows.map(([, set_number, weight_kg, reps]) => ({ set_number, weight_kg, reps })),
    })),
  } as WorkoutSessionSummaryResponse;
}

describe('toSetStarGroups', () => {
  it('returns no groups for an empty session or summary', () => {
    expect(toSetStarGroups(detail([]))).toEqual([]);
    expect(toSetStarGroups(summary([]))).toEqual([]);
  });

  it('keeps an empty group for an exercise without sets', () => {
    const groups = toSetStarGroups(
      summary([
        { order: 0, rows: [] },
        { order: 1, rows: [[1, 1, 60, 5]] },
      ]),
    );
    expect(groups).toEqual([[], [{ weight: 60, reps: 5, done: true }]]);
  });

  it('passes missing and zero values through', () => {
    const rows: Row[] = [
      [0, 1, null, 8],
      [0, 2, 40, null],
      [0, 3, null, null],
      [0, 4, 0, 0],
    ];
    const expected = [
      { weight: null, reps: 8, done: true },
      { weight: 40, reps: null, done: true },
      { weight: null, reps: null, done: true },
      { weight: 0, reps: 0, done: true },
    ];
    expect(toSetStarGroups(summary([{ order: 0, rows }]))).toEqual([expected]);
    expect(toSetStarGroups(detail(rows))).toMatchObject([expected]);
  });

  it('orders a full session by exercise, then set, keeping a repeated exercise apart', () => {
    const groups = toSetStarGroups(
      detail([
        [1, 1, 30, 3],
        [0, 2, 20, 2],
        [0, 1, 10, 1],
      ]),
    );
    expect(groups.map((sets) => sets.map((star) => star.id))).toEqual([['0-1', '0-2'], ['1-1']]);
  });

  it('orders a summary by exercise, then set', () => {
    const groups = toSetStarGroups(
      summary([
        { order: 1, rows: [[1, 1, 30, 3]] },
        {
          order: 0,
          rows: [
            [0, 2, 20, 2],
            [0, 1, 10, 1],
          ],
        },
      ]),
    );
    expect(groups.map((sets) => sets.map((star) => star.weight))).toEqual([[10, 20], [30]]);
  });
});
