# TASK-0023: FastAPI Typed Errors, CORS Update, `/v1/exercises` CRUD & Exercise RLS Tests

- **ID:** `TASK-0023`
- **Tracking Issue:** `#36`
- **Parent User Story:** `US-0004` (`#34`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/api`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `TASK-0022`

## Technical Objective

Add canonical `403`/`404`/`409` exception types, enable `POST` and `DELETE` in `CORSMiddleware`, implement `/v1/exercises` CRUD endpoints (`listExercises`, `createExercise`, `updateExercise`, `deleteExercise`) under `ES256` JWT + `SET LOCAL ROLE authenticated` RLS transactions, and verify both API unit tests and PostgreSQL `app.exercises` `FORCE RLS` integration tests (`US-0004` AC-1, AC-2, AC-5 CORS).

## File Scope

- **Files to read before starting:** `apps/api/AGENTS.md`, `apps/api/README.md`, `apps/api/src/api/README.md`, `apps/api/src/api/main.py`, `apps/api/src/api/schemas/errors.py`, `apps/api/src/api/routers/me.py`, `apps/api/tests/conftest.py`, `apps/api/tests/test_rls_integration.py`, `docs/designs/features/us-0004-workouts-core.md` (Section 2.1–2.3)
- **Files to create / modify:**
  - Modify `apps/api/src/api/schemas/errors.py` (add `ForbiddenError`, `NotFoundError`, `ConflictError`)
  - Create `apps/api/src/api/schemas/exercises.py`
  - Create `apps/api/src/api/routers/exercises.py`
  - Modify `apps/api/src/api/main.py` (update `CORSMiddleware` `allow_methods` to `["GET", "POST", "PUT", "DELETE", "OPTIONS"]`, register error handlers if needed, include `exercises.router`)
  - Create `apps/api/tests/test_exercises.py`
  - Modify `apps/api/tests/test_rls_integration.py` (add `app.exercises` `FORCE RLS` + global read-only + cross-user isolation integration tests)
- **Files NOT to touch:** `supabase/migrations/**`, `packages/api-client/**`, `apps/mobile/**`, `apps/api/src/api/routers/workouts.py`, `apps/api/src/api/schemas/workouts.py`

## Execution Plan

1. Add `ForbiddenError` (`403`, `code="forbidden"`), `NotFoundError` (`404`, `code="not_found"`), and `ConflictError` (`409`, `code="conflict"`) in `apps/api/src/api/schemas/errors.py` matching the canonical `ErrorResponse` envelope.
2. Create `apps/api/src/api/schemas/exercises.py` with `extra="forbid"` request schemas (`ExerciseWriteRequest`) and `ExerciseResponse` (including `slug: str | None`, `is_custom: bool`, and `is_in_use: bool`) matching Section 2.3 of [us-0004-workouts-core.md](../../../../designs/features/us-0004-workouts-core.md).
3. Create `apps/api/src/api/routers/exercises.py` implementing `GET /v1/exercises` (with `modality`, `muscle_group`, `scope=all|catalog|custom`, case-insensitive `search` filters, and `is_in_use` derived via `EXISTS (SELECT 1 FROM app.workout_sets WHERE exercise_id = e.id)` under RLS), `POST /v1/exercises`, `PUT /v1/exercises/{exercise_id}`, and `DELETE /v1/exercises/{exercise_id}` with deterministic `403` (mutating/deleting global catalog), `404` (missing/other user), and `409` (duplicate custom name `23505`, changing `modality` on a custom exercise referenced by existing sets while still allowing `name`/`muscle_group`/`equipment` edits, or deleting an exercise referenced by sets `23503`) handling.
4. Update `apps/api/src/api/main.py` (`CORSMiddleware` methods + `exercises.router`) while keeping `api.main:app` import lazy for zero-env OpenAPI export.
5. Add targeted tests in `apps/api/tests/test_exercises.py` (filters, `is_in_use` true/false flag, `extra="forbid"` `422`, boundary name lengths, `403`/`404`/`409` envelopes including `409` on changing `modality` of an in-use custom exercise while allowing metadata edits) and extend `apps/api/tests/test_rls_integration.py` to assert `app.exercises` global read-only immutability, User A/B custom isolation, and `elumia_api` fail-closed behavior.

## Verification and Test Plan

- **Commands to run (from `apps/api/`):** `uv run ruff check` and `uv run pytest -rs`
- **Expected verification outcomes:** Zero lint issues; all unit and local Supabase RLS integration tests pass (explicitly report if local Supabase is unreachable and skips occur). Covers `US-0004` AC-1 (exercises RLS), AC-2, and AC-5 (CORS).

## Security and Data Impact

- **Data / Auth / Storage:** Enforces `get_current_user` (`ES256` JWKS) before `get_authenticated_db` (`SET LOCAL ROLE authenticated`), strict Pydantic `extra="forbid"`, and parameterized SQL queries.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Distinguishing `403` (global catalog exercise) from `404` (missing or another user's custom exercise) requires checking existence under `SELECT` RLS (`user_id IS NULL` -> `403`; not visible -> `404`) without leaking other users' custom exercises.
- **Rollback strategy:** `git checkout -- apps/api/src/api/schemas/errors.py apps/api/src/api/main.py apps/api/tests/test_rls_integration.py` and delete new exercise files prior to commit.

## Operational Checklist (DoR / DoD)

- [x] Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start.
- [x] Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- [x] Independent review verdict: `PASS` (`Mandatory Deep` isolated review; zero blocking findings, 1 non-blocking `Nice to have` on `%00` search test case).
- **Closeout (2026-12-16):** verified against the Definition of Done on `a2b50cd` (PR #43 merged). `ruff check` clean, `pytest -rs` 158 passed, none skipped.
