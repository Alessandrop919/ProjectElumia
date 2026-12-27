# TASK-0275: Mobile: mount the active workout pill

- **ID:** `TASK-0275`
- **Tracking Issue:** `#403`
- **Parent User Story:** `US-0007` (`#250`)
- **Status:** `In Review`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0273`
- **Size estimate:** `5 files / ~180 lines`
- **Planned PR:** 2/2, into `feat/frontend-overhaul`

## Technical Objective

Mount the pill above the dock, or under the content from `960px`, show toasts above it, and update the README (AC-5, AC-6).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; `docs/designs/DESIGN_SYSTEM.md` Section 9.2; `apps/mobile/src/ui/primitives/Toast.tsx`; `apps/mobile/src/app/(app)/_layout.tsx`
- **Files to create / modify:** `apps/mobile/src/ui/shell/ActiveWorkoutPillHost.tsx`, `apps/mobile/src/ui/shell/pill-space.ts`, `apps/mobile/src/app/(app)/_layout.tsx`, `apps/mobile/src/ui/primitives/Toast.tsx`, `apps/mobile/README.md`; tests for the new modules, `home-shell.test.tsx`, `Toast.test.tsx`
- **Files NOT to touch:** `apps/api/`, `supabase/`

## Execution Plan

1. Add `pill-space` and the host.
2. Mount it in the layout.
3. Move `Toast` above it.
4. Update the README.
5. Test it.

## Constraints

- The pill shows where the dock shows. It is hidden on loggers, editors, details, and nested `Nutrition` screens. New `testID`: `active-workout-pill`.
- The pill reports its measured height, so `Toast` also clears it with large text.
- Before merging PR 2: check at `390px` and desktop in `umbra` and `aphelion`, once in the other 8 themes, and at `200%` text size; on a real phone check background for some minutes, forced close and reopen, airplane mode during `Finish`.
- Known limits for the PR: nothing signals the end of the rest while the phone is locked; a workout left open overnight is saved with its full elapsed time, up to 24 hours; deleting a used custom exercise elsewhere makes the save fail until it is removed.

## Verification and Test Plan

- **Commands to run:** the lint, typecheck, and test commands of `apps/mobile/AGENTS.md`
- **Expected verification outcomes:** Tests pass and the checks above are reported.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Changes the workout start flow.
- **Rollback strategy:** Revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (no blocking findings).
