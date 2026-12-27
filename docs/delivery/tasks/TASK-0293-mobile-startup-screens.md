# TASK-0293: Mobile: First Light startup screens

- **ID:** `TASK-0293`
- **Tracking Issue:** `#425`
- **Parent User Story:** `US-0035` (`#412`)
- **Status:** `Ready`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0282, TASK-0285`
- **Size estimate:** `3 files / ~150 lines`
- **Planned PR:** 3/3, into `feat/frontend-overhaul`

## Technical Objective

Replace the startup loading and connection error screens; the error uses `FormError` and two `Button`s (AC-6, AC-9).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; [US-0035](../../requirements/user-stories/US-0035-first-light-access-onboarding.md) Acceptance Criteria and Text Changes; `apps/mobile/src/features/auth/AuthScreen.tsx`
- **Files to create / modify:** `apps/mobile/src/app/_layout.tsx`, `apps/mobile/src/app/index.tsx`, `apps/mobile/src/features/auth/StartupLoading.tsx`; adapted test `ThemeProvider.test.tsx`
- **Files NOT to touch:** `apps/api/`, `supabase/`, routes and API contracts

## Execution Plan

1. Add `StartupLoading` and use it in both places.
2. Replace the connection error.
3. Adapt the tests.

## Constraints

- The font loading list in `_layout.tsx` stays until `US-0036`.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Loading shows the star and `Loading your account`; the error keeps the session and offers `Try again` and `Sign out`. An existing test case is deleted only with a written reason.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** low; no data, route, or contract change.
- **Rollback strategy:** revert the task commit.

## Review

- [ ] Independent review verdict: `[PASS | BLOCKED]`.
