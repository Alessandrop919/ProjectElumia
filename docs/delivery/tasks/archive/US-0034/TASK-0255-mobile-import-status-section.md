# TASK-0255: Mobile: First Light ImportStatus section

- **ID:** `TASK-0255`
- **Tracking Issue:** `#378`
- **Parent User Story:** `US-0034` (`#372`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0250`
- **Size estimate:** `3 files / ~280 lines`
- **Planned PR:** 2/3, into `feat/frontend-overhaul`

## Technical Objective

Build the import status section with data by props: reading, progress bar with a text value, category rows with readable names, `Cancel`, cancelled and superseded notes, error with retry, and result counts. A readable name is the last segment of the category, preceded by the segment before it when two names would be equal.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0034](../../../../requirements/user-stories/US-0034-first-light-profile-integrations.md) AC-5, AC-9, `apps/mobile/src/features/health/IntegrationsScreen.tsx`, `apps/mobile/src/features/health/useSamsungImport.ts`, `apps/mobile/src/features/health/__tests__/import-flow.test.tsx`
- **Files to create / modify:** `apps/mobile/src/features/health/ImportStatus.tsx` (new), `apps/mobile/src/features/health/category-labels.ts` (new), `apps/mobile/src/ui/kit/KitScreen.tsx` (tests excluded)
- **Files NOT to touch:** `apps/mobile/src/features/theme/**`, API, schema, packages, and dependencies

## Execution Plan

1. Add the category label function.
2. Build the section for every state of the hook.
3. Add a kit section.
4. Add tests for labels, including a name clash, and for the states.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** All pass; AC-5, AC-9 covered.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** a behavior of the current screen lost in the move.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: PASS (no findings).
