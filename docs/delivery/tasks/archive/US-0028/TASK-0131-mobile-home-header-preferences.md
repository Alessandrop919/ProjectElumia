# TASK-0131: Mobile: Home Header Preferences Line and Profile Shortcut

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0131`
- **Tracking Issue:** `#202`
- **Parent User Story:** `US-0028` (`#188`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0130`
- **Size estimate:** `1 file / ~180 lines`

## Technical Objective

Remove the `SEC.03 // ACCOUNT & THEME` card from `Home` and add the preferences line and `Profile →` button to the welcome header (`AC-9`).

## File Scope

- **Files to read before starting:**
  - [apps/mobile/AGENTS.md](../../../../../apps/mobile/AGENTS.md)
  - [us-0028-weekly-observatory-briefing.md](../../../../designs/features/us-0028-weekly-observatory-briefing.md) — Section 4.2, *Header* (line 363)
  - `apps/mobile/src/app/(app)/home/index.tsx`
- **Files to create / modify:**
  - Modify `apps/mobile/src/app/(app)/home/index.tsx`
  - Tests: `apps/mobile/src/features/profile/__tests__/home-shell.test.tsx` and `apps/mobile/src/features/nutrition/__tests__/targets-and-home-card.test.tsx` (its card-order test expects `SEC.03`)
- **Files NOT to touch:** `profile/index.tsx`, the hero card, and the other two cards.

## Execution Plan

1. Add the line `<timezone> · <units> · <active theme>` and the `Profile →` button.
2. Remove the card with its now-unused styles, imports, and variables.
3. Replace the old card's tests with header tests, and drop `SEC.03` from the card-order test.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`.
- **Expected verification outcomes:**
  - The line follows timezone, units, and the active theme, and falls back to `UTC` and `Metric`.
  - `Profile →` opens `/(app)/profile`; the old card is gone.

## Security and Data Impact

- **Data / Auth / Storage:** `none`.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** a long timezone name overflowing on narrow screens; check at 360 px.
- **Rollback strategy:** revert `home/index.tsx`.

## Review

- [x] Independent review verdict: `PASS` (no blocking findings; stale README entry left to TASK-0137).
