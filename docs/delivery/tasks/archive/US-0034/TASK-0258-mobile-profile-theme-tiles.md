# TASK-0258: Mobile: First Light theme tiles

- **ID:** `TASK-0258`
- **Tracking Issue:** `#381`
- **Parent User Story:** `US-0034` (`#372`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0250`
- **Size estimate:** `2 files / ~200 lines`
- **Planned PR:** 3/3, into `feat/frontend-overhaul`

## Technical Objective

Build the theme tiles: a radio group with a sky and light swatch and the theme name, keyboard arrows on Web, and a server field error. Swatch colors come from `PALETTES` in `@/ui/tokens`.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0034](../../../../requirements/user-stories/US-0034-first-light-profile-integrations.md) AC-1, AC-9, `apps/mobile/src/app/(app)/profile/index.tsx`, `apps/mobile/src/ui/tokens/palettes.ts`, `apps/mobile/src/ui/primitives/ChipGroup.tsx`
- **Files to create / modify:** `apps/mobile/src/features/profile/ThemeTiles.tsx` (new), `apps/mobile/src/ui/kit/KitScreen.tsx` (tests excluded)
- **Files NOT to touch:** `apps/mobile/src/features/theme/**`, API, schema, packages, and dependencies

## Execution Plan

1. Build the tiles with a selection mark that does not rely on color.
2. Add keyboard arrows on Web and the field error.
3. Add a kit section.
4. Add tests for selection, disabled state, and error.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** All pass; AC-1, AC-9 covered.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** a behavior of the current screen lost in the move.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: PASS (round 2; one missing test and two minor points fixed).
