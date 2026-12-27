# TASK-0295: Mobile: remove the old layout components

- **ID:** `TASK-0295`
- **Tracking Issue:** `#427`
- **Parent User Story:** `US-0035` (`#412`)
- **Status:** `Ready`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0294`
- **Size estimate:** `5 files / ~20 lines`
- **Planned PR:** 3/3, into `feat/frontend-overhaul`

## Technical Objective

Delete the old `ObservatoryCard`, `ScreenContainer`, `Button`, and `ElumiaLogo`, and update the workspace contract (AC-9).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; `apps/mobile/README.md`; [US-0035](../../requirements/user-stories/US-0035-first-light-access-onboarding.md) Removed
- **Files to create / modify:** Removed: `apps/mobile/src/components/{ObservatoryCard,ScreenContainer,Button,ElumiaLogo}.tsx`; `apps/mobile/README.md`; adapted test `CorePrimitives.test.tsx`
- **Files NOT to touch:** `apps/api/`, `supabase/`, routes and API contracts

## Execution Plan

1. Delete the files and their test cases.
2. Update `apps/mobile/README.md`.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** No import of a removed file; the contract matches the source; checks pass. An existing test case is deleted only with a written reason.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** low; no data, route, or contract change.
- **Rollback strategy:** revert the task commit.

## Review

- [ ] Independent review verdict: `[PASS | BLOCKED]`.
