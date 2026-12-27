# TASK-0278: Mobile: exercise trend rules

- **ID:** `TASK-0278`
- **Tracking Issue:** `#408`
- **Parent User Story:** `US-0008` (`#251`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0277`
- **Size estimate:** `1 file / ~140 lines`
- **Planned PR:** 1/1, into `feat/frontend-overhaul`

## Technical Objective

Add the trend rules as pure functions: from history entries to the measure, points, margin, and texts, and from the latest sessions to the exercise for `Home` (AC-1 to AC-4, AC-6, AC-8, AC-10).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; [US-0008](../../../../requirements/user-stories/US-0008-exercise-trend.md) AC-1 to AC-10; `apps/mobile/src/features/workouts/units.ts`; `apps/mobile/src/features/workouts/ExerciseHistorySection.tsx` lines 33-43; `apps/mobile/src/features/observatory/week-text.ts`
- **Files to create / modify:** `apps/mobile/src/features/workouts/exercise-trend.ts`; new test `exercise-trend.test.ts`
- **Files NOT to touch:** `apps/mobile/src/features/workouts/units.ts`, `apps/api/`, `supabase/`

## Execution Plan

1. Choose the measure and count the sessions left out.
2. Build the points, margin, and texts.
3. Choose the exercise for `Home`: most sessions, then the most recent session, then the lowest `entry_order` in it.
4. Test every rule and boundary.

## Constraints

- `value` is the stored `kg`, repetitions, `km`, or seconds, so the shape is the same in both unit systems. `text` and `unit` are the two parts of `formatWeight` or `formatDistance`, split at the space. For repetitions `text` is the number and `unit` is `rep` or `reps`. A duration is `formatDuration` with an empty `unit`. `units.ts` does not change.
- A weight or distance of `0` counts as missing, as in the `US-0004` ranking.
- `detail` is the repetitions for a weight and the duration for a distance. Repetitions and duration have none.
- The date uses `formatShortDate` (day on the device) and `monthDayText`, so it is the same day as in the history list. The year follows when it is not the current one.
- Chart name: `<exercise>, <weight | repetitions | distance | duration> of the best set`.
- Text above: `<Weight | Repetitions | Distance | Duration> of the best set, last <n> sessions`. With one session read: `<Measure> of the best set, 1 session`. `<n>` counts the sessions read, left out ones included.
- Text below, by measure drawn, with the singular `1 session ... is left out`:

| Measure | Text when sessions are left out |
| :--- | :--- |
| Weight | `2 sessions without a weight are left out` |
| Repetitions | `2 sessions with a weight are left out` |
| Distance | `2 sessions without a distance are left out` |
| Duration | `2 sessions with a distance are left out` |

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Tests cover: a 4 to 4 tie; weight `0`; equal weight with more repetitions; `1 rep`; the same values in `kg` and `lb`; no, one, and several sessions left out for each measure; a record that is left out; two different years; an exercise in two blocks of one session; two exercises with the same count and session; no sessions.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none known; nothing uses the module yet.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (round 2; round 1 `Should fix` on a missing boundary test resolved).
