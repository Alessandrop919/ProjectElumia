# TASK-0132: Mobile: Briefing Targets in Profile

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0132`
- **Tracking Issue:** `#203`
- **Parent User Story:** `US-0028` (`#188`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0127`
- **Size estimate:** `1 file / ~90 lines`

## Technical Objective

Add the weekly workout and daily step target fields to the preferences section of `Profile` (`AC-3`, `AC-11`).

## File Scope

- **Files to read before starting:**
  - [apps/mobile/AGENTS.md](../../../../../apps/mobile/AGENTS.md)
  - [us-0028-weekly-observatory-briefing.md](../../../../designs/features/us-0028-weekly-observatory-briefing.md) — Section 4.3, *Targets* (line 392), and Files row 12 (line 469)
  - `apps/mobile/src/app/(app)/profile/index.tsx` lines 120–345 and 520–600
  - `apps/mobile/src/components/FormField.tsx`
- **Files to create / modify:**
  - Modify `apps/mobile/src/app/(app)/profile/index.tsx`
  - Tests: `apps/mobile/src/features/profile/__tests__/profile-flow.test.tsx`
- **Files NOT to touch:** `features/observatory/**`, `home/**`, and `AuthProvider.tsx`.

## Execution Plan

1. Add both fields, initialized with `?? 4` and `?? 8000`.
2. Check integers and bounds before saving, and send only changed values.
3. Show server field errors on the matching field; write the tests.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`.
- **Expected verification outcomes:**
  - Stored values appear; saving sends only the changed target.
  - `0`, `15`, `999`, `50001`, blank, and decimal input show a field error and send no request.
  - A `422` from the server appears on the matching field.

## Security and Data Impact

- **Data / Auth / Storage:** input checked on the client and again by the API.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** a blank field read as `0`; covered by the blank-input test.
- **Rollback strategy:** revert `profile/index.tsx`.

## Review

- [x] Independent review verdict: `PASS` (round 2; added tests saving targets at the limits 1, 14, 1000, 50000).
