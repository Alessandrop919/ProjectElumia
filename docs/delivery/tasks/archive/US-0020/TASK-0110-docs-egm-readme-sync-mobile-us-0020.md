# TASK-0110: Docs: EGM README Contract Sync for Mobile & Governance Check (US-0020)

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0110`
- **Tracking Issue:** `#164`
- **Parent User Story:** `US-0020` (`#144`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `docs`
- **Dependencies:** `TASK-0106`, `TASK-0108`, `TASK-0109`
- **Size estimate:** `2 files / ~80 lines`

## Technical Objective

Synchronize `apps/mobile/README.md` with the implemented `US-0020` `Nutrition` Precision Dock tab, `Home` `SEC.01 // DAILY NUTRITION` card, `(app)/nutrition/*` routes, `src/features/nutrition/*` components, `expo-camera` camera-only plugin invariant (`recordAudioAndroid: false`), and verify `docs/INDEX.md` and `node scripts/verify-governance.mjs` (`AC-12`).

## File Scope

- **Files to read before starting:**
  - [apps/mobile/README.md](../../../../../apps/mobile/README.md)
  - [docs/INDEX.md](../../../../INDEX.md)
  - [us-0020-nutrition-core.md](../../../../designs/features/us-0020-nutrition-core.md) — Section 4 (lines 594–673)
- **Files to create / modify:**
  - Modify `apps/mobile/README.md`
  - Modify `docs/INDEX.md` *(only if any new permanent contract doc was added)*
- **Files NOT to touch:** `docs/product/**`, `docs/requirements/**`, `docs/designs/**`, `docs/architecture/**`, source code.

## Execution Plan

1. Update `apps/mobile/README.md` (`Interface`, `Invariants`, `Side Effects`, `Verification`) to document the 4-tab Precision Dock, `Home` card order (`SEC.01`..`SEC.03`), `(app)/nutrition/*` stack, `src/features/nutrition/*`, and `expo-camera` (`recordAudioAndroid: false`) + Web manual `EAN`/`UPC` parity.
2. Verify `docs/INDEX.md` covers every permanent document and tracked `README.md`.
3. Run `node scripts/verify-governance.mjs` and confirm zero violations.

## Verification and Test Plan

- **Commands to run:**
  - `node scripts/verify-governance.mjs`
- **Expected verification outcomes:** `verify-governance: OK`; `apps/mobile/README.md` and `docs/INDEX.md` match verified workspace state with zero broken links.

## Security and Data Impact

- **Data / Auth / Storage:** `none` (documentation contract only).
- **Dependencies introduced:** `none`

## Review

- [x] Independent review verdict: `PASS` (no blocking findings).
