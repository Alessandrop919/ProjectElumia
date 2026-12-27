# TASK-0287: Mobile: First Light Create account

- **ID:** `TASK-0287`
- **Tracking Issue:** `#419`
- **Parent User Story:** `US-0035` (`#412`)
- **Status:** `Ready`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0282, TASK-0283, TASK-0285`
- **Size estimate:** `1 file / ~130 lines`
- **Planned PR:** 2/3, into `feat/frontend-overhaul`

## Technical Objective

Replace `Create account` (AC-2, AC-7, AC-9).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; [US-0035](../../requirements/user-stories/US-0035-first-light-access-onboarding.md) Acceptance Criteria and Text Changes; `apps/mobile/src/features/auth/AuthScreen.tsx`
- **Files to create / modify:** `apps/mobile/src/app/(auth)/signup.tsx`; adapted test `auth-screens.test.tsx`
- **Files NOT to touch:** `apps/api/`, `supabase/`, routes and API contracts

## Execution Plan

1. Replace the view; rules and handlers do not change.
2. Adapt the tests.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** The three fields and their rules, the move to verification, and the way back to `Sign in` work as before. An existing test case is deleted only with a written reason.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** low; no data, route, or contract change.
- **Rollback strategy:** revert the task commit.

## Review

- [ ] Independent review verdict: `[PASS | BLOCKED]`.
