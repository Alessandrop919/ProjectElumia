# TASK-0137: Docs: Root and Mobile README Contracts, Latency Record, and Final Walkthrough (US-0028)

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0137`
- **Tracking Issue:** `#208`
- **Parent User Story:** `US-0028` (`#188`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `docs`
- **Dependencies:** `TASK-0126`, `TASK-0131`, `TASK-0132`, `TASK-0135`, `TASK-0136`
- **Size estimate:** `4 files / ~50 lines`

## Technical Objective

Update the root, `apps/`, and mobile READMEs, record the measured p95 in design Section 1.2, and close the story with the full verification and CUJs 1–5 (`AC-12`, `AC-13`).

## File Scope

- **Files to read before starting:**
  - [us-0028-weekly-observatory-briefing.md](../../../../designs/features/us-0028-weekly-observatory-briefing.md) — CUJs (lines 89–97), Section 1.2 (lines 147–162), and *Verification* (lines 507–523)
  - `docs/delivery/tasks/TASK-0126-api-weekly-briefing-isolation-latency.md` — `Review` (measured p95)
  - `apps/mobile/src/features/observatory/WeeklyBriefingView.tsx`
- **Files to create / modify:**
  - Modify `README.md`
  - Modify `apps/README.md`
  - Modify `apps/mobile/README.md` (including the old `(app)/home.tsx` path)
  - Modify `docs/designs/features/us-0028-weekly-observatory-briefing.md`: measured p95 in Section 1.2 only
- **Files NOT to touch:** every other part of the design, `docs/product/**`, `docs/requirements/**`, source code, and the READMEs of `TASK-0136`.

## Execution Plan

1. Update the three READMEs where the contract changed.
2. Add the p95, date, and conditions from `TASK-0126` to Section 1.2.
3. Run the commands of the design's *Verification*; ask the user before `supabase db reset`.
4. Walk through CUJs 1–5 on Web and one native build, in a dark and a light theme, in metric and imperial units; report anything not run.

## Verification and Test Plan

- **Commands to run:** all commands in the design's *Verification* section (lines 507–523).
- **Expected verification outcomes:**
  - All suites pass, with skipped tests reported; the OpenAPI check shows no drift.
  - CUJs 1–5 behave as described on both platforms, or the missing platform is reported.
  - The design diff contains only the measurement.

## Security and Data Impact

- **Data / Auth / Storage:** `none`; record no health value. The user approved the edit to design Section 1.2 on 2026-12-24.
- **Dependencies introduced:** `none`

## Review

- [x] Independent review verdict: `PASS` (no blocking findings; 2 wording nits applied).
- **Verification (2026-12-24):** all design commands passed except `supabase db reset` (not run, needs approval); pytest 921 passed; jest 403 passed. CUJs 1-5 checked on Web against the local API (light and dark theme; metric and imperial). Native build **not run**.
