# TASK-0362: Docs: describe the chosen dock

- **ID:** `TASK-0362`
- **Tracking Issue:** `#511`
- **Parent User Story:** `US-0045` (`#449`)
- **Status:** `Ready`
- **Area / Workspace:** `docs`
- **Dependencies:** `TASK-0361`
- **Size estimate:** `1 files / ~30 lines`
- **Planned PR:** 3/3

## Technical Objective

Update the dock rules of `DESIGN_SYSTEM.md` to the dock the user chose (AC-7).

Story: [US-0045](../../requirements/user-stories/US-0045-symbols-figures-dock.md).

## File Scope

- **Files to read before starting:** `docs/designs/DESIGN_SYSTEM.md` Sections 5, 6, 9.1, 9.2; `apps/mobile/src/ui/shell/Dock.tsx`
- **Files to create / modify:** `docs/designs/DESIGN_SYSTEM.md`
- **Files NOT to touch:** any code; any document not listed

## Execution Plan

1. Rewrite Section 9.1 for the chosen dock and correct the mentions of the light in the other sections.
2. Show the text to the user and wait for the approval.

## Verification and Test Plan

- **Commands to run:** `node scripts/verify-governance.mjs`
- **Expected verification outcomes:** `node scripts/verify-governance.mjs` passes. The text matches `Dock.tsx`, and the user approves it.

## Security and Data Impact

- **Data / Auth / Storage:** none
- **Dependencies introduced:** `none`

## Review

- [ ] Independent review verdict: `pending`
