# TASK-0304: Mobile: collapsible exercise block with a summary

- **ID:** `TASK-0304`
- **Tracking Issue:** `#453`
- **Parent User Story:** `US-0039` (`#443`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `none`
- **Size estimate:** `2 files / ~160 lines`
- **Planned PR:** 1/1

## Technical Objective

`WorkoutExerciseBlock` can be collapsed to a one-line summary computed by a pure helper in `workout-form.ts` (AC-1, AC-2, AC-6). Without the new props it stays expanded, as today.

Story: [US-0039](../../../../requirements/user-stories/US-0039-collapsible-exercise-editing.md).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; `apps/mobile/src/features/workouts/WorkoutExerciseBlock.tsx`; `apps/mobile/src/features/workouts/workout-form.ts` (block and set types); `apps/mobile/src/features/workouts/units.ts`
- **Files to create / modify:** `apps/mobile/src/features/workouts/WorkoutExerciseBlock.tsx`, `apps/mobile/src/features/workouts/workout-form.ts`; tests `apps/mobile/src/features/workouts/__tests__/WorkoutExerciseBlock.test.tsx`, `apps/mobile/src/features/workouts/__tests__/workout-form.test.ts`
- **Files NOT to touch:** `apps/api/`, `supabase/`, `packages/`, `docs/`

## Execution Plan

1. Add the summary helper: equal sets, ranges, bodyweight, cardio, empty values, both unit systems.
2. Add optional `expanded` and `onToggle` props, controlled by the parent.
3. Make the header the control, with `aria-expanded` and the exercise name. The arrows and the remove button stay separate and always available.
4. Leave the sets out of the tree while collapsed; the values live in the parent.

## Verification and Test Plan

- **Commands to run:** from the repository root: `pnpm --filter @elumia/api-client run build`, `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Tests cover each summary case, the accessible state, and typed values that survive collapsing and expanding.

## Security and Data Impact

- **Data / Auth / Storage:** none
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none beyond the regressions the tests cover.
- **Rollback strategy:** revert the commit of this task and of the tasks that depend on it.

## Review

- [x] Independent review verdict: `PASS` after one resolved finding (collapsed block now keeps the missing-weight warning).
