# TASK-0288: Mobile: First Light Verify your email

- **ID:** `TASK-0288`
- **Tracking Issue:** `#420`
- **Parent User Story:** `US-0035` (`#412`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0282, TASK-0285`
- **Size estimate:** `1 file / ~140 lines`
- **Planned PR:** 2/3, into `feat/frontend-overhaul`

## Technical Objective

Replace `Verify your email` (AC-2, AC-7, AC-9).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; [US-0035](../../../../requirements/user-stories/US-0035-first-light-access-onboarding.md) Acceptance Criteria and Text Changes; `apps/mobile/src/features/auth/AuthScreen.tsx`
- **Files to create / modify:** `apps/mobile/src/app/(auth)/verify-email.tsx`; adapted test `auth-screens.test.tsx`
- **Files NOT to touch:** `apps/api/`, `supabase/`, routes and API contracts

## Execution Plan

1. Replace the view; handlers do not change.
2. Adapt the tests.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** The address shown or typed, resend with its message and error, and the way back work as before. An existing test case is deleted only with a written reason.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** low; no data, route, or contract change.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (round 2; typed-address test added; `AuthNote` in `AuthScreen.tsx` is outside File Scope).
