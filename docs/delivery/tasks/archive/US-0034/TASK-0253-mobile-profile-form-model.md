# TASK-0253: Mobile: pure validation and request body for Profile

- **ID:** `TASK-0253`
- **Tracking Issue:** `#376`
- **Parent User Story:** `US-0034` (`#372`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0252`
- **Size estimate:** `2 files / ~160 lines`
- **Planned PR:** 1/3, into `feat/frontend-overhaul`

## Technical Objective

Move the `Profile` validation and the request body into pure functions, with no behavior change.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0034](../../../../requirements/user-stories/US-0034-first-light-profile-integrations.md) AC-1, AC-2, `apps/mobile/src/app/(app)/profile/index.tsx`, `apps/mobile/src/features/profile/targets.ts`, `apps/mobile/src/features/profile/__tests__/profile-flow.test.tsx` (save cases)
- **Files to create / modify:** `apps/mobile/src/features/profile/profile-form.ts` (new), `apps/mobile/src/app/(app)/profile/index.tsx` (tests excluded)
- **Files NOT to touch:** `apps/mobile/src/features/theme/**`, API, schema, packages, and dependencies

## Execution Plan

1. Add the validation function with the same messages.
2. Add the body function that omits unchanged or empty optional keys.
3. Use both from the screen.
4. Add unit tests for the limits of the name and targets and for omitted keys.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** All pass; AC-1, AC-2 covered.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** a behavior of the current screen lost in the move.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: PASS (one Nice to have on a test fixture, fixed).
