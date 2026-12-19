# TASK-0089: Mobile: De-monolithize `apps/mobile/README.md` Contract (-65% Subagent Token Load)

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0089`
- **Tracking Issue:** `#131`
- **Parent User Story:** `N/A (direct user request)`
- **Status:** `In Review` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0057`
- **Size estimate:** `1 file / ~140 lines`

## Technical Objective

Reduce the mandatory pre-edit context load of `apps/mobile/README.md` by ~60–65% (from ~14.9 KB / ~3,915 tokens to <= ~5.5 KB / ~1,450 tokens) after `TASK-0057` (`US-0019` contract sync) completes, eliminating multi-kilobyte single-line prose paragraphs while preserving 100% of verified architectural boundaries and behavioral invariants (multi-harness audit, `2026-12-19`):

1. **`Overview` & `Interface`:**
   - Replace the cumulative `US-0001`..`US-0019` historical sentence in `Overview` with a crisp 3-line summary of the cross-platform client and links to `ADR-0002`, `DESIGN_SYSTEM.md`, and `apps/mobile/AGENTS.md`.
   - Replace the 2,000+-byte run-on lines under `Source layout (src/)` (`src/app/`, `src/features/workouts/`, `src/features/health/`) with a clean, scannable 1-line-per-directory/entry module map (route groups + feature entrypoints), leaving internal helper signatures and state-shape enumerations to TypeScript types.
2. **`Invariants`, `Side Effects`, and `Verification`:**
   - Preserve **every non-obvious runtime, security, and UX invariant** in tight, scannable bullets: CNG (`ios/`/`android/`), strict route separation (`src/app/`), `ADR-0002` publishable-key-only & `401` local sign-out & `NetworkError` session preservation, `elumia.appearance.v2` separate storage (`SecureStore` 2048-byte ceiling + frame-0 hydration), Web CSP `img-src`, `kg`/`km` canonical unit round-tripping, unsaved-input Back confirmation, template target/placeholder semantics, health ZIP client-side chunking/resume/zero-PII-logging/native-cache-deletion/409 handling, read-only External Activities, zero ad-hoc hex colors, and `@elumia/api-client` `dist/` build prerequisite.

## File Scope

- **Files to read before starting:** `apps/mobile/README.md`, `apps/mobile/package.json`
- **Files to create / modify:**
  - Modify `apps/mobile/README.md`
- **Files NOT to touch:** `apps/mobile/AGENTS.md` (`TASK-0082`), TypeScript/TSX files under `apps/mobile/src/`

## Execution Plan

1. Wait until `TASK-0057` (`#90`) is `Done` / merged, then transition this task to `Ready`.
2. Checklist every invariant and side effect in `apps/mobile/README.md`.
3. Rewrite `Overview`, `Interface`, and `Invariants` into compact declarative bullets per objective items 1–2.
4. Verify all relative links and referenced paths under `apps/mobile/` exist on disk and confirm byte size is <= ~5,800 bytes.

## Verification and Test Plan

- **Commands to run:** verify every relative link and `src/...` path mentioned in `apps/mobile/README.md` exists on disk; check file size (`<= 5800` bytes).
- **Expected verification outcomes:** `apps/mobile/README.md` shrinks by >= 60%, remains 100% truthful to `apps/mobile/src/`, preserves every security/data/UX invariant, and has zero broken links.

## Security and Data Impact

- **Data / Auth / Storage:** none; preserves all session-storage, CSP, zero-health-logging, and native cache cleanup invariants.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** running concurrently with `TASK-0057` would conflict on `apps/mobile/README.md` — mitigated by starting in `Draft` with `Dependencies: TASK-0057`.
- **Rollback strategy:** revert `apps/mobile/README.md`.

## Review

- [x] Independent review verdict: `PASS — isolated review verified apps/mobile/README.md (15,218 -> 5,749 bytes, -62.2%), canonical EGM sections, 100% invariant preservation, and 5/5 links + 54/54 referenced paths on disk; 0 findings.`
