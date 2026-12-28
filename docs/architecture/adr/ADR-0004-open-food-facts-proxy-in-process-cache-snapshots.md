# ADR-0004: Outbound Open Food Facts Proxy, Bounded In-Process TTL/LRU Caching, and Immutable Per-User Nutrition Snapshots

- **ID:** `ADR-0004`
- **Status:** `Accepted` <!-- Proposed | Accepted | Deprecated | Superseded by ADR-XXXX -->
- **Date:** `2026-12-19`
- **Author / Proposer:** `Architecture / Design Author (with Alessandro Petrini)`
- **Human Decision-Maker:** `Alessandro Petrini`
- **Related Documents:** [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) (Section 3.8), [US-0020](../../requirements/user-stories/US-0020-nutrition-core.md), [US-0040](../../requirements/user-stories/US-0040-shared-food-library-photos.md), [US-0020 technical design](../../designs/features/us-0020-nutrition-core.md), [ADR-0001](ADR-0001-auth-jwks-psycopg-rls.md), [ADR-0002](ADR-0002-session-persistence-web-client-contract.md), [ADR-0005](ADR-0005-shared-food-library-photos.md)

> **Partially Amended by [ADR-0005](ADR-0005-shared-food-library-photos.md) (`Proposed`, [US-0040](../../requirements/user-stories/US-0040-shared-food-library-photos.md)):** `ADR-0005` amends Decision items 1–3 and the zero-shared-table consequence below to add a read-only shared `app.food_library` (written solely from server-downloaded `lookup_barcode` responses via `app.upsert_food_library` when a food is scanned or used; unused search results stay unstored), an owner-only `app.personal_foods` list, `image_front_small_url` projection, and direct client loading of validated `https://images.openfoodfacts.org/...` product thumbnails under `CC BY-SA`. All JSON API proxying, bounded in-process caching/rate-guarding, zero-DB-checkout-across-HTTP rules, and immutable per-user `100g` diary/Saved Meal snapshots remain in force.

## Context and Problem Statement

`US-0020` (*Nutrition Core & Saved Meals*, [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) Section 3.8) introduces external food text search and `EAN`/`UPC` barcode lookup backed by **Open Food Facts** (`OFF`), with **zero pre-populated generic food catalog** in PostgreSQL.

Up to `US-0019`, `apps/api/` performed outbound HTTP requests only to the project's own trusted Supabase Auth JWKS endpoint ([ADR-0001](ADR-0001-auth-jwks-psycopg-rls.md)), while DiceBear avatar URLs were constructed deterministically without outbound backend calls ([apps/api/AGENTS.md](../../../apps/api/AGENTS.md)). Integrating Open Food Facts introduces four cross-cutting architectural boundaries that must be standardized once rather than improvised per endpoint or future nutrition story (`US-0021`, `US-0022`):

1. **Dual-plane boundary & outbound HTTP safety:** Whether mobile/Web clients may call Open Food Facts directly or must route exclusively through FastAPI, and how FastAPI prevents SSRF, connection-pool starvation (`psycopg_pool` `max_size=10`), and oversized or malformed community JSON responses.
2. **Upstream rate-limit compliance & caching without Redis:** Open Food Facts enforces strict public API fair-use limits (`10 req/min` per IP on full-text search, `100 req/min` per IP on single-product barcode lookup, and mandatory `AppName/Version (Contact)` `User-Agent`). [AGENTS.md](../../../AGENTS.md) excludes Redis and dedicated background workers unless justified by an `Accepted` ADR, while [supabase/AGENTS.md](../../../supabase/AGENTS.md) mandates `ENABLE` + `FORCE ROW LEVEL SECURITY` under `SET LOCAL ROLE authenticated` with **no permissive `USING (true)` / `WITH CHECK (true)` policies** and respects the 500 MB Supabase Free plan storage budget.
3. **Dirty/incomplete upstream data vs. macro accuracy:** Community-contributed OFF records frequently omit `nutriments`, report energy only in `kJ` instead of `kcal`, mix numeric and string values, or contain physically impossible `per 100g` numbers.
4. **Historical mutability & upstream availability:** External OFF products can be edited, deleted, or temporarily unreachable (`5xx` / `429` / network timeout). Logged diary totals and reusable Saved Meals must never silently drift or break when upstream state changes.

## Constraints and Decision Drivers

- **Stack & boundary alignment:** Operates strictly within Expo/React Native/TypeScript (`apps/mobile/`), Python 3.13/FastAPI + existing `httpx` (`apps/api/`), `@elumia/api-client`, and Supabase PostgreSQL 17 (`supabase/`). Introduces **no Redis, no dedicated workers, no new backend packages, and no shared mutable PostgreSQL cache tables**.
- **Defense-in-depth RLS ([ADR-0001](ADR-0001-auth-jwks-psycopg-rls.md), [supabase/AGENTS.md](../../../supabase/AGENTS.md)):** Every `app.*` table must enforce strict owner-bound `FORCE ROW LEVEL SECURITY` (`user_id = (SELECT auth.uid())`) without `USING (true)` cross-user write/read surfaces or `SECURITY DEFINER` cache-mutation escape hatches.
- **Connection pool & event-loop protection:** FastAPI must never hold a `psycopg_pool` connection open while awaiting third-party HTTP I/O (`statement_timeout=5000`, `max_size=10`).
- **Zero-env OpenAPI export:** Importing `api.main:app` for `scripts/export_openapi.py` and offline unit tests must remain free of network calls and required `.env` variables.
- **Supabase Free plan economy:** Ephemeral search results must not consume persistent PostgreSQL disk quota.

## Considered Options

### Option A: FastAPI Application-Plane Proxy + Bounded In-Process TTL/LRU Cache With Keyed Singleflight + Inline Per-User `100g` PostgreSQL Snapshots (Selected)

- **Description:**
  - **Application-Plane proxy only:** Clients never call Open Food Facts directly. Authenticated requests hit FastAPI (`/v1/nutrition/foods/search` and `/v1/nutrition/foods/barcode/{barcode}`), which verifies the `ES256` JWT before any cache or upstream work.
  - **Hardcoded HTTPS origin & strict HTTP hygiene:** FastAPI constructs requests solely against hardcoded `https://world.openfoodfacts.org` endpoints (`/api/v2/product/{barcode}` and `/cgi/search.pl`) using validated digit-only barcodes (`8`, `12`, `13`, `14` digits) and query parameters, sends an explicit `User-Agent` (`ProjectElumia/0.1 (+https://github.com/Alessandrop919/ProjectElumia)`), restricts payloads via `fields=code,product_name,brands,nutriments`, enforces bounded `httpx.Timeout(connect=3.0, read=5.0, write=3.0, pool=3.0)`, and streams responses with a `512 KiB` hard byte cap—all with **zero PostgreSQL connection checked out**.
  - **Bounded in-process TTL + LRU cache (`app.state.off_client`):** Lazily initialized in FastAPI `lifespan` from standalone zero-env `OffSettings` (safe when `preinjected_jwks` and `preinjected_pool` skip full `Settings()`, and accessed via a `get_off_client` dependency raising `503 external_service_unavailable` if uninitialized), maintaining two bounded in-memory `OrderedDict` LRU caches protected by per-key singleflight `asyncio.Lock`s (re-checking cache inside the lock prior to consuming rate-guard tokens):
    1. **Barcode cache:** up to `1,024` canonical entries, `24h` (`86,400`s) positive TTL and `15m` (`900`s) negative (`not_found`) TTL.
    2. **Text-search cache:** up to `512` normalized `(query_fold, limit)` entries, `15m` (`900`s) TTL.
  - **Deterministic normalization & graceful `503` degradation:** Only products with non-empty names and complete, finite, in-range `per 100g` `kcal`, `Protein`, `Carbohydrates`, and `Fat` are returned as loggable candidates (converting `kJ` via `kJ / 4.184` only when `energy-kcal_100g` is absent; incomplete stubs on barcode lookup expose optional `prefill_name`/`prefill_brand` only). Upstream timeouts, `429`, `5xx`, oversized bodies, or malformed JSON map to `503 external_service_unavailable` (`ExternalServiceUnavailableError`), while user-owned Custom Foods, Saved Meals, and diary CRUD remain 100% available.
  - **Immutable per-user `100g` snapshots on write:** Logging a food or saving a Saved Meal persists denormalized `per 100g` columns directly on user-owned `app.nutrition_diary_entries` and `app.saved_meal_items` rows under `user_id = (SELECT auth.uid())`, requiring zero outbound OFF request during writes.
- **Pros:** Zero Redis or worker infra; 100% preserves strict owner-only `FORCE RLS` with zero cross-user cache poisoning or timing side-channels; zero PostgreSQL storage bloat from transient searches; zero DB pool contention during third-party HTTP calls; historical logs and Saved Meals remain permanently immune to upstream mutations or outages.
- **Cons:** In-process memory cache is per-worker/per-process and resets on server restart; multi-replica horizontal scaling shares neither cache entries nor per-IP upstream rate budgets.

### Option B: Shared PostgreSQL Cache Table (`app.off_food_cache`) Under `SET LOCAL ROLE authenticated` or `SECURITY DEFINER`

- **Description:** Persist Open Food Facts barcode and search responses in a shared `app.off_food_cache` table in PostgreSQL so cache entries survive FastAPI restarts and are shared across API processes.
- **Pros:** Survives ASGI restarts; shared across multiple FastAPI replicas without Redis.
- **Cons:** Directly conflicts with [supabase/AGENTS.md](../../../supabase/AGENTS.md) Rule 3 under `SET LOCAL ROLE authenticated`: letting `authenticated` read and write shared rows (`user_id IS NULL`) opens a cross-user **cache-poisoning surface** (any SQL path writable by `authenticated` can alter shared nutrition data for all users) and a **cross-user query side-channel** (observing cache hits/timestamps for rare barcodes). Wrapping writes in a `SECURITY DEFINER` function expands privileged SQL surface area, holds DB connections around search flows, needs background TTL pruning, and consumes Supabase Free plan storage.

### Option C: Direct Client Calls From `apps/mobile/` (iOS, Android, Web) to Open Food Facts

- **Description:** Have mobile and Web clients query `world.openfoodfacts.org` directly from TypeScript and submit normalized snapshots to FastAPI when logging.
- **Pros:** Zero backend outbound HTTP traffic or server-side IP rate-limit aggregation.
- **Cons:** Violates the Dual-Plane Application boundary ([ADR-0001](ADR-0001-auth-jwks-psycopg-rls.md)) and `US-0020` `AC-4`; exposes browser Web clients to third-party CORS/CSP and `User-Agent` header restrictions (`User-Agent` is a forbidden/restricted fetch header in browsers); duplicates normalization/kJ-conversion logic outside FastAPI; leaks end-user IP addresses and search queries directly to a third party.

### Option D: Introduce Redis for Shared Outbound Caching and Distributed Rate Limiting

- **Description:** Deploy a managed Redis instance alongside FastAPI for shared TTL caching and distributed sliding-window rate limiting toward Open Food Facts.
- **Pros:** Shared cache and global rate-limit coordination across N FastAPI replicas.
- **Cons:** Violates initial stack exclusions ([AGENTS.md](../../../AGENTS.md), [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) Section 4), adds infrastructure cost, local Docker/dev complexity, and operational failure modes disproportionate to single-instance V1 workloads.

## Decision

Adopt **Option A**.

1. **Exclusive FastAPI proxy boundary:** All external food text searches and non-custom barcode lookups execute through `apps/api/` (`OpenFoodFactsClient` initialized lazily in `lifespan` via standalone defaulted `OffSettings`, injectable in tests, zero-env safe on module import and offline `TestClient` suites, and resolved via `get_off_client` failing safe with `503` if absent). Mobile and Web clients never contact Open Food Facts JSON APIs directly *(amended by [ADR-0005](ADR-0005-shared-food-library-photos.md): clients load validated `https://images.openfoodfacts.org/...` product thumbnails directly under `CC BY-SA`)*.
2. **Zero DB checkout across outbound HTTP:** Routes that may query Open Food Facts never inject `AuthenticatedDb` across external HTTP I/O. Barcode lookup opens `asynccontextmanager(get_authenticated_db)` solely for a short `app.custom_foods` read transaction that closes and returns its pooled connection **before** invoking `OpenFoodFactsClient` (and short-circuits immediately when a user-owned Custom Food matches) *(amended by [ADR-0005](ADR-0005-shared-food-library-photos.md): barcode lookup and search also perform a short pre-HTTP `app.food_library` read, and diary/Saved Meal writes schedule post-commit `BackgroundTasks` library downloads with zero DB connection held during HTTP)*.
3. **SSRF-proof request construction & bounded streaming:** `OpenFoodFactsClient` validates `off_base_url` as a strict root HTTPS origin on `world.openfoodfacts.org` / `world.openfoodfacts.net` (no userinfo, non-`443` port, path, query, or fragment), sets `follow_redirects=False`, uses digit-only canonicalized barcodes (`8`, `12`, `13`, `14` digits with `12 <-> 13` leading-zero `UPC-A`/`EAN-13` alias resolution across both `not_found` and incomplete stubs), explicit `fields=code,product_name,brands,nutriments` *(amended by [ADR-0005](ADR-0005-shared-food-library-photos.md): adds `image_front_small_url`)*, compliant `User-Agent`, `connect=3.0s` / `read=5.0s` timeouts, and a `512 KiB` streaming response cap.
4. **Bounded in-process LRU + TTL cache & singleflight:** `OpenFoodFactsClient` maintains in-memory LRU caches (`1,024` barcode entries at `24h` positive / `15m` negative TTL; `512` search entries at `15m` TTL) with bounded singleflight `asyncio.Lock` deduplication per active cache key (re-checking cache after lock acquisition before touching the rate window) and an in-process sliding-window rate guard (`9 req/min` search, `90 req/min` product—10% safety margin under OFF public limits, failing fast with `503 external_service_unavailable` rather than getting the server IP banned).
   - `shortcut: in-process per-worker LRU/TTL cache and sliding-window rate guard without distributed coordination; upgrade trigger: horizontal scaling of apps/api beyond a single active replica causes aggregated per-IP traffic to approach Open Food Facts rate limits (10 req/min search, 100 req/min product) or cache hit ratio drops below 60% across replicas — evaluate shared edge caching, Redis, or a read-only OFF data mirror in a superseding ADR.`
5. **Strict nutriment normalization & immutable per-user snapshots:** Incomplete or out-of-bounds upstream records are filtered out (never silently zero-filled for missing macros). Once logged to `app.nutrition_diary_entries` or saved into `app.saved_meal_items`, `per 100g` nutrition values live exclusively as immutable columns on `FORCE RLS` user-owned rows (`user_id = (SELECT auth.uid())`), decoupling historical diary accuracy and Saved Meals completely from Open Food Facts.

## Consequences

- **Positive:**
  - Preserves pure owner-only PostgreSQL `FORCE ROW LEVEL SECURITY` across all `app.*` tables with zero cross-user shared cache tables, zero `USING (true)` policies, and zero `SECURITY DEFINER` cache writers *(amended by [ADR-0005](ADR-0005-shared-food-library-photos.md): adds read-only shared `app.food_library` under `USING ((SELECT auth.uid()) IS NOT NULL)` written solely via `app.upsert_food_library` for scanned/used foods, plus owner-only `app.personal_foods`)*.
  - Protects `psycopg_pool` from exhaustion when Open Food Facts is slow or unreachable, and cleanly isolates `503 external_service_unavailable` failures to external lookups while Custom Foods, Saved Meals, and diary edits stay fully operational (`AC-4`).
  - Zero new Python packages (`httpx` is already approved and installed in `apps/api/pyproject.toml`) and zero persistent database bloat from unlogged food searches.
- **Negative / Trade-offs:**
  - Cold starts or process restarts warm the cache from empty.
  - Search queries exceeding the `9 req/min` uncached upstream budget fail fast with retryable `503 external_service_unavailable` (mitigated by client debounce + explicit search submission + `15m` query cache + Custom Foods / Saved Meals remaining unaffected).
- **Risks and Mitigations:**
  - **Unbounded singleflight lock dict growth:** Mitigated by pruning completed per-key `asyncio.Lock` entries immediately when the last waiter exits (`finally:` reference count cleanup).
  - **Inconsistent `UPC-A` (`12`-digit) vs. iOS `AVFoundation` `EAN-13` (`0`-prefixed `13`-digit) lookups:** Mitigated by normalizing `12`-digit codes to their `0`-prefixed `13`-digit canonical GTIN key for cache indexing and checking the `12`/`13` alias on upstream `not_found` before caching a negative hit.
  - **Dirty upstream community nutrition values:** Mitigated by requiring finite `kcal` (`0..1200`) and all three finite macros (`0..100g` each), converting `kJ / 4.184` only when `energy-kcal_100g` is missing, and rejecting `NaN`/`Infinity`/negative numbers.

## Repository Impact

- **Code / Packages affected:** `apps/api/src/api/config.py`, `apps/api/src/api/main.py`, `apps/api/src/api/schemas/errors.py` (`ExternalServiceUnavailableError`), `apps/api/src/api/services/open_food_facts.py`, `apps/api/src/api/routers/nutrition_foods.py`, `apps/api/tests/`, `packages/api-client/`, `apps/mobile/src/features/nutrition/`.
- **Data Schema / Auth / Storage:** Zero shared cache tables *(amended by [ADR-0005](ADR-0005-shared-food-library-photos.md): adds read-only shared `app.food_library` + `app.upsert_food_library` and owner-only `app.personal_foods`)*; per-user nutrition tables (`app.nutrition_targets`, `app.custom_foods`, `app.nutrition_diary_entries`, `app.saved_meals`, `app.saved_meal_items`) live in `app` under owner-only `FORCE ROW LEVEL SECURITY` as specified in [us-0020-nutrition-core.md](../../designs/features/us-0020-nutrition-core.md). No Supabase Auth or Storage changes.
- **Security:** Outbound requests restricted to hardcoded `https://world.openfoodfacts.org`, `512 KiB` response cap, `connect=3s`/`read=5s` timeouts, no user-controlled URLs or headers, JWT verified prior to cache/upstream access, zero DB checkout during HTTP calls.
- **Documentation to update:** [docs/INDEX.md](../../INDEX.md), [us-0020-nutrition-core.md](../../designs/features/us-0020-nutrition-core.md), [US-0020-nutrition-core.md](../../requirements/user-stories/US-0020-nutrition-core.md), `packages/api-client/README.md`, `apps/api/README.md`, `apps/api/src/api/README.md`.

## Re-evaluation Triggers

- Any condition in the `shortcut:` upgrade trigger above (multi-replica horizontal scaling or sustained Open Food Facts `503` rate-budget exhaustion).
- Open Food Facts deprecates `/cgi/search.pl` or `/api/v2/product/{barcode}` in favor of a mandatory authenticated Search-a-licious API contract.
- A future approved story (`US-0021`, `US-0022`) requires offline bulk catalog search or regional nutrition dataset mirroring.
