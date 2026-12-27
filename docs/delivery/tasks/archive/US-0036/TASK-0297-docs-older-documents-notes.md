# TASK-0297: Docs: note what First Light replaced in older documents

- **ID:** `TASK-0297`
- **Tracking Issue:** `#433`
- **Parent User Story:** `US-0036` (`#431`)
- **Status:** `Done`
- **Area / Workspace:** `docs`
- **Dependencies:** `none`
- **Size estimate:** `3 files / ~6 lines`
- **Planned PR:** 1/1, into `feat/frontend-overhaul`

## Technical Objective

Add the approved notes to the two feature designs and to `US-0003` (AC-6).

## File Scope

- **Files to read before starting:** [US-0036](../../../../requirements/user-stories/US-0036-first-light-cleanup.md); the header notes of the three files
- **Files to create / modify:** `docs/designs/features/us-0005-workout-templates.md`, `docs/designs/features/us-0014-samsung-health-export-import.md`, `docs/requirements/user-stories/US-0003-design-system-alignment-space-themes.md`
- **Files NOT to touch:** Source code, API contracts, `supabase/`

## Execution Plan

1. Extend the note of the `US-0005` design.
2. Extend the note of the `US-0014` design and remove the claim that the consent text is unchanged.
3. Add the partially superseded note to `US-0003`.

## Verification and Test Plan

- **Commands to run:** `node scripts/verify-governance.mjs`
- **Expected verification outcomes:** Governance check passes; the rest of each document is unchanged.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Review

- [x] Independent review verdict: `PASS` (one review of the whole PR).
