# TASK-0285: Mobile: AuthScreen layout

- **ID:** `TASK-0285`
- **Tracking Issue:** `#417`
- **Parent User Story:** `US-0035` (`#412`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0284`
- **Size estimate:** `2 files / ~90 lines`
- **Planned PR:** 1/3, into `feat/frontend-overhaul`

## Technical Objective

Add the shared layout of the access screens: `Screen` with logo, title, sentence, and optional art (AC-8, AC-9).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; [US-0035](../../../../requirements/user-stories/US-0035-first-light-access-onboarding.md) Layout; `apps/mobile/src/ui/shell/Screen.tsx`; `apps/mobile/src/ui/primitives/Logo.tsx`
- **Files to create / modify:** `apps/mobile/src/features/auth/AuthScreen.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx`; tests `AuthScreen.test.tsx`, `KitScreen.test.tsx`
- **Files NOT to touch:** `apps/api/`, `supabase/`, routes and API contracts

## Execution Plan

1. Write `AuthScreen` on `Screen` with `centered`.
2. Show it in the kit and test it.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Logo, art (when given), heading, sentence, and content in this order; nothing imports the old system. An existing test case is deleted only with a written reason.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** low; no data, route, or contract change.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (round 2; added a case for wide-window centering).
