# TASK-0196: Docs: Approved texts for the First Light Weekly Briefing

- **ID:** `TASK-0196`
- **Tracking Issue:** `#304`
- **Parent User Story:** `US-0031` (`#303`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `docs`
- **Dependencies:** `none`
- **Size estimate:** `5 files / ~10 lines`
- **Planned PR:** 1/2, into `feat/frontend-overhaul`

## Technical Objective

Apply the texts approved by the user on 2026-12-25: how the brief describes the weekly score (Section 3.10), the bottom sheet rule in `DESIGN_SYSTEM.md` Section 7, and the notes in the `US-0028` story and design.

## File Scope

- **Files to read before starting:** [US-0031](../../../../requirements/user-stories/US-0031-first-light-weekly-briefing.md) "Removed from the Briefing"
- **Files to create / modify:** `docs/product/PRODUCT_BRIEF.md`, `docs/designs/DESIGN_SYSTEM.md`, `docs/requirements/user-stories/US-0028-weekly-observatory-briefing.md`, `docs/designs/features/us-0028-weekly-observatory-briefing.md`, `docs/INDEX.md`
- **Files NOT to touch:** code

## Execution Plan

1. Replace the ring and the bars in the brief and list `US-0031`.
2. Add the bottom sheet rule.
3. Add the two notes and the `docs/INDEX.md` row of the story.

## Verification and Test Plan

- **Commands to run:** `node scripts/verify-governance.mjs`
- **Expected verification outcomes:** Every link resolves; no other rule of the five documents changes.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Review

- [x] Independent review verdict: `PASS` (round 2). Resolved: day details and target editor behavior added to AC-7 and AC-8 and to their tasks; `docs/INDEX.md` added to the scope.
