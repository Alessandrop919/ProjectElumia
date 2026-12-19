# TASK-0088: API: De-monolithize `apps/api` EGM `README.md` Contracts (-65% Subagent Token Load)

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0088`
- **Tracking Issue:** `#130`
- **Parent User Story:** `N/A (direct user request)`
- **Status:** `In Review` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/api`
- **Dependencies:** `TASK-0057`
- **Size estimate:** `4 files / ~180 lines`

## Technical Objective

Reduce the mandatory pre-edit context load of `apps/api` EGM `README.md` contracts by ~60–65% (especially `apps/api/src/api/README.md`, currently ~17 KB / ~4,460 tokens) while keeping every verified architectural boundary, security/RLS invariant, side effect, and verification command truthful after `TASK-0057` (`US-0019` contract sync) completes (multi-harness audit, `2026-12-19`):

1. **`apps/api/src/api/README.md` (target <= ~5.5 KB / ~1,450 tokens):**
   - Keep the canonical EGM sections (`Overview`, `Interface`, `Invariants`, `Side Effects`, `Verification`).
   - In `Interface`, list each module (`main.py`, `config.py`, `auth/*`, `db/session.py`, `routers/*`, `health/*`, `schemas/*`) with its exported entrypoints, route prefixes, and responsibility in **1 concise line per module** — stop duplicating field-by-field Pydantic constraints (`1–80 chars`, enum literals, query defaults) and HTTP response model names that are self-documented in the typed Python source and `packages/api-client/openapi.json`.
   - In `Invariants`, preserve **100% of non-obvious behavioral and security invariants** (Auth-before-DB checkout, strict `ES256` & claim verification, transaction-scoped `SET LOCAL ROLE authenticated` claim reset, local DiceBear `9.x` URL reconstruction without outbound fetches, read-time PR & suggested-weight derivation, consent-gated bounded value-free health import errors, idempotent non-downgrading upserts, per-user `pg_advisory_xact_lock` serialization between import and delete-all, credential header redaction in logs).
2. **`apps/api/README.md`, `apps/api/src/README.md`, and `apps/api/tests/README.md`:**
   - Remove repetitive story-by-story historical narratives (`US-0004`, `US-0005`, `US-0014`, `US-0019`) from `Overview` paragraphs, and compress `apps/api/tests/README.md` `Interface` to one concise line per test module while keeping the critical in-memory vs `_requires_local_supabase` (`-rs`) skip truthfulness invariants intact.

## File Scope

- **Files to read before starting:** `apps/api/README.md`, `apps/api/src/README.md`, `apps/api/src/api/README.md`, `apps/api/tests/README.md`
- **Files to create / modify:**
  - Modify `apps/api/README.md`
  - Modify `apps/api/src/README.md`
  - Modify `apps/api/src/api/README.md`
  - Modify `apps/api/tests/README.md`
- **Files NOT to touch:** Python source/test files under `apps/api/`, `apps/api/AGENTS.md`

## Execution Plan

1. Wait until `TASK-0057` (`#90`) is `Done` / merged so `US-0019` modules and invariants are already present, then transition this task to `Ready`.
2. Audit every security, concurrency, RLS, and behavioral invariant across the 4 `README.md` files before editing.
3. Compress `Interface` and `Overview` sections per objective items 1–2 while retaining every non-obvious invariant, side effect, and verification command.
4. Verify relative links and confirm aggregate byte size across the 4 files drops by >= 55%.

## Verification and Test Plan

- **Commands to run:** check all relative links and `[file:symbol]` references in the 4 edited `README.md` files against `apps/api/src/` and `apps/api/tests/`; measure byte sizes before/after.
- **Expected verification outcomes:** `apps/api/src/api/README.md` is <= ~6,000 bytes; every module in `apps/api/src/api/` and `apps/api/tests/` is accurately mapped; zero security, RLS, locking, or test-skip invariants are lost; all links resolve.

## Security and Data Impact

- **Data / Auth / Storage:** none; preserves all documented auth, JWKS, RLS, advisory-lock, and PII/error-sanitization invariants.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** running before `TASK-0057` would cause merge conflicts on `apps/api/*README.md` — mitigated by starting in `Draft` with `Dependencies: TASK-0057`.
- **Rollback strategy:** revert the 4 `README.md` files.

## Review

- [x] Independent review verdict: `PASS — isolated review verified all 4 apps/api README.md contracts (aggregate 33,099 -> 13,134 bytes, -60.3%; src/api/README.md 20,646 -> 5,778 bytes), canonical EGM sections, 100% module/invariant coverage, zero broken links/references, and ruff/pytest/openapi checks; 0 findings.`
