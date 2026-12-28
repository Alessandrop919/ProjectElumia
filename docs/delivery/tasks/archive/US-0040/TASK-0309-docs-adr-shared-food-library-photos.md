# TASK-0309: Docs: ADR-0005 for the shared food library and photos

- **ID:** `TASK-0309`
- **Tracking Issue:** `#458`
- **Parent User Story:** `US-0040` (`#444`)
- **Status:** `Done`
- **Area / Workspace:** `docs`
- **Dependencies:** `none`
- **Size estimate:** `5 files / ~200 lines`
- **Planned PR:** 1/4

## Technical Objective

Write `ADR-0005` as `Proposed`: shared library, personal list, who may write, refresh, and photo loading. It amends the parts of `ADR-0004` that exclude shared tables and direct contact with Open Food Facts.

Story: [US-0040](../../../../requirements/user-stories/US-0040-shared-food-library-photos.md).

## File Scope

- **Files to read before starting:** `docs/architecture/adr/ADR-0004-open-food-facts-proxy-in-process-cache-snapshots.md` Decision and Consequences; `docs/templates/ADR_TEMPLATE.md`; `supabase/AGENTS.md` checklist items 2, 3, 6; `docs/designs/features/us-0020-nutrition-core.md` (schema section)
- **Files to create / modify:** `docs/architecture/adr/ADR-0005-shared-food-library-photos.md` (new), `docs/architecture/adr/ADR-0004-open-food-facts-proxy-in-process-cache-snapshots.md`, `docs/designs/features/us-0020-nutrition-core.md`, `docs/product/PRODUCT_BRIEF.md`, `docs/INDEX.md`
- **Files NOT to touch:** any code; any document not listed

## Execution Plan

1. Specify both tables with exact columns, checks, keys, indexes, grants, and policies. Explain how reading a shared table fits the rule against `USING (true)`.
2. Decide how the API writes the library while `authenticated` cannot, such as one narrow `SECURITY DEFINER` function, and why client values cannot reach it.
3. Decide when the server downloads a logged food, so no HTTP request runs while a database connection is held.
4. Decide photo rules: allowed host, no copy, credit, and the user address that the image server sees.
5. Mark what changes in `ADR-0004` and `us-0020`, and add the ADR to `docs/INDEX.md` and Section 7 of the brief. Stop for the user's approval.

## Verification and Test Plan

- **Commands to run:** `node scripts/verify-governance.mjs`
- **Expected verification outcomes:** `node scripts/verify-governance.mjs` passes. The user accepts the ADR and the exact schema before `TASK-0310` starts.

## Security and Data Impact

- **Data / Auth / Storage:** none
- **Dependencies introduced:** `none`

## Review

- [x] Independent review verdict: `PASS` (Round 2; Round 1 `Must fix` #1 on `food_library_image_url_check` query-string exclusion and `Nice to have` #2 on canonical `12 <-> 13` freshness matching resolved and re-verified)
