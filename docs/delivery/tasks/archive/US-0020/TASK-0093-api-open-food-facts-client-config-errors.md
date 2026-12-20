# TASK-0093: API: Open Food Facts Proxy Client, Config & 503 Error Taxonomy

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0093`
- **Tracking Issue:** `#147`
- **Parent User Story:** `US-0020` (`#144`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/api`
- **Dependencies:** `none`
- **Size estimate:** `4 files / ~290 lines`

## Technical Objective

Implement `ExternalServiceUnavailableError` (`503 external_service_unavailable`), standalone zero-env `OffSettings`, and `OpenFoodFactsClient` per `ADR-0004` with strict HTTPS origin validation, canonical `12 <-> 13` barcode helpers, bounded LRU+TTL caches, keyed singleflight `asyncio.Lock`, sliding-window rate guard (`9/min` search, `90/min` product), `512 KiB` streaming byte cap, and strict nutriment normalization (`AC-4`, `AC-7`).

## File Scope

- **Files to read before starting:**
  - [apps/api/AGENTS.md](../../../../../apps/api/AGENTS.md)
  - [us-0020-nutrition-core.md](../../../../designs/features/us-0020-nutrition-core.md) — Section 2.1 & 2.2 (lines 462–512)
  - [ADR-0004](../../../../architecture/adr/ADR-0004-open-food-facts-proxy-in-process-cache-snapshots.md) — Decision & Consequences (lines 62–95)
  - [apps/api/src/api/config.py](../../../../../apps/api/src/api/config.py) and [apps/api/src/api/schemas/errors.py](../../../../../apps/api/src/api/schemas/errors.py)
- **Files to create / modify:**
  - Modify `apps/api/src/api/schemas/errors.py`
  - Modify `apps/api/src/api/config.py`
  - Create `apps/api/src/api/services/__init__.py`
  - Create `apps/api/src/api/services/open_food_facts.py`
  - Create `apps/api/tests/test_open_food_facts.py` *(test)*
- **Files NOT to touch:** `apps/api/src/api/main.py`, `apps/api/src/api/routers/**`, `apps/api/pyproject.toml`, `supabase/**`, `apps/mobile/**`.

## Execution Plan

1. Add `ExternalServiceUnavailableError(ApiError)` (`503`, `code = "external_service_unavailable"`) in `errors.py` and standalone `OffSettings(BaseSettings)` with strict `urlsplit` origin validation in `config.py`.
2. Implement canonical barcode helpers (`validate_barcode`, `canonical_barcode_key`, `off_barcode_candidates`) and `normalize_off_product` (`_parse_finite_decimal` rejecting `bool`/`NaN`/`Infinity`, `kJ / 4.184` fallback, zero-filling forbidden, `off_code` vs. `barcode` separation, stub `prefill_name`/`prefill_brand`).
3. Implement `OpenFoodFactsClient` over `httpx.AsyncClient(follow_redirects=False)` with bounded `OrderedDict` LRU+TTL caches (`1024` barcode, `512` search), keyed singleflight locks re-checking cache before touching the sliding-window rate guard, `512 KiB` streaming cap, and `12 <-> 13` alias retry across both `not_found` and incomplete stubs.
4. Add unit tests in `apps/api/tests/test_open_food_facts.py` using mocked `httpx.MockTransport` covering every boundary and failure mode.

## Verification and Test Plan

- **Commands to run:**
  - `uv run --directory apps/api ruff check`
  - `uv run --directory apps/api pytest -rs tests/test_open_food_facts.py`
  - `uv run --directory apps/api python scripts/export_openapi.py --check`
- **Expected verification outcomes:** Unit tests fail if `User-Agent`/origin validation breaks, `bool`/`NaN`/missing macro slips through, `kJ -> kcal` conversion drifts, `12 <-> 13` alias fails on `not_found` or stub, concurrent singleflight consumes > 1 rate token, `> 512 KiB` body or `3xx`/`429`/`5xx`/timeout fails to raise `ExternalServiceUnavailableError`, or lock dict leaks entries.

## Security and Data Impact

- **Data / Auth / Storage:** Zero DB access; SSRF-proof hardcoded `https://world.openfoodfacts.org` origin validation, `follow_redirects=False`, `512 KiB` streaming cap, and `shortcut:` annotation for in-process cache/rate guard per `ADR-0004`.
- **Dependencies introduced:** `none` (uses installed `httpx`)

## Risks and Rollback

- **Known risks:** Missing cache re-check after singleflight lock acquisition would burn rate-guard tokens under concurrent misses.
- **Rollback strategy:** Revert the 4 backend files and test file.

## Review

- [x] Independent review verdict: `PASS` (round 2; resolved Should fix: RecursionError on nested JSON now mapped to 503 with regression test).
