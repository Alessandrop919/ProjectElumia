# TASK-0298: Mobile: stop loading the old fonts

- **ID:** `TASK-0298`
- **Tracking Issue:** `#434`
- **Parent User Story:** `US-0036` (`#431`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0296`
- **Size estimate:** `2 files / ~5 lines`
- **Planned PR:** 1/1, into `feat/frontend-overhaul`

## Technical Objective

Load only the four Geologica files and remove the old fonts and type styles (AC-1).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; `apps/mobile/README.md`; [US-0036](../../../../requirements/user-stories/US-0036-first-light-cleanup.md) AC-1
- **Files to create / modify:** `apps/mobile/src/app/_layout.tsx`, `apps/mobile/src/features/theme/tokens.ts`; removed: six IBM Plex Sans and JetBrains Mono `.ttf` files in `apps/mobile/assets/fonts/`; tests `first-light.test.tsx`, `ThemeProvider.test.tsx`
- **Files NOT to touch:** `apps/api/`, `supabase/`, `packages/api-client/`, routes and `testID` values

## Execution Plan

1. Test: the font map has exactly the four Geologica keys.
2. Remove the old fonts from the loading list.
3. Delete `FONT_FAMILIES`, `TYPOGRAPHY`, `TABULAR_NUMS`, their test assertions, and the six files.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Checks pass; the splash screen behaviour is unchanged.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** a missed reference to a deleted file breaks the bundle.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (one review of the whole PR).
