# TASK-0350: Docs: rules for icons and figures

- **ID:** `TASK-0350`
- **Tracking Issue:** `#499`
- **Parent User Story:** `US-0045` (`#449`)
- **Status:** `Done`
- **Area / Workspace:** `docs`
- **Dependencies:** `none`
- **Size estimate:** `1 files / ~80 lines`
- **Planned PR:** 1/3

## Technical Objective

Add to `DESIGN_SYSTEM.md` when to use an icon, a figure, or text, and how figures are drawn.

Story: [US-0045](../../../../requirements/user-stories/US-0045-symbols-figures-dock.md).

## File Scope

- **Files to read before starting:** `docs/designs/DESIGN_SYSTEM.md` Sections 1, 7, 8, 10; `docs/product/PRODUCT_BRIEF.md` Sections 3.13, 4 (body silhouettes)
- **Files to create / modify:** `docs/designs/DESIGN_SYSTEM.md`
- **Files NOT to touch:** any code; any document not listed

## Execution Plan

1. Add figures to the exceptions of "Light is data": line only, no fill, no glow, no motion.
2. State the frame, stroke, viewpoint, and sizes of a figure, starting from the orrery.
3. State what stays text: values, units, errors, legal texts, and any action whose icon is not obvious.
4. State the icon source and licence, and the text equivalents. Stop for the user's approval of the text.

## Verification and Test Plan

- **Commands to run:** `node scripts/verify-governance.mjs`
- **Expected verification outcomes:** `node scripts/verify-governance.mjs` passes. The user approves the text.

## Security and Data Impact

- **Data / Auth / Storage:** none
- **Dependencies introduced:** `none`

## Review

- [x] Independent review verdict: `PASS` (3 rounds; user approved the added icon/figure rules and replacing the Orrery default with Horizon Ring + Open Logbook for empty logs/history)
