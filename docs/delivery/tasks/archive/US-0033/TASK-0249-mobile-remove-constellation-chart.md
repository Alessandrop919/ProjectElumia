# TASK-0249: Mobile: Remove ConstellationChart and the old artwork component

- **ID:** `TASK-0249`
- **Tracking Issue:** `#366`
- **Parent User Story:** `US-0033` (`#342`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0239, TASK-0245, TASK-0248`
- **Size estimate:** `3 files / ~0 lines` (removals only, plus README)
- **Planned PR:** 5/5, into `feat/frontend-overhaul`

## Technical Objective

Remove `ConstellationChart` and the legacy `ExerciseArtworkThumbnail`, keeping the shared drawing data.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0033](../../../../requirements/user-stories/US-0033-first-light-workouts.md) AC-13, `apps/mobile/src/features/workouts/ConstellationChart.tsx`, `apps/mobile/src/features/workouts/exercise-artwork.ts`
- **Files to create / modify:** `apps/mobile/src/features/workouts/ConstellationChart.tsx` (removed), `apps/mobile/src/features/workouts/exercise-artwork.ts`, `apps/mobile/README.md` (tests excluded)
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/**`, `apps/mobile/src/features/workouts/units.ts`, API, schema, and packages

## Execution Plan

1. Confirm there are no importers.
2. Remove the chart and the old component and palette helpers.
3. Drop the removed files from `apps/mobile/README.md`.
4. Remove the chart cases from `workouts-flow.test.tsx`, stating why.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Typecheck, lint, and tests pass. Record in this file every removed `testID` value, following the `testID` rule of the story (AC-13).

### Removed `testID` values

- The `constellation-chart` default id of `ConstellationChart` and its suffixes; the on-screen ids are listed in TASK-0243, TASK-0245, and TASK-0248.
- The `-bar` and `-image` suffixes of `ExerciseArtworkThumbnail` (`ExerciseArtwork` keeps `-image`).

The `ConstellationChart` case of `workouts-flow.test.tsx` is removed because the component no longer exists.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** A remaining importer.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: PASS (3 Nice to have across TASK-0246..0249: template card heading fixed, native heading check and a stale API docstring deferred).
