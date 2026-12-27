# TASK-0158: Mobile: Geologica font files and license

- **ID:** `TASK-0158`
- **Tracking Issue:** `#254`
- **Parent User Story:** `US-0029` (`#249`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `none`
- **Size estimate:** `5 files / ~0 lines`
- **Planned PR:** 2/7, into `feat/frontend-overhaul`

## Technical Objective

Geologica font files and license. Values and behavior are those of DESIGN_SYSTEM.md Section 4.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [DESIGN_SYSTEM.md](../../../../designs/DESIGN_SYSTEM.md) Section 4
- **Files to create / modify:** `apps/mobile/assets/fonts/Geologica-{ExtraLight,Light,Regular,Medium}.ttf`, `apps/mobile/assets/fonts/Geologica-OFL.txt`
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/tokens.ts`, and every screen

## Execution Plan

1. Take the four static files and `OFL.txt` from the official repository `googlefonts/geologica` (`fonts/ttf/`), at a commit recorded in the PR.
2. Save the license as `Geologica-OFL.txt`.
3. Read the font tables and confirm that the ten digits share one advance width, by default or through `tnum`.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Digits have equal advance width.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none` (font files approved by the user on 2026-12-25)

## Risks and Rollback

- **Known risks:** none known.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS`, no blocking findings.
- Source: `googlefonts/geologica` at commit `685f38d7c9e86b0c8530204c97ddcaf6558dd17b` (`fonts/ttf/`, `OFL.txt`).
- Deviations to assess: font tables (2000 units per em) show the `tnum` digits at advance width 1296, except `6`: 1297 (ExtraLight), 1298 (Light), 1299 (Regular), 1300 (Medium). Accepted by the user on 2026-12-25 as a known limit.
