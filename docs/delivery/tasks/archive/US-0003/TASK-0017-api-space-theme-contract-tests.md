# TASK-0017: Update FastAPI Profile Contract (`dark_theme`, `light_theme`) and Pytest/RLS Tests

- **ID:** `TASK-0017`
- **Tracking Issue:** `#26`
- **Parent User Story:** `US-0003` (`#24`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/api`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `TASK-0016`

## Technical Objective

Update FastAPI Pydantic schemas, `/v1/me` and `PUT /v1/me/profile` SQL queries, and `pytest` unit + PostgreSQL RLS integration tests to replace `accent_color` with `dark_theme` (`umbra` default) and `light_theme` (`aphelion` default).

## File Scope

- **Files to read before starting:** `AGENTS.md`, `apps/api/README.md`, `apps/api/src/api/README.md`, `apps/api/tests/README.md`, `apps/api/src/api/schemas/profile.py`, `apps/api/src/api/routers/me.py`, `apps/api/tests/test_me_endpoints.py`, `apps/api/tests/test_rls_integration.py`, `docs/designs/DESIGN_SYSTEM.md`
- **Files to create / modify:**
  - Modify `apps/api/src/api/schemas/profile.py`
  - Modify `apps/api/src/api/routers/me.py`
  - Modify `apps/api/tests/test_me_endpoints.py`
  - Modify `apps/api/tests/test_rls_integration.py`
- **Files NOT to touch:** `supabase/**`, `packages/api-client/**`, `apps/mobile/**`, `apps/api/pyproject.toml`, `apps/api/uv.lock`

## Execution Plan

1. In `apps/api/src/api/schemas/profile.py`:
   - Replace `AccentColor` with `DarkTheme = Literal["umbra", "betelgeuse", "cassiopeia", "europa", "kepler"]` and `LightTheme = Literal["aphelion", "solstice", "lyra", "aurora", "ares"]`.
   - Replace `accent_color` with `dark_theme` and `light_theme` in `ProfileResponse`, `ProfileUpsertRequest`, and `_OPTIONAL_NON_NULL_FIELDS` (preserving `extra="forbid"` and explicit-null rejection with `422`).
2. In `apps/api/src/api/routers/me.py`:
   - Update `_SELECT_PROFILE_SQL`, `_UPSERT_PROFILE_SQL` (`COALESCE(%s, 'umbra')` and `COALESCE(%s, 'aphelion')` on `INSERT`; `COALESCE(%s, app.profiles.dark_theme)` and `COALESCE(%s, app.profiles.light_theme)` on `DO UPDATE`), and `_row_to_profile`.
3. Update `apps/api/tests/test_me_endpoints.py` and `apps/api/tests/test_rls_integration.py` to verify default values (`system`, `umbra`, `aphelion`), valid updates, `422` on invalid/null/legacy `accent_color` payloads, PostgreSQL `CHECK` enforcement, and RLS isolation.
4. Run `uv run pytest` and `uv run ruff check` inside `apps/api/`.

## Verification and Test Plan

- **Commands to run:** `uv run pytest` and `uv run ruff check` inside `apps/api/`.
- **Expected verification outcomes:** All unit tests and (when local Supabase is running) PostgreSQL RLS/`CHECK` integration tests pass with zero ruff errors; `US-0003` AC-2 backend contract verified.

## Security and Data Impact

- **Data / Auth / Storage:** Strict Pydantic Literal validation + `extra="forbid"` at API boundary; preserves `ES256` JWKS verification, `elumia_api` RLS scoping, and DiceBear `9.x` URL allowlist.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Breaking API contract change removing `accent_color` (coordinated with `TASK-0016` and `TASK-0018`).
- **Rollback strategy:** `git checkout -- apps/api/` prior to commit.

## Operational Checklist (DoR / DoD)

- `[x]` Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start.
- `[x]` Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- `[x]` Independent review completed: `PASS` (isolated Deep/`pro` review; zero blocking findings).
- `[x]` Explicit human approval obtained where required by [AGENTS.md](../../../../../AGENTS.md).
