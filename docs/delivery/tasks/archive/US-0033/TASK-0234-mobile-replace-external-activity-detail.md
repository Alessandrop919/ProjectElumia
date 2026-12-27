# TASK-0234: Mobile: Replace the external activity detail

- **ID:** `TASK-0234`
- **Tracking Issue:** `#351`
- **Parent User Story:** `US-0033` (`#342`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0226`
- **Size estimate:** `1 files / ~150 lines`
- **Planned PR:** 2/5, into `feat/frontend-overhaul`

## Technical Objective

Rebuild the read-only `ExternalActivityDetail` with First Light, keeping every projected value visible.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0033](../../../../requirements/user-stories/US-0033-first-light-workouts.md) AC-10, AC-11, `apps/mobile/src/features/health/ExternalActivityDetail.tsx`, `apps/mobile/src/features/health/__tests__/external-history.test.tsx`
- **Files to create / modify:** `apps/mobile/src/features/health/ExternalActivityDetail.tsx` (tests excluded)
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/**`, `apps/mobile/src/features/workouts/units.ts`, API, schema, and packages

## Execution Plan

1. Rebuild the view with `Screen` and First Light rows.
2. Replace states with `Skeleton` and `LoadError`.
3. Adapt the detail cases of `external-history.test.tsx`.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Adapted tests pass. Record in this file every removed `testID` value, following the `testID` rule of the story (AC-13). Before the PR is merged, check the swapped screens at `390px` and desktop in `umbra` and `aphelion`.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** A projected value dropped by mistake.
- **Rollback strategy:** revert the task commit.

## Removed testIDs

These ids came from the old components and have no surviving element:

- `external-activity-screen-dot-matrix`
- `external-activity-error-message`
- `external-activity-card-corner-tl`, `external-activity-card-corner-br`
- `external-activity-card-header`, `external-activity-card-code`, `external-activity-card-body`
- `external-activity-source-dot`

## Review

- [x] Independent review verdict: PASS (no findings).
