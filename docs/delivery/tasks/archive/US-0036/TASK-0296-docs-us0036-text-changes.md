# TASK-0296: Docs: apply the approved US-0036 text changes

- **ID:** `TASK-0296`
- **Tracking Issue:** `#432`
- **Parent User Story:** `US-0036` (`#431`)
- **Status:** `Done`
- **Area / Workspace:** `docs`
- **Dependencies:** `none`
- **Size estimate:** `4 files / ~35 lines`
- **Planned PR:** 1/1, into `feat/frontend-overhaul`

## Technical Objective

Apply the text changes approved on 2026-12-27 (AC-6): the First Light design is the only one described, and `US-0007`, `US-0008`, and First Light are `Delivered` in the brief.

## File Scope

- **Files to read before starting:** [US-0036](../../../../requirements/user-stories/US-0036-first-light-cleanup.md); `DESIGN_SYSTEM.md` header and Sections 9.1, 11, 12; `PRODUCT_BRIEF.md` Sections 1, 3, 6
- **Files to create / modify:** `docs/designs/DESIGN_SYSTEM.md`, `docs/product/PRODUCT_BRIEF.md`, `README.md`, `apps/README.md`
- **Files NOT to touch:** Source code, API contracts, `supabase/`

## Execution Plan

1. Update the `DESIGN_SYSTEM.md` header and Sections 9.1, 11, and 12.
2. Update the statuses and the First Light paragraph of the brief.
3. Update the `apps/mobile` lines of the two `README.md` files.

## Verification and Test Plan

- **Commands to run:** `node scripts/verify-governance.mjs`
- **Expected verification outcomes:** Governance check passes; no requirement changes.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Review

- [x] Independent review verdict: `PASS` (one review of the whole PR).
