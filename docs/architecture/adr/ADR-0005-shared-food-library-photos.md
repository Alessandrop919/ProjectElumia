# ADR-0005: Shared Read-Only Food Library, Owner-Isolated Personal Food List, Post-Commit Refresh, and Direct Open Food Facts Thumbnails

- **ID:** `ADR-0005`
- **Status:** `Proposed` <!-- Proposed | Accepted | Deprecated | Superseded by ADR-XXXX -->
- **Date:** `2026-12-28`
- **Author / Proposer:** `Architecture / Design Author (with Alessandro Petrini)`
- **Human Decision-Maker:** `Pending approval (Alessandro Petrini)`
- **Related Documents:** [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) (Section 3.8), [US-0040](../../requirements/user-stories/US-0040-shared-food-library-photos.md), [US-0020](../../requirements/user-stories/US-0020-nutrition-core.md), [US-0020 technical design](../../designs/features/us-0020-nutrition-core.md), [ADR-0001](ADR-0001-auth-jwks-psycopg-rls.md), [ADR-0004](ADR-0004-open-food-facts-proxy-in-process-cache-snapshots.md)

## Context and Problem Statement

Under [ADR-0004](ADR-0004-open-food-facts-proxy-in-process-cache-snapshots.md) and [us-0020-nutrition-core.md](../../designs/features/us-0020-nutrition-core.md), external foods from **Open Food Facts** (`OFF`) exist only in FastAPI's in-process LRU/TTL cache and as denormalized `per 100g` snapshots inside user-owned `app.nutrition_diary_entries` and `app.saved_meal_items` rows. Consequently:

1. **`Foods` omits scanned and logged OFF products:** `Foods` (`?view=foods`) and the Saved Meal food picker display only private `app.custom_foods`, forcing users to re-scan or re-search everyday packaged foods.
2. **Client-submitted diary payloads cannot populate a shared catalog:** `POST /v1/nutrition/diary/entries` and `POST`/`PUT /v1/nutrition/saved-meals` accept client-supplied `NutritionSnapshotFields`. Those values are safe inside the caller's own diary or Saved Meals, but writing them into a table read by other users would allow cross-user catalog poisoning (`US-0040` `AC-3`).
3. **No product photos:** `OpenFoodFactsClient` requests `fields=code,product_name,brands,nutriments` only, omitting product thumbnails (`AC-9`).

[US-0040](../../requirements/user-stories/US-0040-shared-food-library-photos.md) introduces a shared food library populated only from server-verified Open Food Facts downloads when a food is scanned or used, a private per-user food list (`Foods`), and Open Food Facts product photos under `CC BY-SA`. Because this partially amends `ADR-0004`'s prohibitions on shared PostgreSQL tables and direct client contact with Open Food Facts hosts, an explicit ADR and human schema approval are required before `TASK-0310`.

## Constraints and Decision Drivers

- **Stack & boundary alignment ([AGENTS.md](../../../AGENTS.md)):** Zero new packages, no Redis, no external async worker processes, no Supabase Storage buckets, and no pre-seeded food catalog (`US-0040` Out of Scope).
- **PostgreSQL & RLS invariants ([supabase/AGENTS.md](../../../supabase/AGENTS.md) items 1–6, [ADR-0001](ADR-0001-auth-jwks-psycopg-rls.md)):** Keep `app` excluded from PostgREST; enforce `ENABLE` + `FORCE ROW LEVEL SECURITY` on every `app.*` table; avoid `USING (true)` / `WITH CHECK (true)`; wrap `auth.uid()` as `(SELECT auth.uid())`; index FK/RLS columns; and keep `elumia_api` as `NOINHERIT NOBYPASSRLS` with zero direct table or function grants.
- **Zero DB checkout across HTTP ([ADR-0004](ADR-0004-open-food-facts-proxy-in-process-cache-snapshots.md)):** FastAPI must never hold a `psycopg_pool` connection (`max_size=10`, `statement_timeout=5000`) while awaiting Open Food Facts HTTP I/O, and logging a food already on screen must succeed immediately even when Open Food Facts is down (`AC-10`).
- **Trusted shared data & contributor privacy (`AC-3`, `AC-4`, `AC-6`):** Shared rows hold only values FastAPI downloaded from Open Food Facts, never client payloads and never any column revealing who added a food. Historical diary entries and Saved Meals remain immutable snapshots.

## Considered Options

### Option A: Read-Only Shared `app.food_library` With `SECURITY DEFINER` Upsert + Owner-Only `app.personal_foods` + Post-Commit Refresh + Direct `images.openfoodfacts.org` Thumbnails (Selected)

- **Description:** Store server-downloaded Open Food Facts foods in `app.food_library` (`SELECT`-only for `authenticated`, written exclusively via a narrow `SECURITY DEFINER` function `app.upsert_food_library` called by FastAPI with normalized `lookup_barcode` responses). Track each user's scanned/used `off_code`s in owner-only `app.personal_foods` (no FK to `app.food_library`, falling back to the user's own latest diary/Saved Meal snapshot when no library row exists). Refresh library rows older than `30` days without holding DB connections across HTTP (read-close-fetch-open-write on barcode scan; post-commit FastAPI `BackgroundTasks` on diary/Saved Meal writes). Return validated `https://images.openfoodfacts.org/...` URLs loaded directly by `expo-image` with local drawing fallback and `CC BY-SA` credit.
- **Pros:** Eliminates cross-user catalog poisoning (`AC-3`) and contributor attribution (`AC-4`); keeps `elumia_api` fail-closed; holds zero DB connections during HTTP; preserves instant offline-tolerant logging (`AC-10`) and pre-story food history (`AC-8`); adds zero Storage or API bandwidth cost for photos.
- **Cons:** `images.openfoodfacts.org` observes the client device's IP address when loading product thumbnails; an ASGI crash in the brief window after `201 Created` before a background download leaves `app.personal_foods` on per-user snapshot fallback until the next scan or use.

### Option B: Direct `INSERT`/`UPDATE` Grants on `app.food_library` to `authenticated` (or Persisting Client Snapshot Payloads)

- **Description:** Grant `INSERT, UPDATE` on `app.food_library` to `authenticated` or copy client-submitted `NutritionSnapshotFields` into `app.food_library` during diary/Saved Meal writes.
- **Pros:** No `SECURITY DEFINER` function or post-commit download step.
- **Cons:** Violates `US-0040` `AC-3` and `AC-4`; lets fabricated client nutrition values or any future write bug under `SET LOCAL ROLE authenticated` corrupt shared nutrition data for all users.

### Option C: Synchronous Open Food Facts Download Blocking Diary and Saved Meal Write Responses

- **Description:** Block `POST /v1/nutrition/diary/entries` and Saved Meal writes on outbound `lookup_barcode` calls (either while `AuthenticatedDb` is open or before returning `201`).
- **Pros:** `app.food_library` is populated before `201 Created` returns on first-ever search log.
- **Cons:** Holding `AuthenticatedDb` across HTTP violates `ADR-0004` and starves `psycopg_pool`; even after closing DB, serially fetching up to 30 Saved Meal barcodes adds multi-second write latency when Open Food Facts is slow or unreachable (`AC-10`).

### Option D: Proxy Image Bytes Through FastAPI or Copy Photos to Supabase Storage

- **Description:** Have FastAPI fetch or mirror Open Food Facts thumbnails into a Supabase Storage bucket and serve Elumia URLs to clients.
- **Pros:** Shields client IP addresses from `images.openfoodfacts.org`.
- **Cons:** Explicitly excluded by `US-0040` Out of Scope; consumes Supabase Free plan Storage and API egress; concentrates image traffic on the single FastAPI server IP; complicates `CC BY-SA` upstream photo updates/removals.

## Decision

Adopt **Option A**, amending [ADR-0004](ADR-0004-open-food-facts-proxy-in-process-cache-snapshots.md) only where stated in Section 5 below. *(Remains `Proposed` until explicit human approval per [AGENTS.md](../../../AGENTS.md).)*

### 1. Database Schema, Grants & `FORCE ROW LEVEL SECURITY` (`supabase/`)

Two additive, passwordless, zero-seed migrations in `app` (still excluded from PostgREST `api.schemas`):

#### 1.1 Shared Food Library (`app.food_library`, `TASK-0310`)

Contains one row per Open Food Facts `off_code` with **no user foreign key, no contributor column, and no edit history**:

```sql
CREATE TABLE app.food_library (
    off_code TEXT PRIMARY KEY,
    barcode TEXT,
    food_name TEXT NOT NULL,
    brand TEXT,
    calories_kcal_100g NUMERIC(6, 2) NOT NULL,
    protein_g_100g NUMERIC(5, 2) NOT NULL,
    carbs_g_100g NUMERIC(5, 2) NOT NULL,
    fat_g_100g NUMERIC(5, 2) NOT NULL,
    image_url TEXT,
    fetched_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT food_library_off_code_check CHECK (
        off_code = btrim(off_code)
        AND char_length(off_code) BETWEEN 1 AND 64
    ),
    CONSTRAINT food_library_barcode_check CHECK (
        barcode IS NULL OR barcode ~ '^([0-9]{8}|[0-9]{12,14})$'
    ),
    CONSTRAINT food_library_food_name_check CHECK (
        char_length(btrim(food_name)) BETWEEN 1 AND 120
    ),
    CONSTRAINT food_library_brand_check CHECK (
        brand IS NULL OR char_length(btrim(brand)) BETWEEN 1 AND 80
    ),
    CONSTRAINT food_library_calories_100g_check CHECK (
        calories_kcal_100g >= 0 AND calories_kcal_100g <= 1200
    ),
    CONSTRAINT food_library_protein_100g_check CHECK (
        protein_g_100g >= 0 AND protein_g_100g <= 100
    ),
    CONSTRAINT food_library_carbs_100g_check CHECK (
        carbs_g_100g >= 0 AND carbs_g_100g <= 100
    ),
    CONSTRAINT food_library_fat_100g_check CHECK (
        fat_g_100g >= 0 AND fat_g_100g <= 100
    ),
    CONSTRAINT food_library_image_url_check CHECK (
        image_url IS NULL
        OR (
            char_length(image_url) <= 500
            AND image_url ~ '^https://images\.openfoodfacts\.org/[A-Za-z0-9/._~%!$&''()*+,;=:@-]+$'
        )
    )
);

-- Non-unique canonical 12 <-> 13 GTIN index: matches UPC-A ('012345678905') and
-- iOS EAN-13 ('0012345678905') in O(log N) without failing if Open Food Facts hosts
-- distinct 12- and 13-digit product codes.
CREATE INDEX food_library_canonical_barcode_idx
    ON app.food_library (
        (CASE WHEN char_length(barcode) = 12 THEN '0' || barcode ELSE barcode END)
    )
    WHERE barcode IS NOT NULL;

REVOKE ALL ON TABLE app.food_library FROM PUBLIC, anon, authenticated, elumia_api;
GRANT SELECT ON TABLE app.food_library TO authenticated;

ALTER TABLE app.food_library ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.food_library FORCE ROW LEVEL SECURITY;

CREATE POLICY food_library_select_authenticated
    ON app.food_library
    FOR SELECT
    TO authenticated
    USING ((SELECT auth.uid()) IS NOT NULL);
```

- **How reading `app.food_library` fits the rule against `USING (true)` ([supabase/AGENTS.md](../../../supabase/AGENTS.md) items 2, 3, 4, 6):**
  1. `app.food_library` is a shared read-only catalog holding zero user data (analogous to `user_id IS NULL` rows in `app.exercises`), with `INSERT`, `UPDATE`, and `DELETE` completely revoked from `PUBLIC`, `anon`, `authenticated`, and `elumia_api` and zero write RLS policies.
  2. Rather than writing `USING (true)`, `food_library_select_authenticated` binds read authorization explicitly to a verified caller JWT subject via `USING ((SELECT auth.uid()) IS NOT NULL)`. PostgreSQL evaluates `(SELECT auth.uid())` once per statement via an InitPlan, and any session that has not set a valid `request.jwt.claim.sub` / `request.jwt.claims` fails closed (`0` rows) even under `SET LOCAL ROLE authenticated`.

#### 1.2 Personal Food List (`app.personal_foods`, `TASK-0311`)

Tracks which Open Food Facts codes each user has scanned or used, with **no foreign key to `app.food_library`** so past foods (`AC-8`), non-GTIN codes, and foods logged during an Open Food Facts outage (`AC-10`) are recorded immediately:

```sql
CREATE TABLE app.personal_foods (
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    off_code TEXT NOT NULL,
    last_used_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT personal_foods_pkey PRIMARY KEY (user_id, off_code),
    CONSTRAINT personal_foods_off_code_check CHECK (
        off_code = btrim(off_code)
        AND char_length(off_code) BETWEEN 1 AND 64
    )
);

CREATE INDEX personal_foods_user_last_used_idx
    ON app.personal_foods (user_id, last_used_at DESC, off_code ASC);

REVOKE ALL ON TABLE app.personal_foods FROM PUBLIC, anon, authenticated, elumia_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE app.personal_foods TO authenticated;

ALTER TABLE app.personal_foods ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.personal_foods FORCE ROW LEVEL SECURITY;

CREATE POLICY personal_foods_select_own
    ON app.personal_foods FOR SELECT TO authenticated
    USING (user_id = (SELECT auth.uid()));

CREATE POLICY personal_foods_insert_own
    ON app.personal_foods FOR INSERT TO authenticated
    WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY personal_foods_update_own
    ON app.personal_foods FOR UPDATE TO authenticated
    USING (user_id = (SELECT auth.uid()))
    WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY personal_foods_delete_own
    ON app.personal_foods FOR DELETE TO authenticated
    USING (user_id = (SELECT auth.uid()));
```

- **Backfill (`TASK-0311`, `AC-8`) & read/remove semantics (`TASK-0315`, `TASK-0316`):**
  - The migration inserts one row per `(user_id, btrim(off_code))` across existing `source_type = 'open_food_facts'` rows in `app.nutrition_diary_entries` (`updated_at`) and `app.saved_meal_items` (`created_at`) using `MAX(ts)` as `last_used_at`, copying **zero** nutrition values and writing **nothing** to `app.food_library`.
  - `GET /v1/nutrition/library` merges the caller's `app.personal_foods` (`LEFT JOIN app.food_library USING (off_code)`) with `app.custom_foods`, ordered by newest use (`last_used_at` for library foods, `updated_at` for custom foods, with deterministic tie-breakers). When `app.food_library` has no row for `off_code`, FastAPI populates `per 100g` fields (`image_url = null`) from the caller's own latest diary or Saved Meal snapshot (`ORDER BY ts DESC`), and omits the code if neither exists.
  - `DELETE /v1/nutrition/library/{off_code}` deletes only the caller's `app.personal_foods` row (`404` if absent), leaving `app.food_library`, diary entries, and Saved Meals untouched; scanning or using the food again re-inserts it (`AC-7`).

### 2. Protected Write Path & Why Client Values Cannot Reach `app.food_library` (`AC-3`, `AC-4`)

`app.food_library` is written solely through one narrow `SECURITY DEFINER` function owned by the migration role (`BYPASSRLS` in PostgreSQL/Supabase, matching `app.cascade_delete_user_exercise_sets()`):

```sql
CREATE OR REPLACE FUNCTION app.upsert_food_library(
    p_off_code TEXT,
    p_barcode TEXT,
    p_food_name TEXT,
    p_brand TEXT,
    p_calories_kcal_100g NUMERIC(6, 2),
    p_protein_g_100g NUMERIC(5, 2),
    p_carbs_g_100g NUMERIC(5, 2),
    p_fat_g_100g NUMERIC(5, 2),
    p_image_url TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF (SELECT auth.uid()) IS NULL THEN
        RAISE EXCEPTION 'authenticated JWT subject required'
            USING ERRCODE = '42501';
    END IF;

    INSERT INTO app.food_library (
        off_code, barcode, food_name, brand,
        calories_kcal_100g, protein_g_100g, carbs_g_100g, fat_g_100g,
        image_url, fetched_at
    )
    VALUES (
        p_off_code, p_barcode, p_food_name, p_brand,
        p_calories_kcal_100g, p_protein_g_100g, p_carbs_g_100g, p_fat_g_100g,
        p_image_url, pg_catalog.now()
    )
    ON CONFLICT (off_code) DO UPDATE
    SET
        barcode = EXCLUDED.barcode,
        food_name = EXCLUDED.food_name,
        brand = EXCLUDED.brand,
        calories_kcal_100g = EXCLUDED.calories_kcal_100g,
        protein_g_100g = EXCLUDED.protein_g_100g,
        carbs_g_100g = EXCLUDED.carbs_g_100g,
        fat_g_100g = EXCLUDED.fat_g_100g,
        image_url = EXCLUDED.image_url,
        fetched_at = pg_catalog.now();
END;
$$;

REVOKE ALL ON FUNCTION app.upsert_food_library(
    TEXT, TEXT, TEXT, TEXT, NUMERIC, NUMERIC, NUMERIC, NUMERIC, TEXT
) FROM PUBLIC, anon, authenticated, elumia_api;

GRANT EXECUTE ON FUNCTION app.upsert_food_library(
    TEXT, TEXT, TEXT, TEXT, NUMERIC, NUMERIC, NUMERIC, NUMERIC, TEXT
) TO authenticated;
```

Client-submitted nutrition values can never reach `app.food_library` across three independent boundaries:

1. **PostgREST schema isolation:** `app` is excluded from PostgREST `api.schemas`, so end-user clients holding a Supabase `authenticated` JWT cannot call `app.upsert_food_library` via PostgREST RPC; only FastAPI executes SQL in `app` (and raw `elumia_api` / `anon` lack `EXECUTE`).
2. **Table privilege & RLS boundary:** `authenticated` has `SELECT` only on `app.food_library`; direct `INSERT`, `UPDATE`, or `DELETE` SQL statements fail with `InsufficientPrivilege`, and no delete function exists.
3. **Server-only `NormalizedOffFood` call site:** In `apps/api/src/api/services/food_catalog.py`, the single helper invoking `app.upsert_food_library` accepts only a `NormalizedOffFood` returned by `OpenFoodFactsClient.lookup_barcode(...)` from FastAPI's own HTTPS download from `world.openfoodfacts.org`. Client-sent `NutritionSnapshotFields` in diary and Saved Meal requests write exclusively to the caller's own `app.nutrition_diary_entries` and `app.saved_meal_items` rows and are never passed to `food_catalog`.

### 3. Download Timing, 30-Day Refresh & Zero DB Connection Held Across HTTP (`AC-1`, `AC-2`, `AC-5`, `AC-6`, `AC-10`)

A library row is **fresh** when `now() - fetched_at <= interval '30 days'` (including at exactly `30` days) and **stale** when `now() - fetched_at > interval '30 days'`. No route ever holds a `psycopg_pool` connection while awaiting Open Food Facts HTTP I/O:

1. **Barcode scan (`GET /v1/nutrition/foods/barcode/{barcode}`, `TASK-0313`):**
   - **Read & close:** Open `asynccontextmanager(get_authenticated_db)`. Check `app.custom_foods` by canonical `12 <-> 13` barcode first (if matched, close DB and return the Custom Food without touching `app.personal_foods` or `app.food_library`). Otherwise query `app.food_library` via `food_library_canonical_barcode_idx` (`ORDER BY (off_code = %s) DESC, fetched_at DESC LIMIT 1`). If a **fresh** row exists, upsert `app.personal_foods (user_id, off_code, now())`, close DB, and return with **zero HTTP call**. Otherwise keep any stale row in memory and **exit the DB context**.
   - **Download (no DB connection held):** Call `off_client.lookup_barcode(normalized)`.
   - **Open & write:** If `entry.food` (`NormalizedOffFood`) is returned, open a second short `get_authenticated_db` block to execute `SELECT app.upsert_food_library(...)` and upsert `app.personal_foods (user_id, entry.food.off_code, now())`. If `lookup_barcode` raises `ExternalServiceUnavailableError` (or yields `entry.food is None`) when a **stale** row existed (`AC-6`), open a short `get_authenticated_db` block to upsert `app.personal_foods` for the stale `off_code` and return the stored library row (`200 OK`).
2. **Logging or saving a food (`POST /v1/nutrition/diary/entries`, `POST`/`PUT /v1/nutrition/saved-meals`, `from-slot`, `apply`, `TASK-0314`):**
   - **Primary write transaction (`AuthenticatedDb`):** Persist the diary or Saved Meal rows and upsert `app.personal_foods (user_id, off_code, now())` for every `open_food_facts` item in the **same transaction** (`AC-2`, `AC-7`). Within that transaction, collect distinct `off_code`s that pass strict digit-only barcode validation (`^([0-9]{8}|[0-9]{12,14})$` — skipping any non-barcode client `off_code` such as `../x` or short text without ever constructing a URL) and lack a fresh (`<= 30` days) row in `app.food_library` (matched via canonical `12 <-> 13` barcode on `food_library_canonical_barcode_idx`, consistent with barcode scan).
   - **Post-commit `BackgroundTasks` download (zero DB held during HTTP):** When one or more valid barcodes need downloading, schedule a FastAPI `BackgroundTasks` coroutine. FastAPI tears down `AuthenticatedDb` (`scope="function"`), committing and returning the pooled connection, and flushes the HTTP response **before** running `BackgroundTasks`. For each queued barcode, the task awaits `off_client.lookup_barcode(code)` with **zero DB connection held** and, if `entry.food` is present, opens a short `asynccontextmanager(get_authenticated_db)` transaction solely to call `app.upsert_food_library(...)`. Any `ExternalServiceUnavailableError` or refresh error is caught and ignored so user writes always succeed at once (`AC-10`).
   - `shortcut: post-response in-process FastAPI BackgroundTasks for logged-food library population; upgrade trigger: ASGI worker restarts drop uncached first-log library downloads noticeably in multi-worker deployments — evaluate a durable DB-backed retry queue or worker in a future ADR (personal_foods snapshot fallback already prevents user-visible data loss).`
3. **Food search (`GET /v1/nutrition/foods/search`, `TASK-0317`):**
   - Open a short `get_authenticated_db` block to search `app.food_library` (`food_name` / `brand` `ILIKE` with escaped `%`, `_`, `!`, up to `limit`) and **close the DB connection** before calling `off_client.search(q, limit)`. Append OFF matches whose `off_code` (and canonical `12 <-> 13` barcode) is not already present, truncated to `limit` (`AC-5`; mobile continues to query `listCustomFoods` first). If `off_client.search` raises `ExternalServiceUnavailableError`, return the library matches when non-empty and raise `503` only when the library also returned zero matches. Unused search results are never stored (`AC-2`).

### 4. Food Photos: Host Allowlist, No Storage Copy, Attribution & Privacy Trade-Off (`AC-9`)

1. **Upstream field & strict URL allowlist (`TASK-0312`):** `OpenFoodFactsClient` extends `_FIELDS` to `code,product_name,brands,nutriments,image_front_small_url`. Both FastAPI (`urllib.parse.urlsplit` + regex) and `food_library_image_url_check` accept **only** `https://images.openfoodfacts.org/<non-empty-path>` (`<= 500` chars, `https` only, exact hostname `images.openfoodfacts.org`, no userinfo, no explicit `:port`, no query (`not parts.query`), no fragment, whitespace, or control characters). Any missing or invalid value becomes `None` in FastAPI so a bad photo address never drops a valid food.
2. **No Storage copy or backend image proxy (`TASK-0318`, `TASK-0319`):** FastAPI never fetches image bytes and nothing is copied to Supabase Storage. Diary and Saved Meal tables add no `image_url` column; `NutritionDiaryEntryResponse` and `GET /v1/nutrition/library` expose `image_url: str | None` via `LEFT JOIN app.food_library USING (off_code)` (`null` for custom foods or codes without a library row). `apps/mobile/` renders `image_url` directly with `expo-image` (`FoodThumb`) in a fixed frame, falls back to a local drawing when absent or failed, and hides the decorative thumbnail from screen readers beside the food name.
3. **Attribution & licence (`TASK-0320`, `TASK-0321`):** Product photos and catalog metadata from Open Food Facts are credited to **Open Food Facts** under **`CC BY-SA`** once on the `Foods` view and alongside the source label in search results and the log sheet.
4. **Client IP privacy trade-off (amending `ADR-0004`):** While all JSON search and barcode API traffic remains proxied exclusively through FastAPI (`world.openfoodfacts.org` never sees client IPs or search terms), direct client loading of `https://images.openfoodfacts.org/...` thumbnails exposes the **client device's IP address** (plus standard HTTP image-fetch headers and the product image path, and browser `Origin`/`Referer` on Web) to `images.openfoodfacts.org`—matching the approved direct-load trade-off for allowlisted DiceBear `9.x` avatar PNGs ([apps/api/AGENTS.md](../../../apps/api/AGENTS.md)). No Elumia user ID, email, JWT, or query parameter is ever sent to `images.openfoodfacts.org`.

### 5. Amendments to `ADR-0004` and `us-0020-nutrition-core.md`

- **[ADR-0004](ADR-0004-open-food-facts-proxy-in-process-cache-snapshots.md):**
  - *Shared tables:* Amended from zero shared tables to allow `app.food_library` (populated only from server-downloaded `lookup_barcode` responses for scanned/used foods via `app.upsert_food_library`; transient searches remain unstored).
  - *Direct client contact:* Amended so clients still never call Open Food Facts JSON APIs directly, but do load validated `https://images.openfoodfacts.org/...` product thumbnails directly.
  - *Requested fields:* `_FIELDS` gains `image_front_small_url`.
  - *Unchanged in `ADR-0004`:* Hardcoded `world.openfoodfacts.org` API proxy, `512 KiB` cap, timeouts, in-process LRU/TTL cache + singleflight + sliding-window rate guard, zero DB checkout across HTTP, nutriment normalization bounds, and immutable per-user `100g` diary/Saved Meal snapshots.
- **[us-0020-nutrition-core.md](../../designs/features/us-0020-nutrition-core.md):** Marked where `US-0040` adds `app.food_library` and `app.personal_foods`, library-first lookup/search + 30-day refresh, `GET`/`DELETE /v1/nutrition/library` for `Foods` and the Saved Meal picker, `image_url` on food candidates and diary entry responses, and `FoodThumb` + `CC BY-SA` credit.

## Consequences

- **Positive:**
  - Every scanned or used Open Food Facts food persists in `Foods` and the Saved Meal picker with its thumbnail (`AC-1`, `AC-2`, `AC-7`, `AC-9`), and past OFF foods appear after migration without poisoning the shared library (`AC-3`, `AC-8`).
  - Library-first barcode and text lookups survive Open Food Facts `503` outages for already-known foods (`AC-5`, `AC-6`) while keeping `psycopg_pool` 100% free during outbound HTTP.
- **Negative / Trade-offs:**
  - `images.openfoodfacts.org` observes end-user IP addresses for rendered product thumbnails.
  - On the first-ever log of an uncached search result, `NutritionDiaryEntryResponse.image_url` is `null` until the post-response `BackgroundTasks` download finishes (`< 1s` when OFF is reachable; visible on subsequent diary/library reads).
- **Risks and Mitigations:**
  - **Path traversal or SSRF via client `off_code` (`../x`):** Mitigated by validating `off_code` against `^([0-9]{8}|[0-9]{12,14})$` (`validate_barcode`) before any `lookup_barcode` download (`TASK-0314`).
  - **Untrusted upstream photo URLs:** Mitigated by dual FastAPI + PostgreSQL `CHECK` validation pinning `https://images.openfoodfacts.org/` with no userinfo, port, query, or fragment and `<= 500` chars, normalizing bad URLs to `None`.
  - **ILIKE wildcard injection (`%`, `_`) in library search:** Mitigated by escaping `!`, `%`, and `_` (`ESCAPE '!'`) with bound parameters (`TASK-0317`).

## Repository Impact

- **Code / Packages affected:** `supabase/migrations/` (`TASK-0310`, `TASK-0311`), `apps/api/src/api/services/{open_food_facts.py,food_catalog.py}`, `apps/api/src/api/schemas/nutrition.py`, `apps/api/src/api/routers/{nutrition_foods.py,nutrition_diary.py,saved_meals.py,nutrition_library.py}`, `apps/api/src/api/main.py`, `apps/api/tests/`, `packages/api-client/`, `apps/mobile/src/features/nutrition/`, `apps/mobile/src/ui/kit/KitScreen.tsx`. Zero new packages.
- **Data Schema / Auth / Storage:** Two new `app` tables (`app.food_library`, `app.personal_foods`) with `ENABLE` + `FORCE ROW LEVEL SECURITY` and one `SECURITY DEFINER` function (`app.upsert_food_library`, `SET search_path = ''`), gated on human approval of this ADR. No Supabase Auth or Storage changes.
- **Security:** `app` excluded from PostgREST; `elumia_api` kept zero-grant `NOINHERIT NOBYPASSRLS`; `authenticated` read-only on `app.food_library` (`USING ((SELECT auth.uid()) IS NOT NULL)`) and owner-only on `app.personal_foods` (`user_id = (SELECT auth.uid())`); strict barcode validation before outbound HTTP; strict `https://images.openfoodfacts.org/` URL allowlist.
- **Documentation to update:** [docs/INDEX.md](../../INDEX.md), [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) (Section 7), [ADR-0004](ADR-0004-open-food-facts-proxy-in-process-cache-snapshots.md), [us-0020-nutrition-core.md](../../designs/features/us-0020-nutrition-core.md), and area `README.md` contracts during `TASK-0310`–`TASK-0318`.

## Re-evaluation Triggers

- `app.food_library` grows past `100,000` rows or `ILIKE` search latency exceeds `25 ms` at p95 (evaluate `pg_trgm` GIN indexing via an approved migration).
- Open Food Facts changes its image CDN hostname away from `images.openfoodfacts.org`.
- Multi-worker ASGI deployments require durable retry semantics beyond in-process `BackgroundTasks` (`shortcut:` trigger above).
