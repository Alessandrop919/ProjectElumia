# TASK-0276: Docs: apply the approved US-0008 text changes

- **ID:** `TASK-0276`
- **Tracking Issue:** `#406`
- **Parent User Story:** `US-0008` (`#251`)
- **Status:** `Done`
- **Area / Workspace:** `docs`
- **Dependencies:** `none`
- **Size estimate:** `4 files / ~25 lines`
- **Planned PR:** 1/1, into `feat/frontend-overhaul`

## Technical Objective

Apply the approved texts for the exercise trend to the product brief, the design system, the `US-0030` story, and the `US-0024` design.

## File Scope

- **Files to read before starting:** [US-0008](../../../../requirements/user-stories/US-0008-exercise-trend.md); `docs/product/PRODUCT_BRIEF.md` Sections 3.4, 3.12, and the story list in Section 7; [DESIGN_SYSTEM.md](../../../../designs/DESIGN_SYSTEM.md) Section 8.4; `docs/designs/features/us-0024-exercise-insights.md` Section 4.2
- **Files to create / modify:** `docs/product/PRODUCT_BRIEF.md`, `docs/designs/DESIGN_SYSTEM.md`, `docs/requirements/user-stories/US-0030-first-light-home.md`, `docs/designs/features/us-0024-exercise-insights.md`
- **Files NOT to touch:** application code, other requirement text; the story and its `docs/INDEX.md` row are updated with the planning commit

## Execution Plan

1. Brief: Section 3.4 names the trend on `Home`; Section 3.12 states 8 sessions, one measure, the sessions left out, and the placement; the story list shows `US-0008` as `Ready`.
2. Design System Section 8.4: the reading shows the rest of the best set; one measure for each chart; the vertical margins, computed on stored values.
3. Add an "Extended" note under the title of the `US-0030` story (last section of `Home`, two more requests) and of the `US-0024` design (chart between summary and records, `limit=8`).

## Verification and Test Plan

- **Commands to run:** `node scripts/verify-governance.mjs`
- **Expected verification outcomes:** Links resolve, and the texts agree with every acceptance criterion of `US-0008`.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Review

- [x] Independent review verdict: `PASS` (round 1; no blocking findings. The rule on deleted test cases was added to `TASK-0277`, `TASK-0279`, and `TASK-0280`).
