# TASK-0300: Mobile: describe one design system in the rules and contract

- **ID:** `TASK-0300`
- **Tracking Issue:** `#436`
- **Parent User Story:** `US-0036` (`#431`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0299`
- **Size estimate:** `2 files / ~15 lines`
- **Planned PR:** 1/1, into `feat/frontend-overhaul`

## Technical Objective

Rewrite the design section of `apps/mobile/AGENTS.md` and update `apps/mobile/README.md` (AC-6).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; `apps/mobile/README.md`; [US-0036](../../../../requirements/user-stories/US-0036-first-light-cleanup.md) AC-6
- **Files to create / modify:** `apps/mobile/AGENTS.md`, `apps/mobile/README.md`
- **Files NOT to touch:** `apps/api/`, `supabase/`, `packages/api-client/`, routes and `testID` values

## Execution Plan

1. Replace the section `Design System & Visual Identity`.
2. Update the font, theme, and design lines of the contract.
3. Search `apps/mobile` for `IBM Plex`, `IBMPlex`, `JetBrains`, `brandAmber`, `src/components`, and `@/components`.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** The search finds nothing; `useTheme()` is never read for `colors`.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** low; documents only.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (one review of the whole PR).
