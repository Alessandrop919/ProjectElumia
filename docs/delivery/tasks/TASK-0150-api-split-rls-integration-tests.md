# TASK-0150: API: Split `test_rls_integration.py` by Domain

- **ID:** `TASK-0150`
- **Tracking Issue:** `#230`
- **Parent User Story:** `N/A (direct user request)`
- **Status:** `Ready` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/api`
- **Dependencies:** `none`
- **Size estimate:** `4 files / ~15 lines`

## Technical Objective

`apps/api/tests/test_rls_integration.py` has 5,329 lines; one implementer reopened it 10 times (85k characters). Move its tests into domain modules **without changing any test body or assertion**. Also fix two lines of `apps/api/AGENTS.md`: its regeneration step only runs `build`, which leaves `src/generated/` stale, and nothing states that `ruff format` is not a repository check (agents run `ruff format --check`, which no rule requires and which fails on 18 existing files).

## File Scope

- **Files to read before starting:** `apps/api/tests/test_rls_integration.py` (read by section, not as a whole), `apps/api/tests/README.md`, `apps/api/tests/conftest.py`
- **Files to create / modify:**
  - Split: `apps/api/tests/test_rls_integration.py`
  - Create: `apps/api/tests/rls_helpers.py` and `test_rls_integration_{workouts,templates,health,nutrition,insights}.py`
  - Update imports only: `test_activity_history.py`, `test_health_archive_import.py`, `test_health_consent.py`, `test_health_import.py`, `test_observatory_router.py`
  - Update references: `apps/api/tests/README.md`, `apps/api/README.md`, `apps/api/AGENTS.md`, `README.md` (line 68)
- **Files NOT to touch:** `apps/api/src/**`, `.github/workflows/ci.yml` and `supabase/README.md` (their text stays true because `test_rls_integration.py` remains)

## Execution Plan

1. Record the baseline with local Supabase running: collected test names and the `uv run pytest -rs` totals.
2. Move helpers and fixtures used by more than one module (including `_TemplatesApi`, `templates_api`, `_set_rls_context`) to `rls_helpers.py`. Keep the original file for the shared role, profile, pool, and avatar tests (lines 50-687 at `f07d5ec`).
3. Move the rest by domain: exercises and workouts (from line 708), templates and session origin (from 2154), health archive (from 3514), nutrition (from 3944), exercise insights and weekly briefing (from 4717). Each module keeps the `skipif` marker.
4. Update the five importing modules and the four references. In `apps/api/AGENTS.md` use `test_rls_integration*.py` and add one line: `ruff format` is not a repository check; do not run it or report it. In its regeneration step 2, add `pnpm --filter @elumia/api-client run generate` before `run build`.
5. Compare the collected test names and totals with the baseline.

## Verification and Test Plan

- **Commands to run:** `uv run ruff check`, `uv run pytest -rs`, `uv run python scripts/export_openapi.py --check` (from `apps/api/`), `node scripts/verify-governance.mjs`.
- **Expected verification outcomes:** the same set of test function names and the same pass count as the baseline, with zero RLS skips; no test collected twice through imports. If local Supabase is unavailable, stop: a skipped suite cannot prove this change.

## Security and Data Impact

- **Data / Auth / Storage:** no production change. These tests guard RLS, so a lost test is the main risk; review at `Deep`. Never run `supabase db reset` without user consent.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** a silently dropped test or fixture; covered by the name comparison.
- **Rollback strategy:** revert the commit.

## Review

- [ ] Independent review verdict: `[PASS | BLOCKED — summary of resolved findings]`.
