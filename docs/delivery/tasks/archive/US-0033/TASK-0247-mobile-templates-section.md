# TASK-0247: Mobile: First Light TemplatesSection

- **ID:** `TASK-0247`
- **Tracking Issue:** `#364`
- **Parent User Story:** `US-0033` (`#342`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0228`
- **Size estimate:** `2 files / ~160 lines`
- **Planned PR:** 5/5, into `feat/frontend-overhaul`

## Technical Objective

Build the templates list section.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0033](../../../../requirements/user-stories/US-0033-first-light-workouts.md) AC-3, AC-11, `apps/mobile/src/features/workouts/TemplatesPanel.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx`
- **Files to create / modify:** `apps/mobile/src/features/workouts/TemplatesSection.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx` (tests excluded)
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/**`, `apps/mobile/src/features/workouts/units.ts`, API, schema, and packages

## Execution Plan

1. Build cards and states.
2. Show it in the kit and add tests.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** New tests pass.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** None beyond layout.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: PASS (3 Nice to have across TASK-0246..0249: template card heading fixed, native heading check and a stale API docstring deferred).
