# TASK-0335: Mobile: open and delete body data from Profile

- **ID:** `TASK-0335`
- **Tracking Issue:** `#484`
- **Parent User Story:** `US-0042` (`#446`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0332`, `TASK-0334`
- **Size estimate:** `2 files / ~70 lines`
- **Planned PR:** 3/3

## Technical Objective

Open body data from `Profile` and let the user delete all of it (AC-1, AC-4, AC-9).

Story: [US-0042](../../../../requirements/user-stories/US-0042-body-data-suggested-targets.md).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; `apps/mobile/src/app/(app)/profile/index.tsx`; `apps/mobile/src/features/profile/BodyDataScreen.tsx`; `apps/mobile/src/ui/primitives/Dialog.tsx`
- **Files to create / modify:** `apps/mobile/src/features/profile/BodyDataScreen.tsx`, `apps/mobile/src/app/(app)/profile/index.tsx`; tests `apps/mobile/src/features/profile/__tests__/BodyDataScreen.test.tsx`, `apps/mobile/src/features/profile/__tests__/profile-flow.test.tsx`
- **Files NOT to touch:** `apps/api/`, `supabase/`, `packages/`, `docs/`

## Execution Plan

1. Add the row to `Profile`, not to first profile setup.
2. Add the deletion with a confirmation; show it only when there is something to delete.

## Verification and Test Plan

- **Commands to run:** from the repository root: `pnpm --filter @elumia/api-client run build`, `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Tests cover the way in, confirm, cancel, and a failed deletion.

## Security and Data Impact

- **Data / Auth / Storage:** none
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none beyond the regressions the tests cover.
- **Rollback strategy:** revert the commit of this task and of the tasks that depend on it.

## Review

- [x] Independent review verdict: `PASS` (isolated reviewer, 0 blocking findings)
