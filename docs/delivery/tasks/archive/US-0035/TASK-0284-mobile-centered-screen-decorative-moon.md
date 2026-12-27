# TASK-0284: Mobile: centered Screen and decorative MoonPhase

- **ID:** `TASK-0284`
- **Tracking Issue:** `#416`
- **Parent User Story:** `US-0035` (`#412`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0281`
- **Size estimate:** `3 files / ~60 lines`
- **Planned PR:** 1/3, into `feat/frontend-overhaul`

## Technical Objective

`Screen` gets `centered` (vertical centering from `960px`); `MoonPhase` gets `size` and `decorative`, for the crescent on `Sign in` (AC-1, AC-8).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; [DESIGN_SYSTEM.md](../../../../designs/DESIGN_SYSTEM.md) Sections 1, 5, and 8.5; [US-0035](../../../../requirements/user-stories/US-0035-first-light-access-onboarding.md) Layout
- **Files to create / modify:** `apps/mobile/src/ui/shell/Screen.tsx`, `apps/mobile/src/ui/celestial/MoonPhase.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx`; tests `Screen.test.tsx`, `MoonPhase.test.tsx`, `KitScreen.test.tsx`
- **Files NOT to touch:** `apps/api/`, `supabase/`, routes and API contracts

## Execution Plan

1. Add `centered` to `Screen`.
2. Add `size` and `decorative` to `MoonPhase`.
3. Show both in the kit and test them.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Centering only from `960px`; a decorative moon is hidden from screen readers and takes the given size; existing screens and moons do not change. An existing test case is deleted only with a written reason.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** low; no data, route, or contract change.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (no blocking findings). The kit shows both pieces in the Access screen sample added by TASK-0285.
