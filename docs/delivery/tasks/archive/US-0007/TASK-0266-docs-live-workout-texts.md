# TASK-0266: Docs: apply the approved US-0007 text changes

- **ID:** `TASK-0266`
- **Tracking Issue:** `#394`
- **Parent User Story:** `US-0007` (`#250`)
- **Status:** `Done`
- **Area / Workspace:** `docs`
- **Dependencies:** `none`
- **Size estimate:** `5 files / ~50 lines`
- **Planned PR:** 1/2, into `feat/frontend-overhaul`

## Technical Objective

Apply the approved texts: the pill persistence line and the `US-0007` story state in the product brief; Design System Sections 8.3 and 9.2; partial supersession notes on the `US-0005` story and design and on `US-0033`.

## File Scope

- **Files to read before starting:** [US-0007](../../../../requirements/user-stories/US-0007-live-workout-session.md); `docs/product/PRODUCT_BRIEF.md` Section 3.11 and the story list; `docs/designs/DESIGN_SYSTEM.md` Sections 8.3 and 9.2
- **Files to create / modify:** `docs/product/PRODUCT_BRIEF.md`, `docs/designs/DESIGN_SYSTEM.md`, `docs/requirements/user-stories/US-0005-workout-templates.md`, `docs/designs/features/us-0005-workout-templates.md`, `docs/requirements/user-stories/US-0033-first-light-workouts.md`
- **Files NOT to touch:** application code, other requirement text; the story and its `docs/INDEX.md` row were updated with the planning commit

## Execution Plan

1. Update the product brief.
2. Update Design System Sections 8.3 and 9.2.
3. Add the three notes.

## Verification and Test Plan

- **Commands to run:** `node scripts/verify-governance.mjs`
- **Expected verification outcomes:** Links resolve and the texts match the approved changes.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Review

- [x] Independent review verdict: `PASS` (round 1; no blocking findings. One Nice to have left: the approved note wording names only design Sections 4.1 and 4.5).
