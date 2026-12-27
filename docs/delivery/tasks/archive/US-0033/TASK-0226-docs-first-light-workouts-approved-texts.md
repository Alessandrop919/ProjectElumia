# TASK-0226: Docs: Approved texts for First Light Workouts

- **ID:** `TASK-0226`
- **Tracking Issue:** `#343`
- **Parent User Story:** `US-0033` (`#342`)
- **Status:** `Done`
- **Area / Workspace:** `docs`
- **Dependencies:** `none`
- **Size estimate:** `5 files / ~60 lines`
- **Planned PR:** 1/5, into `feat/frontend-overhaul`

## Technical Objective

Apply the texts approved by the user on 2026-12-26: `PRODUCT_BRIEF.md` Section 3.5 and story list, and the partially-superseded notes in `US-0004`, `us-0004-workouts-core.md`, `US-0005`, and `US-0024`. The `US-0014` note and the `docs/INDEX.md` row are delivered in the same story commit.

## File Scope

- **Files to read before starting:** [US-0033](../../../../requirements/user-stories/US-0033-first-light-workouts.md) (Approved Decisions)
- **Files to create / modify:** `docs/product/PRODUCT_BRIEF.md`, `docs/requirements/user-stories/US-0004-workouts-core.md`, `docs/designs/features/us-0004-workouts-core.md`, `docs/requirements/user-stories/US-0005-workout-templates.md`, `docs/requirements/user-stories/US-0024-exercise-insights.md`
- **Files NOT to touch:** code

## Execution Plan

1. Replace the Section 3.5 `Constellation Map` wording with set stars and add `US-0033` to the story list.
2. Add the partially-superseded notes to `US-0004` and its design document.
3. Add the notes to `US-0005` and `US-0024` (and `US-0014`, plus the `docs/INDEX.md` row, in the story commit).

## Verification and Test Plan

- **Commands to run:** `node scripts/verify-governance.mjs`
- **Expected verification outcomes:** Governance check passes with no broken links or index gaps.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Review

- [x] Independent review verdict: `PASS` (round 2). Resolved: missing dependencies, one unnamed test file, `ConfirmModal` in guards, broken code spans, missing visual check, stale README.
