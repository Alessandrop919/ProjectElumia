# TASK-0203: Docs: Approved texts for First Light Nutrition

- **ID:** `TASK-0203`
- **Tracking Issue:** `#314`
- **Parent User Story:** `US-0032` (`pending`)
- **Status:** `Done`
- **Area / Workspace:** `docs`
- **Dependencies:** `none`
- **Size estimate:** `5 files / ~55 lines`
- **Planned PR:** 1/5, into `feat/frontend-overhaul`

## Technical Objective

Apply the texts approved by the user on 2026-12-25: update `PRODUCT_BRIEF.md` Sections 3.4 and 3.8 (including one-tap Saved Meals and "Same as yesterday" in the quick-log sheet), update `DESIGN_SYSTEM.md` Section 9.1 for the quick-log food view, add partially-superseded notes in `US-0020` and `us-0020-nutrition-core.md`, and register `US-0032` in `docs/INDEX.md`.

## File Scope

- **Files to read before starting:** [US-0032](../../../../requirements/user-stories/US-0032-first-light-nutrition.md)
- **Files to create / modify:** `docs/product/PRODUCT_BRIEF.md`, `docs/designs/DESIGN_SYSTEM.md`, `docs/requirements/user-stories/US-0020-nutrition-core.md`, `docs/designs/features/us-0020-nutrition-core.md`, `docs/INDEX.md`
- **Files NOT to touch:** code

## Execution Plan

1. Update `docs/product/PRODUCT_BRIEF.md` Section 3.4 (quick-log food shortcuts) and Section 3.8 (First Light Nutrition tab wording).
2. Update `docs/designs/DESIGN_SYSTEM.md` Section 9.1 (quick-log food view shortcuts).
3. Update the partially-superseded note in `docs/requirements/user-stories/US-0020-nutrition-core.md` and add one to `docs/designs/features/us-0020-nutrition-core.md`.
4. Register `US-0032` in `docs/INDEX.md`.

## Verification and Test Plan

- **Commands to run:** `node scripts/verify-governance.mjs`
- **Expected verification outcomes:** Governance check passes with zero broken links or index gaps.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Review

- [x] Independent review verdict: `PASS` (round 2). Resolved: isolated `ScannerView` in `TASK-0208` / swap in `TASK-0209`, moved `firstRouteParam` to `formatting.ts`, split legacy panel removals into `TASK-0225`, trimmed read lists to `<= 4` files beyond `AGENTS.md`, and noted `Toast` bottom-inset handling.
