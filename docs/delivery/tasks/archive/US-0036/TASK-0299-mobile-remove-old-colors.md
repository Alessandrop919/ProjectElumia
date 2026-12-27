# TASK-0299: Mobile: remove the old theme colors

- **ID:** `TASK-0299`
- **Tracking Issue:** `#435`
- **Parent User Story:** `US-0036` (`#431`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0298`
- **Size estimate:** `3 files / ~60 lines`
- **Planned PR:** 1/1, into `feat/frontend-overhaul`

## Technical Objective

Remove the old palettes and `useTheme().colors`; the tabs background becomes `palette.sky`; theme tiles are announced with the references of `DESIGN_SYSTEM.md` Section 2 (AC-2 to AC-5).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; [US-0036](../../../../requirements/user-stories/US-0036-first-light-cleanup.md) AC-2 to AC-5; `DESIGN_SYSTEM.md` Section 2; `src/ui/tokens/palettes.ts` imports
- **Files to create / modify:** `apps/mobile/src/app/(app)/_layout.tsx`, `apps/mobile/src/features/theme/ThemeProvider.tsx`, `apps/mobile/src/features/theme/tokens.ts`; tests `ThemeProvider.test.tsx`, `first-light.test.tsx`, `home-shell.test.tsx`, `theme-tiles.test.tsx`, `tokens.test.ts` (only if needed)
- **Files NOT to touch:** `apps/api/`, `supabase/`, `packages/api-client/`, routes and `testID` values

## Execution Plan

1. Adapt the tests: tabs background, tile announcement, and theme checks through First Light values.
2. Use `palette.sky` for the tabs background.
3. Remove `colors` from `useTheme()`.
4. Reduce `tokens.ts` to IDs, scheme, name, reference, modes, defaults, and guards. `isDarkThemeId` and `isLightThemeId` search the theme lists and still reject `toString`. No value import from `ui/tokens` in both directions.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** The ten theme IDs, names, defaults, `elumia.appearance.v2`, and profile sync are unchanged.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** a saved theme rejected by the new guards would fall back to the default.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (one review of the whole PR).
