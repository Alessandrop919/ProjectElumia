# TASK-0011: FastAPI DiceBear `9.x` Allowlist, Appearance Profile Contract, and Pytest/RLS Tests

- **ID:** `TASK-0011`
- **Tracking Issue:** `#17`
- **Parent User Story:** [US-0002](../../../../requirements/user-stories/US-0002-app-shell-avatar-theme.md) (`#15`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/api`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** [TASK-0010](TASK-0010-supabase-profiles-avatar-theme-migration.md) (`#16`)

## Technical Objective

Implement Wave 2 of [v1-1-app-shell-avatar-theme.md](../../../../designs/features/v1-1-app-shell-avatar-theme.md): extend FastAPI's `/v1/me` and `PUT /v1/me/profile` Pydantic schemas and `psycopg` SQL queries with `avatar_url`, `theme_mode`, and `accent_color`, enforce strict server-side DiceBear `9.x` PNG URL validation and canonical reconstruction against the 6-style whitelist (with automatic onboarding assignment on `INSERT` and `COALESCE` preservation on partial `UPDATE`), and verify full unit + live PostgreSQL RLS / `CHECK` / backfill behavior via `pytest`.

## File Scope

- **Files to read before starting:**
  - [AGENTS.md](../../../../../AGENTS.md)
  - `apps/api/README.md`, `apps/api/src/api/README.md`, `apps/api/tests/README.md`
  - [v1-1-app-shell-avatar-theme.md](../../../../designs/features/v1-1-app-shell-avatar-theme.md) (Backend API Layer + Wave 2)
  - [US-0002-app-shell-avatar-theme.md](../../../../requirements/user-stories/US-0002-app-shell-avatar-theme.md) (`AC-3`, `AC-4`, `AC-5`, `AC-6`)
  - `supabase/migrations/20261213000001_add_profile_avatar_and_theme.sql`
  - `apps/api/src/api/schemas/profile.py`
  - `apps/api/src/api/routers/me.py`
  - `apps/api/tests/test_me_endpoints.py`
  - `apps/api/tests/test_rls_integration.py`
- **Files to create / modify:**
  - `apps/api/src/api/schemas/profile.py` (modify)
  - `apps/api/src/api/routers/me.py` (modify)
  - `apps/api/tests/test_me_endpoints.py` (modify)
  - `apps/api/tests/test_rls_integration.py` (modify)
- **Files NOT to touch:**
  - `apps/api/pyproject.toml`, `apps/api/uv.lock`, `apps/api/src/api/auth/**`, `apps/api/src/api/db/**`, `apps/api/src/api/main.py`, `packages/api-client/**` (owned by `TASK-0012`), `apps/mobile/**`, `supabase/**`, `docs/product/**`, `docs/requirements/**`, `docs/designs/**`, `docs/architecture/**`.

## Execution Plan

1. **Extend `apps/api/src/api/schemas/profile.py`:**
   - Define `ThemeMode = Literal["system", "light", "dark"]`, `AccentColor = Literal["indigo", "emerald", "ocean", "amber", "rose", "violet"]`, `DiceBearStyle = Literal["bottts-neutral", "lorelei", "pixel-art", "thumbs", "shapes", "identicon"]`, `APPROVED_DICEBEAR_STYLES`, `DEFAULT_AVATAR_STYLE = "bottts-neutral"`, `generate_avatar_seed()` (`secrets.token_hex(8)`), `build_dicebear_avatar_url(style, seed)`, and `validate_and_normalize_dicebear_url(raw_url)`.
   - In `validate_and_normalize_dicebear_url(raw_url)`: trim outer whitespace; reject length `> 200`, `"#" in value`, or ASCII control/whitespace characters; parse via `urllib.parse.urlsplit` requiring `scheme == "https"`, `netloc == "api.dicebear.com"` (`username is None`, `password is None`, `port is None`), `fragment == ""`, and `path` matching `^/9\.x/([a-z0-9-]+)/png$` with `<style>` in `APPROVED_DICEBEAR_STYLES`; parse `query` via `urllib.parse.parse_qs(..., keep_blank_values=True, strict_parsing=True)` allowing only keys `{"seed"}` or `{"seed", "size"}` where `len(qs["seed"]) == 1` matches `^[A-Za-z0-9_-]{1,64}$` and optional `qs["size"] == ["128"]`; return the reconstructed canonical string `build_dicebear_avatar_url(validated_style, validated_seed)`.
   - Add `avatar_url: str`, `theme_mode: ThemeMode`, and `accent_color: AccentColor` to `ProfileResponse`.
   - Add optional `avatar_url: str | None = Field(default=None, min_length=1, max_length=200)`, `theme_mode: ThemeMode | None = None`, and `accent_color: AccentColor | None = None` to `ProfileUpsertRequest` (`extra="forbid"`), and include `"avatar_url"`, `"theme_mode"`, and `"accent_color"` in `_OPTIONAL_NON_NULL_FIELDS` so explicit `null` raises `422 validation_error`.
2. **Update `apps/api/src/api/routers/me.py`:**
   - Extend `_SELECT_PROFILE_SQL`, `_UPSERT_PROFILE_SQL`, and `_row_to_profile` with `avatar_url`, `theme_mode`, and `accent_color`.
   - In `upsert_my_profile`, compute `insert_avatar_url = payload.avatar_url if payload.avatar_url is not None else build_dicebear_avatar_url(DEFAULT_AVATAR_STYLE, generate_avatar_seed())` for the `INSERT` value parameter while passing `payload.avatar_url` to `ON CONFLICT (id) DO UPDATE SET avatar_url = COALESCE(%s, app.profiles.avatar_url)`, alongside `COALESCE(%s, 'system')` / `COALESCE(%s, app.profiles.theme_mode)` and `COALESCE(%s, 'indigo')` / `COALESCE(%s, app.profiles.accent_color)`.
3. **Update unit tests in `apps/api/tests/test_me_endpoints.py`:**
   - Extend `_StoredProfile` and `_FakeCursor` for the 9-column projection and 15-parameter upsert.
   - Verify onboarding creation assigns a valid `bottts-neutral` PNG `avatar_url`, `theme_mode == "system"`, and `accent_color == "indigo"`.
   - Verify updating `avatar_url` (with or without `&size=128` canonicalized to `&size=128`), `theme_mode`, and `accent_color`, and verify partial updates omitting them preserve existing values.
   - Parametrize `422 validation_error` tests covering `http://`, external domains, userinfo/port tricks, `/svg`, `/8.x/`, unapproved styles (e.g., `adventurer`), unexpected query params, invalid seeds, trailing `#`, invalid `theme_mode` / `accent_color`, and explicit `None` for `avatar_url` / `theme_mode` / `accent_color`.
4. **Update RLS integration tests in `apps/api/tests/test_rls_integration.py`:**
   - Verify persisted defaults and updates for `avatar_url`, `theme_mode`, and `accent_color` through FastAPI + `psycopg_pool`.
   - Verify PostgreSQL `CHECK` constraints reject direct invalid `avatar_url`, `theme_mode`, and `accent_color` writes (`psycopg.errors.CheckViolation`).
   - Verify deterministic SQL SHA-256 backfill formula produces a valid canonical URL accepted by `profiles_avatar_url_dicebear_check` while `DISABLE`/`ENABLE TRIGGER set_app_profiles_updated_at` preserves historical `updated_at`.
   - Verify cross-user `FORCE ROW LEVEL SECURITY` isolation across all columns including `avatar_url`, `theme_mode`, and `accent_color`.

## Verification and Test Plan

- **Commands to run (inside `apps/api/`):**
  - `uv run ruff check`
  - `uv run ruff format --check`
  - `uv run pytest -rs`
- **Expected verification outcomes:**
  - `ruff check` and `ruff format --check` pass with zero warnings/errors.
  - All unit and PostgreSQL RLS integration tests in `pytest` pass (if local Supabase is stopped, report skipped RLS tests truthfully per [AGENTS.md](../../../../../AGENTS.md)), and deterministic `export_openapi.py` subprocess test continues to pass with zero env vars.
  - Covers `US-0002` `AC-3`, `AC-4`, `AC-5`, and `AC-6` backend contracts and RLS isolation.

## Security and Data Impact

- **Data / Auth / Storage:** Enforces strict server-side URL allowlisting and taint-free canonical string reconstruction for DiceBear `9.x` PNG URLs (preventing arbitrary external URLs, `http:`, `javascript:`, `data:`, remote SVGs, and PII in seeds), preserves `extra="forbid"` and explicit-`null` `422` validation, makes zero outbound HTTP requests from FastAPI, and executes all queries under `elumia_api` + `SET LOCAL ROLE authenticated`.
- **Dependencies introduced:** `none` (uses Python 3.13 standard library `secrets` and `urllib.parse`).

## Risks and Rollback

- **Known risks:** Parameter ordering mismatch in `_UPSERT_PROFILE_SQL` (15 positional `%s` placeholders) or `_FakeCursor` tuple unpacking in unit tests; verify positional indices carefully in both unit and live PostgreSQL integration tests.
- **Rollback strategy:** `git checkout -- apps/api/src/api/schemas/profile.py apps/api/src/api/routers/me.py apps/api/tests/test_me_endpoints.py apps/api/tests/test_rls_integration.py`.

## Operational Checklist (DoR / DoD)

- `[x]` Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start.
- `[x]` Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion (pending final Human Gate: commit / push / PR).
- `[x]` Independent review completed: `APPROVED` (2026-12-13, isolated Deep-tier `pro` reviewer; 0 blocking findings; non-blocking notes: `_UPSERT_PROFILE_SQL` uses 14 positional `%s` placeholders matching the design doc because `display_name = EXCLUDED.display_name`; pre-existing blank-line formatting drift in `apps/api/tests/conftest.py` left untouched outside task scope).
- `[x]` Explicit human approval obtained where required by [AGENTS.md](../../../../../AGENTS.md) (`2026-12-13`).
