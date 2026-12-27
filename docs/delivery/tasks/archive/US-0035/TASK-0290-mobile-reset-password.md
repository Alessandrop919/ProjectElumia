# TASK-0290: Mobile: First Light Set a new password

- **ID:** `TASK-0290`
- **Tracking Issue:** `#422`
- **Parent User Story:** `US-0035` (`#412`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0282, TASK-0285`
- **Size estimate:** `1 file / ~180 lines`
- **Planned PR:** 2/3, into `feat/frontend-overhaul`

## Technical Objective

Replace the four `reset-password` views; the effect and handlers do not change (AC-3, AC-4, AC-7, AC-9).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; [US-0035](../../../../requirements/user-stories/US-0035-first-light-access-onboarding.md) Acceptance Criteria and Text Changes; `apps/mobile/src/features/auth/AuthScreen.tsx`
- **Files to create / modify:** `apps/mobile/src/app/(auth)/reset-password.tsx`; adapted test `profile-flow.test.tsx`
- **Files NOT to touch:** `apps/api/`, `supabase/`, routes and API contracts

## Execution Plan

1. Replace the four views.
2. Adapt the tests and add only the states they miss.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** `preparing` (no spinner), `ready`, `missing verifier`, and `error` keep their actions, including `Cancel` and `Request a new reset link`. An existing test case is deleted only with a written reason.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** low; no data, route, or contract change.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (round 2; the live region test was added).
