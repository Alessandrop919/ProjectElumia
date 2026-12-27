# TASK-0291: Mobile: First Light email callback

- **ID:** `TASK-0291`
- **Tracking Issue:** `#423`
- **Parent User Story:** `US-0035` (`#412`)
- **Status:** `Ready`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0282, TASK-0285`
- **Size estimate:** `1 file / ~130 lines`
- **Planned PR:** 3/3, into `feat/frontend-overhaul`

## Technical Objective

Replace the four `callback` views (AC-4, AC-9).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; [US-0035](../../requirements/user-stories/US-0035-first-light-access-onboarding.md) Acceptance Criteria; `apps/mobile/src/features/auth/AuthScreen.tsx`
- **Files to create / modify:** `apps/mobile/src/app/(auth)/callback.tsx`; adapted tests `auth-screens.test.tsx`, `profile-flow.test.tsx`
- **Files NOT to touch:** `apps/api/`, `supabase/`, routes and API contracts

## Execution Plan

1. Replace the four views; keep `callback-success-banner` on success.
2. Adapt the tests.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** `processing` (no spinner), `success`, `cross device`, and `error` behave as before. An existing test case is deleted only with a written reason.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** low; no data, route, or contract change.
- **Rollback strategy:** revert the task commit.

## Review

- [ ] Independent review verdict: `[PASS | BLOCKED]`.
