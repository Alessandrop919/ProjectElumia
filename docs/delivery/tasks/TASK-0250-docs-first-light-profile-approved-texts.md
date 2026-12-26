# TASK-0250: Docs: apply the approved US-0034 text changes

- **ID:** `TASK-0250`
- **Tracking Issue:** `#373`
- **Parent User Story:** `US-0034` (`#372`)
- **Status:** `In Review`
- **Area / Workspace:** `docs`
- **Dependencies:** `none`
- **Size estimate:** `5 files / ~50 lines`
- **Planned PR:** 1/3, into `feat/frontend-overhaul`

## Technical Objective

Apply the approved text changes: the `Select field` row in the design system, the story entry in the product brief, and the partial supersession notes for the `Profile` screen.

## File Scope

- **Files to read before starting:** `docs/designs/DESIGN_SYSTEM.md` Section 7, `docs/product/PRODUCT_BRIEF.md` list of stories
- **Files to create / modify:** `docs/designs/DESIGN_SYSTEM.md`, `docs/product/PRODUCT_BRIEF.md`, `docs/requirements/user-stories/US-0001-auth-onboarding-profile.md`, `docs/requirements/user-stories/US-0002-app-shell-avatar-theme.md`, `docs/designs/features/v1-1-app-shell-avatar-theme.md`
- **Files NOT to touch:** application code, requirement text of existing documents

## Execution Plan

1. Add the `Select field` row after `Text field`.
2. List `US-0034` after `US-0033`.
3. Add the three partial supersession notes.

## Verification and Test Plan

- **Commands to run:** `node scripts/verify-governance.mjs`
- **Expected verification outcomes:** Links resolve and the texts match the approved changes.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Review

- [x] Independent review verdict: PASS (one Should fix on the read lists of TASK-0251, 0254, 0257, 0260, and 0261, fixed).
