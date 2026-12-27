# TASK-0271: Mobile: rest timer and clock hook

- **ID:** `TASK-0271`
- **Tracking Issue:** `#399`
- **Parent User Story:** `US-0007` (`#250`)
- **Status:** `In Review`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0268`
- **Size estimate:** `3 files / ~160 lines`
- **Planned PR:** 2/2, into `feat/frontend-overhaul`

## Technical Objective

Add the rest timer with ring, `+15 s`, and `Skip`, and one clock hook that updates each second and at once on return from the background (AC-4, AC-5).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; `apps/mobile/src/features/workouts/live-workout.ts`; `apps/mobile/src/ui/kit/KitScreen.tsx`
- **Files to create / modify:** `apps/mobile/src/features/workouts/RestTimer.tsx`, `apps/mobile/src/lib/useNow.ts`, `apps/mobile/src/ui/kit/KitScreen.tsx`; tests for each new module, `KitScreen.test.tsx` (section list)
- **Files NOT to touch:** `apps/api/`, `supabase/`

## Execution Plan

1. Add `useNow`.
2. Add `RestTimer`.
3. Show it in `/kit`.
4. Test both.

## Constraints

- The times are not announced every second.
- AC-5 is tested with fake timers by moving the clock while the app is in the background.

## Verification and Test Plan

- **Commands to run:** the lint, typecheck, and test commands of `apps/mobile/AGENTS.md`
- **Expected verification outcomes:** Tests pass, including return from the background.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Changes the workout start flow.
- **Rollback strategy:** Revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (no findings).
