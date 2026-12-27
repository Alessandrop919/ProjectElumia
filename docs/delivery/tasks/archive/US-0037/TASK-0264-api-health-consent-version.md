# TASK-0264: API: require the current health consent version

- **ID:** `TASK-0264`
- **Tracking Issue:** `#391`
- **Parent User Story:** `US-0037` (`#388`)
- **Status:** `Done`
- **Area / Workspace:** `apps/api`
- **Dependencies:** `TASK-0263`
- **Size estimate:** `3 files / ~60 lines`
- **Planned PR:** 1/1, into `feat/frontend-overhaul`

## Technical Objective

`PUT /v1/health/consent` requires `{"version": 2}`; the consent check, the insert, and `consented_at` in the status use one `HEALTH_CONSENT_VERSION = 2` constant (AC-3 to AC-6, AC-8). Regenerate the client.

## File Scope

- **Files to read before starting:** `apps/api/AGENTS.md`; [US-0037](../../../../requirements/user-stories/US-0037-health-consent-versioning.md) Acceptance Criteria; `apps/api/src/api/routers/health.py` (consent SQL and its callers); `apps/api/src/api/schemas/health.py` (consent schemas); `packages/api-client/README.md`
- **Files to create / modify:** `apps/api/src/api/routers/health.py`, `apps/api/src/api/schemas/health.py`, `apps/api/src/api/README.md`; tests `apps/api/tests/test_health_consent.py`, `test_health_import.py`, `test_activity_history.py`, `test_health_archive_import.py`; regenerated `packages/api-client/openapi.json` and `src/generated/`, plus its README lists if they change
- **Files NOT to touch:** `supabase/`, `apps/mobile/`, parsers, excluded categories, the Weekly Briefing

## Execution Plan

1. Add the request schema with `version: Literal[2]` and the constant.
2. Filter the consent insert, reads, and checks on the version.
3. Update the tests: `422` for a missing body or another version with nothing stored, version 1 only gives `403` and a null `consented_at`.
4. Regenerate `@elumia/api-client` and update the README contract.

## Verification and Test Plan

- **Commands to run:** from `apps/api/`: `uv run pytest -rs`, `uv run ruff check`, `uv run python scripts/export_openapi.py --check`; the checks of `packages/api-client/README.md`
- **Expected verification outcomes:** All tests pass with no OpenAPI drift; the client builds.

## Security and Data Impact

- **Data / Auth / Storage:** input validation of the version; consent gate before parsing or writing; value-free errors unchanged.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** The mobile client sends no body until `TASK-0265`, so typecheck of `apps/mobile` may fail between the two tasks.
- **Rollback strategy:** Revert together with `TASK-0263`.

## Review

- [x] Independent review verdict: `PASS` (round 1; no findings).
