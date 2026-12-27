# TASK-0281: Docs: apply the approved US-0035 text changes

- **ID:** `TASK-0281`
- **Tracking Issue:** `#413`
- **Parent User Story:** `US-0035` (`#412`)
- **Status:** `Done`
- **Area / Workspace:** `docs`
- **Dependencies:** `none`
- **Size estimate:** `3 files / ~30 lines`
- **Planned PR:** 1/3, into `feat/frontend-overhaul`

## Technical Objective

Apply the approved texts for First Light access screens to the design system, the `US-0001` story, and its design.

## File Scope

- **Files to read before starting:** [US-0035](../../../../requirements/user-stories/US-0035-first-light-access-onboarding.md); [DESIGN_SYSTEM.md](../../../../designs/DESIGN_SYSTEM.md) Sections 1, 5, and 7
- **Files to create / modify:** `docs/designs/DESIGN_SYSTEM.md`, `docs/requirements/user-stories/US-0001-auth-onboarding-profile.md`, `docs/designs/features/v1-auth-onboarding-profile.md`
- **Files NOT to touch:** `apps/api/`, `supabase/`, application code

## Execution Plan

1. Design System: the decorative crescent exception (Section 1), the centered column (Section 5), and the `Form error` and `Text link` rows (Section 7).
2. Add a "Partially Superseded" note to the `US-0001` story and to its design.

## Verification and Test Plan

- **Commands to run:** `node scripts/verify-governance.mjs`
- **Expected verification outcomes:** Links resolve, and the texts agree with `US-0035`.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Review

- [x] Independent review verdict: `PASS` (no blocking findings).
