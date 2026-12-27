# TASK-0185: Docs: Approved texts for the First Light Home

- **ID:** `TASK-0185`
- **Tracking Issue:** `#289`
- **Parent User Story:** `US-0030` (`#288`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `docs`
- **Dependencies:** `none`
- **Size estimate:** `5 files / ~40 lines`
- **Planned PR:** 1/3, into `feat/frontend-overhaul`

## Technical Objective

Apply the texts approved by the user on 2026-12-25: the `Home` bullets of `PRODUCT_BRIEF.md` Sections 3.4 and 3.10, four primitives in `DESIGN_SYSTEM.md` Section 7, the moon outline rule in Section 8.5, and a note in the three stories whose `Home` criteria are replaced.

## File Scope

- **Files to read before starting:** [US-0030](../../../../requirements/user-stories/US-0030-first-light-home.md) "Removed from Home"
- **Files to create / modify:** `docs/product/PRODUCT_BRIEF.md`, `docs/designs/DESIGN_SYSTEM.md` and the notes in `US-0004`, `US-0020`, `US-0028`
- **Files NOT to touch:** code

## Execution Plan

1. Replace the `Home` texts in the brief and list `US-0030`.
2. Add the four primitives and the outline rule to the design system.
3. Add the notes.

## Verification and Test Plan

- **Commands to run:** `node scripts/verify-governance.mjs`
- **Expected verification outcomes:** Every link resolves; no other rule of the three documents changes.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Review

- [x] Independent review verdict: `PASS`. Resolved: two sentences outside the approved texts removed from the brief; `history-navigation.test.tsx` added to `TASK-0195`. The `docs/INDEX.md` row belongs to creating the story. `Screen` is listed in Section 7 as approved, and its code lives in `src/ui/shell/`.
