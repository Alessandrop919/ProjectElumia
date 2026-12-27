# TASK-0201: Mobile: Briefing targets sheet

- **ID:** `TASK-0201`
- **Tracking Issue:** `#309`
- **Parent User Story:** `US-0031` (`#303`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0196`
- **Size estimate:** `3 files / ~230 lines`
- **Planned PR:** 2/2, into `feat/frontend-overhaul`

## Technical Objective

Build the sheet that edits the two weekly targets. `BottomSheet` gains an option that blocks closing while it saves.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0031](../../../../requirements/user-stories/US-0031-first-light-weekly-briefing.md) AC-8, `apps/mobile/src/features/observatory/BriefingTargetsModal.tsx`, `apps/mobile/src/ui/primitives/BottomSheet.tsx`, `apps/mobile/src/features/profile/targets.ts`
- **Files to create / modify:** `apps/mobile/src/features/observatory/BriefingTargetsSheet.tsx`, `apps/mobile/src/ui/primitives/BottomSheet.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx` (one new section), plus tests beside the code
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/tokens.ts`, `apps/mobile/src/features/profile/targets.ts`, and every screen

## Execution Plan

1. Add the option to `BottomSheet` for drag, backdrop, Android Back, and Escape; a blocked drag returns to rest and a later close still works.
2. Build the form with two `TextField`s, `Cancel` and `Save`, `parseTarget`, and its texts. No steppers: they move an invalid number into its range without a message.
3. Save through `upsertMyProfile` with the current `display_name`, update the profile, then report it to the parent. Show the error message of a failed save and mark the fields the server rejects.
4. Start from the saved targets at each opening. The kit shows the sheet without saving.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Bounds `1`/`14` and `1000`/`50000`, just outside them, empty and decimal input, one invalid field, failed save that shows its message and keeps the input, field error from the server, `Cancel`, `401`, double press on Save, no close while saving, close after a failed save.

## Security and Data Impact

- **Data / Auth / Storage:** writes the two profile targets through the existing endpoint, with the same checks on the client and the server. No other change.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** `BottomSheet` reports a close once per opening, so a parent that ignores one would leave the sheet impossible to close; the option avoids it. It is shared with the quick log, whose behavior does not change.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (2 rounds; missing README entry and backdrop disabled state fixed).
- Deviations to assess: the sheet has an accessible name but no visible title; Save does nothing when the profile has no `display_name`; the sheet file also exports `TargetsFormSheet`, used by the kit without an account.
