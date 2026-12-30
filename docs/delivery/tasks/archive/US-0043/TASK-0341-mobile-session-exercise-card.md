# TASK-0341: Mobile: exercise section with its trend

- **ID:** `TASK-0341`
- **Tracking Issue:** `#490`
- **Parent User Story:** `US-0043` (`#447`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0337`
- **Size estimate:** `2 files / ~220 lines`
- **Planned PR:** 2/2

## Technical Objective

Add the section of one exercise: artwork, name, compact sets, and its trend up to the session (AC-2, AC-3, AC-7).

Story: [US-0043](../../../../requirements/user-stories/US-0043-session-report.md).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; `apps/mobile/src/features/workouts/SessionDetailView.tsx` (`ExerciseBlock`); `apps/mobile/src/features/workouts/ExerciseTrendSection.tsx`; `apps/mobile/src/features/workouts/exercise-trend.ts`
- **Files to create / modify:** `apps/mobile/src/features/workouts/SessionExerciseCard.tsx` (new), `apps/mobile/src/features/workouts/ExerciseTrendSection.tsx`; tests `apps/mobile/src/features/workouts/__tests__/SessionExerciseCard.test.tsx` (new), `apps/mobile/src/features/workouts/__tests__/ExerciseTrendSection.test.tsx`
- **Files NOT to touch:** `apps/api/`, `supabase/`, `packages/`, `docs/`

## Execution Plan

1. Let `ExerciseTrendSection` take an `until` date and a compact form; its current uses do not change. The section passes on its optional `loadHistory`.
2. Show the sets in one line that wraps, such as `8 × 80 · 6 × 85 kg`, with `★` on records and the RPE when present.
3. Keep the link to Exercise Insights and its accessible name.
4. Load one trend per section, on its own. Mark it as a `shortcut:` with its limit: one request per exercise.

## Verification and Test Plan

- **Commands to run:** from the repository root: `pnpm --filter @elumia/api-client run build`, `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Tests cover `until` in the request, the session selected at first, one session only, a failed trend with retry, and cardio.

## Security and Data Impact

- **Data / Auth / Storage:** none
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none beyond the regressions the tests cover.
- **Rollback strategy:** revert the commit of this task and of the tasks that depend on it.

## Review

- [x] Independent review verdict: `PASS` (no blocking findings)
