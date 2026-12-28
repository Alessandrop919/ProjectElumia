# TASK-0319: Mobile: food thumbnail

- **ID:** `TASK-0319`
- **Tracking Issue:** `#468`
- **Parent User Story:** `US-0040` (`#444`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0312`
- **Size estimate:** `1 files / ~90 lines`
- **Planned PR:** 4/4

## Technical Objective

Add `FoodThumb`: the photo of a food, or a drawing when there is none or it does not load (AC-9).

Story: [US-0040](../../../../requirements/user-stories/US-0040-shared-food-library-photos.md).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; `apps/mobile/src/features/workouts/ExerciseArtwork.tsx` (use of `expo-image`); `apps/mobile/src/ui/primitives/Avatar.tsx` (fallback pattern); `docs/designs/DESIGN_SYSTEM.md` Section 5
- **Files to create / modify:** `apps/mobile/src/features/nutrition/FoodThumb.tsx` (new); tests `apps/mobile/src/features/nutrition/__tests__/FoodThumb.test.tsx` (new)
- **Files NOT to touch:** `apps/api/`, `supabase/`, `packages/`, `docs/`

## Execution Plan

1. Show the photo with the installed `expo-image` in a fixed frame, so rows do not move while it loads.
2. Fall back to the `food` icon. `TASK-0354` replaces it with a figure.
3. Hide it from screen readers: the food name is always beside it.

## Verification and Test Plan

- **Commands to run:** from the repository root: `pnpm --filter @elumia/api-client run build`, `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Tests cover a photo, no photo, and a photo that fails.

## Security and Data Impact

- **Data / Auth / Storage:** Loads images from `images.openfoodfacts.org`, as `ADR-0005` allows; no user data is sent in the address.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none beyond the regressions the tests cover.
- **Rollback strategy:** revert the commit of this task and of the tasks that depend on it.

## Review

- [x] Independent review verdict: `PASS` (Round 1; no findings)
