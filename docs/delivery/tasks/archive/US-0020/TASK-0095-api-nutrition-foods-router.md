# TASK-0095: API: Nutrition Foods Router (Custom Foods CRUD, OFF Search & Barcode Lookup)

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0095`
- **Tracking Issue:** `#149`
- **Parent User Story:** `US-0020` (`#144`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/api`
- **Dependencies:** `TASK-0091`, `TASK-0093`, `TASK-0094`
- **Size estimate:** `1 file / ~270 lines`

## Technical Objective

Implement `apps/api/src/api/routers/nutrition_foods.py` providing Custom Foods CRUD (`listCustomFoods`, `createCustomFood`, `updateCustomFood`, `deleteCustomFood`), Open Food Facts text search (`searchOpenFoodFacts` with zero DB checkout), and canonical barcode lookup (`lookupFoodByBarcode` short-circuiting on `app.custom_foods` and closing its DB transaction before any OFF HTTP call) (`AC-1`, `AC-4`, `AC-6`, `AC-7`).

## File Scope

- **Files to read before starting:**
  - [apps/api/AGENTS.md](../../../../../apps/api/AGENTS.md)
  - [us-0020-nutrition-core.md](../../../../designs/features/us-0020-nutrition-core.md) — Section 2.1 (`get_off_client`), 2.3 (`nutrition_foods.py` table), and 2.4 (lines 475–480, 526–531, 579–583)
  - [apps/api/src/api/routers/exercises.py](../../../../../apps/api/src/api/routers/exercises.py) *(existing router, advisory lock, and `409`/`404` mapping patterns)*
- **Files to create / modify:**
  - Create `apps/api/src/api/routers/nutrition_foods.py`
  - Create `apps/api/tests/test_nutrition_foods.py` *(test)*
- **Files NOT to touch:** `apps/api/src/api/main.py` (wired in `TASK-0098`), `apps/api/src/api/routers/nutrition_diary.py`, `apps/api/src/api/routers/saved_meals.py`, `supabase/**`.

## Execution Plan

1. Implement `get_off_client(request: Request) -> OpenFoodFactsClient` (raising `ExternalServiceUnavailableError` if absent) and Custom Foods CRUD endpoints under `/v1/nutrition/custom-foods` using `AuthenticatedDb`, `pg_advisory_xact_lock` (`'app.custom_foods:' || user_id`) capping at `500`, and `409 conflict` mapping on duplicate `(name, brand)` or canonical barcode.
2. Implement `GET /v1/nutrition/foods/search` (`get_current_user` + `get_off_client` only, zero `AuthenticatedDb`).
3. Implement `GET /v1/nutrition/foods/barcode/{barcode}` using `asynccontextmanager(get_authenticated_db)(request, user)` solely to query `app.custom_foods` with the canonical `12 <-> 13` expression matching `custom_foods_user_canonical_barcode_uq`, closing the DB context before invoking `off_client` on miss.
4. Add unit tests in `apps/api/tests/test_nutrition_foods.py` covering Custom Foods CRUD/cap/conflicts, zero-DB OFF search, barcode short-circuit during simulated OFF `503`, and `422`/`503` mapping.

## Verification and Test Plan

- **Commands to run:**
  - `uv run --directory apps/api ruff check`
  - `uv run --directory apps/api pytest -rs tests/test_nutrition_foods.py`
- **Expected verification outcomes:** Tests fail if barcode lookup holds a DB connection across OFF HTTP, if a Custom Food barcode fails to short-circuit during OFF `503`, if `500`-item cap or duplicate name/barcode fails to return `409`, or if search queries DB.

## Security and Data Impact

- **Data / Auth / Storage:** Requires `ES256` JWT (`get_current_user`); all DB reads/writes run under `SET LOCAL ROLE authenticated` + `FORCE RLS`; zero DB checkout across outbound OFF calls (`ADR-0004`).
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Injecting `AuthenticatedDb` directly into `lookupFoodByBarcode` would violate `ADR-0004` by holding a pooled DB connection during external HTTP; always scope the DB checkout to a closed `async with` block before `off_client`.
- **Rollback strategy:** Delete `apps/api/src/api/routers/nutrition_foods.py` and `apps/api/tests/test_nutrition_foods.py`.

## Review

- [x] Independent review verdict: `PASS` (Should fix on router-level 503 judged false positive: matches existing routers, auth JWKS outage returns 503).
