# TASK-0135: Mobile: Briefing Targets Modal

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0135`
- **Tracking Issue:** `#206`
- **Parent User Story:** `US-0028` (`#188`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0134`
- **Size estimate:** `2 files / ~200 lines`

## Technical Objective

Add the `Targets` button and a modal that edits both targets, saves them through the profile endpoint, and reloads the briefing (`AC-3`, `AC-11`, `AC-12`).

## File Scope

- **Files to read before starting:**
  - [apps/mobile/AGENTS.md](../../../../../apps/mobile/AGENTS.md)
  - [us-0028-weekly-observatory-briefing.md](../../../../designs/features/us-0028-weekly-observatory-briefing.md) — Section 4.3, *Targets* (line 392)
  - `apps/mobile/src/features/nutrition/EditDiaryEntryModal.tsx` (modal pattern)
  - `apps/mobile/src/features/auth/AuthProvider.tsx` (profile update)
  - `apps/mobile/src/features/observatory/WeeklyBriefingView.tsx`
- **Files to create / modify:**
  - Create `apps/mobile/src/features/observatory/BriefingTargetsModal.tsx`
  - Modify `apps/mobile/src/features/observatory/WeeklyBriefingView.tsx`
  - Tests: extend `apps/mobile/src/features/observatory/__tests__/weekly-briefing.test.tsx`
- **Files NOT to touch:** `profile/index.tsx`, `AuthProvider.tsx`, and `home/index.tsx`.

## Execution Plan

1. Build the modal with both fields, bounds, and saving and error states.
2. Save with the current `display_name` and both targets, then update the profile in `AuthProvider`.
3. Add the button, reload the selected week after saving, and write the tests.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`.
- **Expected verification outcomes:**
  - The request carries the current `display_name` and both targets, and nothing else.
  - Out-of-range, blank, and decimal input sends no request.
  - Success closes the modal, updates the profile, and reloads the same week; failure keeps the modal and its input.

## Security and Data Impact

- **Data / Auth / Storage:** input checked on the client and again by the API.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** a stale `display_name` overwriting a newer one; read it from `AuthProvider` when saving.
- **Rollback strategy:** delete the modal and revert the view.

## Review

- [x] Independent review verdict: `PASS` (round 2; 1 finding resolved: boundary tests).
