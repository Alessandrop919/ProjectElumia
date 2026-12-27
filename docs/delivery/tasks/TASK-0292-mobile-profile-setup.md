# TASK-0292: Mobile: First Light first profile setup

- **ID:** `TASK-0292`
- **Tracking Issue:** `#424`
- **Parent User Story:** `US-0035` (`#412`)
- **Status:** `Ready`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0285`
- **Size estimate:** `1 file / ~180 lines`
- **Planned PR:** 3/3, into `feat/frontend-overhaul`

## Technical Objective

Replace first profile setup with `TextField`, `SelectField`, `SegmentedControl`, `Button`, and `LoadError` (AC-5, AC-7, AC-9).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; [US-0035](../../requirements/user-stories/US-0035-first-light-access-onboarding.md) Acceptance Criteria; `apps/mobile/src/features/auth/AuthScreen.tsx`; `apps/mobile/src/lib/api-error.ts`
- **Files to create / modify:** `apps/mobile/src/app/(onboarding)/profile-setup.tsx`; adapted test `profile-flow.test.tsx`
- **Files NOT to touch:** `apps/api/`, `supabase/`, routes and API contracts

## Execution Plan

1. Replace the view; keep the visible `Unit system` label and its field error, which `SegmentedControl` does not draw.
2. Import `parseApiError` from `@/lib/api-error`.
3. Adapt the tests.

## Constraints

- `profile-setup-unit-system` becomes `profile-setup-unit`, so `profile-setup-unit-metric` and `-imperial` stay.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Fields, server field errors, save error with retry, and `Sign out` work as before. An existing test case is deleted only with a written reason.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** low; no data, route, or contract change.
- **Rollback strategy:** revert the task commit.

## Review

- [ ] Independent review verdict: `[PASS | BLOCKED]`.
