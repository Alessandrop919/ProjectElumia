# TASK-0301: Docs: rules for the dock light, ghost buttons, and exercise order

- **ID:** `TASK-0301`
- **Tracking Issue:** `#450`
- **Parent User Story:** `US-0038` (`#442`)
- **Status:** `Done`
- **Area / Workspace:** `docs`
- **Dependencies:** `none`
- **Size estimate:** `1 files / ~25 lines`
- **Planned PR:** 1/1

## Technical Objective

Add to `DESIGN_SYSTEM.md` the rules that `TASK-0302`, `TASK-0303`, and `TASK-0308` apply, with the exact texts below.

Story: [US-0038](../../../../requirements/user-stories/US-0038-clear-dock-buttons.md).

## File Scope

- **Files to read before starting:** `docs/designs/DESIGN_SYSTEM.md` Sections 6, 7, 9.1
- **Files to create / modify:** `docs/designs/DESIGN_SYSTEM.md`
- **Files NOT to touch:** any code; any document not listed

## Execution Plan

1. Section 9.1, after the sentence about the short light: "The light is shorter than its slot and follows the edge only where it is straight, so it never leaves the shape of the dock, at the ends or when the layout changes."
2. Section 7, Button row: `ghost` "has no background and a `1px` `controlBorder` edge"; add "An optional icon goes before the label and is decorative."
3. Section 6, row "Which one": add "exercises that change place" to its uses.

## Verification and Test Plan

- **Commands to run:** `node scripts/verify-governance.mjs`
- **Expected verification outcomes:** `node scripts/verify-governance.mjs` passes; only the three texts change (AC-1, AC-3, AC-4; US-0039 AC-7).

## Security and Data Impact

- **Data / Auth / Storage:** none
- **Dependencies introduced:** `none`

## Review

- [x] Independent review verdict: `PASS` (no findings)
