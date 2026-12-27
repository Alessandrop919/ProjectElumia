# TASK-0159: Mobile: Load the fonts, type roles, new tokens in `useTheme()`

- **ID:** `TASK-0159`
- **Tracking Issue:** `#255`
- **Parent User Story:** `US-0029` (`#249`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0157, TASK-0158`
- **Size estimate:** `5 files / ~150 lines`
- **Planned PR:** 2/7, into `feat/frontend-overhaul`

## Technical Objective

Load the fonts, type roles, new tokens in `useTheme()`. Values and behavior are those of DESIGN_SYSTEM.md Sections 4 and 12.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [DESIGN_SYSTEM.md](../../../../designs/DESIGN_SYSTEM.md) Sections 4 and 12, `apps/mobile/src/app/_layout.tsx`, `apps/mobile/src/features/theme/ThemeProvider.tsx`, `apps/mobile/README.md`
- **Files to create / modify:** `apps/mobile/src/app/_layout.tsx`, `apps/mobile/src/ui/tokens/typography.ts`, `apps/mobile/src/features/theme/ThemeProvider.tsx`, `apps/mobile/AGENTS.md`, `apps/mobile/README.md`, plus one test file beside the code (`__tests__/`)
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/tokens.ts`, and every screen

## Execution Plan

1. Add the four Geologica files to the font map; keep the old fonts.
2. Define the type roles with tabular figures for numbers.
3. Expose the new tokens from `useTheme()` in a separate field, without changing `colors`.
4. Update the design rules in `AGENTS.md` and the contract in `README.md`.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Theme switch changes the new tokens; old tokens unchanged.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none known.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS`, no findings.
