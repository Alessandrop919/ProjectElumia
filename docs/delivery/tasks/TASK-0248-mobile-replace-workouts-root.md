# TASK-0248: Mobile: Replace the Workouts root screen

- **ID:** `TASK-0248`
- **Tracking Issue:** `#365`
- **Parent User Story:** `US-0033` (`#342`)
- **Status:** `Ready`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0246, TASK-0247`
- **Size estimate:** `5 files / ~200 lines`
- **Planned PR:** 5/5, into `feat/frontend-overhaul`

## Technical Objective

Replace the root screen, turn on the sky behind the dock for `Workouts`, and remove `HistoryPanel` and `TemplatesPanel`.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0033](../../requirements/user-stories/US-0033-first-light-workouts.md) AC-1, AC-13, `apps/mobile/src/app/(app)/workouts/index.tsx`, `apps/mobile/src/app/(app)/workouts/_layout.tsx`, `apps/mobile/src/app/(app)/_layout.tsx`
- **Files to create / modify:** `apps/mobile/src/app/(app)/workouts/index.tsx`, `apps/mobile/src/app/(app)/workouts/_layout.tsx`, `apps/mobile/src/app/(app)/_layout.tsx`, `apps/mobile/src/features/workouts/HistoryPanel.tsx` (removed), `apps/mobile/src/features/workouts/TemplatesPanel.tsx` (removed) (tests excluded)
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/**`, `apps/mobile/src/features/workouts/units.ts`, API, schema, and packages

## Execution Plan

1. Build the root with heading, `Catalog`, `Log workout`, and segmented control driven by `view`.
2. Turn on the sky flag.
3. Remove the legacy panels.
4. Adapt history, templates list, external history, template start (`template-start.test.tsx`), and entry point tests.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Adapted tests pass. Record in this file every removed `testID` value, following the `testID` rule of the story (AC-13). Before the PR is merged, check the swapped screens at `390px` and desktop in `umbra` and `aphelion`, and once in the other 8 themes.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Dock and sky regressions on other tabs.
- **Rollback strategy:** revert the task commit.

## Review

- [ ] Independent review verdict: pending.
