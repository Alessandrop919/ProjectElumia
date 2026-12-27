# TASK-0251: Mobile: First Light SelectField primitive

- **ID:** `TASK-0251`
- **Tracking Issue:** `#374`
- **Parent User Story:** `US-0034` (`#372`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0250`
- **Size estimate:** `2 files / ~260 lines`
- **Planned PR:** 1/3, into `feat/frontend-overhaul`

## Technical Objective

Add a `SelectField` primitive: trigger with label, value, code, flag, hint, error, and disabled state, opening a bottom sheet with a text filter (ignoring case and accents, matching label and code) over options exposed as a radio group. The `testID` suffixes of the old field are kept (story `testID` rule). The `Search` filter is shown unless `searchable` is `false`.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0034](../../../../requirements/user-stories/US-0034-first-light-profile-integrations.md) AC-3, AC-9, `apps/mobile/src/components/SelectField.tsx`, `apps/mobile/src/ui/primitives/BottomSheet.tsx`, `apps/mobile/src/ui/primitives/TextField.tsx`
- **Files to create / modify:** `apps/mobile/src/ui/primitives/SelectField.tsx` (new), `apps/mobile/src/ui/kit/KitScreen.tsx` (tests excluded)
- **Files NOT to touch:** `apps/mobile/src/features/theme/**`, API, schema, packages, and dependencies

## Execution Plan

1. Build the trigger with the text field shape, a chevron icon, hint and linked error.
2. Build the sheet with the filter and the radio options; the current one has a mark as well as its color.
3. Keep the value when the sheet closes without a choice; do not open while disabled.
4. Add a kit section.
5. Add tests: filtering by accent and code, empty result, choose, close, disabled, error.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** All pass; AC-3, AC-9 covered.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** a behavior of the current screen lost in the move.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: PASS (one Should fix on the default filter test, fixed; deferred: web arrow keys between options, a test for the web Space key).
