# TASK-0228: Mobile: First Light exercise artwork

- **ID:** `TASK-0228`
- **Tracking Issue:** `#345`
- **Parent User Story:** `US-0033` (`#342`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0226`
- **Size estimate:** `3 files / ~200 lines`
- **Planned PR:** 1/5, into `feat/frontend-overhaul`

## Technical Objective

Add `ExerciseArtwork`, the exercise drawing tinted only in `ink` (decision 4), sharing the drawing data with the legacy `ExerciseArtworkThumbnail`.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0033](../../../../requirements/user-stories/US-0033-first-light-workouts.md) AC-13, `apps/mobile/src/features/workouts/exercise-artwork.ts`, `apps/mobile/src/ui/tokens`, `apps/mobile/src/ui/kit/KitScreen.tsx`
- **Files to create / modify:** `apps/mobile/src/features/workouts/ExerciseArtwork.tsx`, `apps/mobile/src/features/workouts/exercise-artwork.ts`, `apps/mobile/src/ui/kit/KitScreen.tsx` (tests excluded)
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/**`, `apps/mobile/src/features/workouts/units.ts`, API, schema, and packages

## Execution Plan

1. Expose the glyph drawing data from `exercise-artwork.ts` without changing the legacy output.
2. Build `ExerciseArtwork` with theme `ink` for the standard asset and the custom glyphs, with no color bar.
3. Show it in the kit.
4. Test standard slug, unknown slug, and each custom glyph family.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** New component tests pass; legacy screens are unchanged.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** The shared data move must keep the legacy `testID` values.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (no findings).
