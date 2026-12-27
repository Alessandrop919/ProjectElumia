// Turns a saved workout into SetStars groups: one per exercise in workout order, every set lit.
import type {
  WorkoutSessionDetailResponse,
  WorkoutSessionSummaryResponse,
} from '@elumia/api-client';

import type { SetStar } from '@/ui/celestial/SetStars';

function toStar(set: { weight_kg: number | null; reps: number | null }): SetStar {
  return { weight: set.weight_kg ?? null, reps: set.reps ?? null, done: true };
}

export function toSetStarGroups(
  session: WorkoutSessionDetailResponse | WorkoutSessionSummaryResponse,
): SetStar[][] {
  if ('exercises' in session) {
    return [...session.exercises]
      .sort((a, b) => a.entry_order - b.entry_order)
      .map((exercise) =>
        [...exercise.sets].sort((a, b) => a.set_number - b.set_number).map(toStar),
      );
  }

  // A full session is a flat list of sets. As in the editor, an exercise that appears twice
  // has two entry orders, so it stays two groups.
  const groups = new Map<string, SetStar[]>();
  const rows = [...session.sets].sort(
    (a, b) => a.entry_order - b.entry_order || a.set_number - b.set_number,
  );
  for (const row of rows) {
    const key = `${row.entry_order}:${row.exercise_id}`;
    const stars = groups.get(key) ?? [];
    stars.push({ id: row.id, ...toStar(row) });
    groups.set(key, stars);
  }
  return [...groups.values()];
}
