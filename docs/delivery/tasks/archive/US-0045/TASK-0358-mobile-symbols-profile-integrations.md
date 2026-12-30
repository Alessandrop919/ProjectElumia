# TASK-0358: Mobile: symbols in Profile and Integrations

- **ID:** `TASK-0358`
- **Tracking Issue:** `#507`
- **Parent User Story:** `US-0045` (`#449`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0335`, `TASK-0351`, `TASK-0354`
- **Size estimate:** `4 files / ~150 lines`
- **Planned PR:** 2/3

## Technical Objective

Use icons for the groups and rows of `Profile`, body data, and `Integrations` (AC-4, AC-5).

Story: [US-0045](../../../../requirements/user-stories/US-0045-symbols-figures-dock.md).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; `docs/designs/DESIGN_SYSTEM.md` (rules of `TASK-0350`)
- **Files to create / modify:** `apps/mobile/src/app/(app)/profile/index.tsx`, `apps/mobile/src/features/profile/PreferencesSection.tsx`, `apps/mobile/src/features/profile/BodyDataScreen.tsx`, `apps/mobile/src/features/health/IntegrationsScreen.tsx`; tests `apps/mobile/src/features/profile/__tests__/preferences-section.test.tsx`, `apps/mobile/src/features/profile/__tests__/BodyDataScreen.test.tsx`, `apps/mobile/src/features/health/__tests__/integrations.test.tsx`
- **Files NOT to touch:** `apps/api/`, `supabase/`, `packages/`, `docs/`

## Execution Plan

1. List the texts to remove and what replaces each one, in the PR.
2. Put one icon beside each group or row that opens something.
3. Do not touch consent, privacy, or deletion texts.

## Verification and Test Plan

- **Commands to run:** from the repository root: `pnpm --filter @elumia/api-client run build`, `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Tests keep every accessible name and value. Screens compared before and after at `390px` and desktop, in `umbra` and `aphelion`.

## Security and Data Impact

- **Data / Auth / Storage:** none
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none beyond the regressions the tests cover.
- **Rollback strategy:** revert the commit of this task and of the tasks that depend on it.

## Review

- [x] Independent review verdict: `PASS` (no findings)
