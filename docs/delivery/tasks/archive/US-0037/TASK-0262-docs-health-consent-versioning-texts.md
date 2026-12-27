# TASK-0262: Docs: apply the approved US-0037 text changes

- **ID:** `TASK-0262`
- **Tracking Issue:** `#389`
- **Parent User Story:** `US-0037` (`#388`)
- **Status:** `Done`
- **Area / Workspace:** `docs`
- **Dependencies:** `none`
- **Size estimate:** `5 files / ~25 lines`
- **Planned PR:** 1/1, into `feat/frontend-overhaul`

## Technical Objective

Apply the approved texts: the amended Decision 4 of ADR-0003 with its new re-evaluation trigger, the `Consent` line of the product brief, and the partial supersession notes on `US-0014`, `US-0019`, and `US-0034`.

## File Scope

- **Files to read before starting:** [US-0037](../../../../requirements/user-stories/US-0037-health-consent-versioning.md) Context; `docs/architecture/adr/ADR-0003-health-data-archive-source-rules-consent-upload.md` Decision 4; `docs/product/PRODUCT_BRIEF.md` Section 3.7
- **Files to create / modify:** `docs/architecture/adr/ADR-0003-health-data-archive-source-rules-consent-upload.md`, `docs/product/PRODUCT_BRIEF.md`, `docs/requirements/user-stories/US-0014-samsung-health-export-import.md`, `docs/requirements/user-stories/US-0019-full-health-data-archive.md`, `docs/requirements/user-stories/US-0034-first-light-profile-integrations.md`
- **Files NOT to touch:** application code, other requirement text; the `docs/INDEX.md` rows were added with the story, outside this task

## Execution Plan

1. Replace ADR-0003 Decision 4 and add the trigger.
2. Replace the brief `Consent` line.
3. Add the three notes.

## Verification and Test Plan

- **Commands to run:** `node scripts/verify-governance.mjs`
- **Expected verification outcomes:** Links resolve and the texts match the approved changes.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Review

- [ ] Independent review verdict: `pending`.
