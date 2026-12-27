# TASK-0294: Mobile: remove the old form components

- **ID:** `TASK-0294`
- **Tracking Issue:** `#426`
- **Parent User Story:** `US-0035` (`#412`)
- **Status:** `Ready`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0286, TASK-0287, TASK-0288, TASK-0289, TASK-0290, TASK-0291, TASK-0292, TASK-0293`
- **Size estimate:** `5 files / ~0 lines`
- **Planned PR:** 3/3, into `feat/frontend-overhaul`

## Technical Objective

Delete the old `SelectField`, `SegmentedControl`, `TelemetryTag`, `ErrorBanner`, and `FormField` (AC-9).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; [US-0035](../../requirements/user-stories/US-0035-first-light-access-onboarding.md) Removed
- **Files to create / modify:** Removed: `apps/mobile/src/components/{SelectField,SegmentedControl,TelemetryTag,ErrorBanner,FormField}.tsx`; adapted test `CorePrimitives.test.tsx`
- **Files NOT to touch:** `apps/api/`, `supabase/`, routes and API contracts

## Execution Plan

1. Check that no import is left.
2. Delete the files and their test cases.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** No import of a removed file; checks pass. An existing test case is deleted only with a written reason.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** low; no data, route, or contract change.
- **Rollback strategy:** revert the task commit.

## Review

- [ ] Independent review verdict: `[PASS | BLOCKED]`.
