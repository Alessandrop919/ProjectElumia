# TASK-0359: Mobile: symbols in access and first profile

- **ID:** `TASK-0359`
- **Tracking Issue:** `#508`
- **Parent User Story:** `US-0045` (`#449`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0351`
- **Size estimate:** `3 files / ~90 lines`
- **Planned PR:** 2/3

## Technical Objective

Use icons and shorter texts on sign-in, sign-up, and first profile setup (AC-4, AC-5).

Story: [US-0045](../../../../requirements/user-stories/US-0045-symbols-figures-dock.md).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; `docs/designs/DESIGN_SYSTEM.md` Section 1 and the rules of `TASK-0350`
- **Files to create / modify:** `apps/mobile/src/app/(auth)/login.tsx`, `apps/mobile/src/app/(auth)/signup.tsx`, `apps/mobile/src/app/(onboarding)/profile-setup.tsx`; tests `apps/mobile/src/features/auth/__tests__/auth-screens.test.tsx`, `apps/mobile/src/features/profile/__tests__/profile-flow.test.tsx`
- **Files NOT to touch:** `apps/api/`, `supabase/`, `packages/`, `docs/`

## Execution Plan

1. List the texts to remove and what replaces each one, in the PR.
2. Keep field labels, password rules, and errors as text.
3. Change no authentication logic.

## Verification and Test Plan

- **Commands to run:** from the repository root: `pnpm --filter @elumia/api-client run build`, `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Tests keep every accessible name and flow. Screens compared before and after at `390px` and desktop, in `umbra` and `aphelion`.

## Security and Data Impact

- **Data / Auth / Storage:** none
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none beyond the regressions the tests cover.
- **Rollback strategy:** revert the commit of this task and of the tasks that depend on it.

## Review

- [x] Independent review verdict: `PASS` (no findings)
