# ProjectElumia US-0020 Technical Design: Nutrition Core & Saved Meals

> **Note (Partially Superseded / Amended):** The Observatory look and layout in Sections 4.2–4.4 are replaced by [US-0030](../../requirements/user-stories/US-0030-first-light-home.md) and [US-0032](../../requirements/user-stories/US-0032-first-light-nutrition.md). [US-0040](../../requirements/user-stories/US-0040-shared-food-library-photos.md) and [ADR-0005](../../architecture/adr/ADR-0005-shared-food-library-photos.md) (`Proposed`) further extend Nutrition with `app.food_library`, `app.personal_foods`, `GET`/`DELETE /v1/nutrition/library` for `Foods` and the Saved Meal picker, library-first lookup/search with 30-day refresh, and direct `https://images.openfoodfacts.org` thumbnails under `CC BY-SA`; the five `US-0020` tables, `FORCE RLS`, inline `per 100g` snapshots, and barcode normalization remain unchanged.

- **Author:** Alessandro Petrini
- **Status:** Approved
- **Date:** 2026-12-19
- **Related Story:** [US-0020: Nutrition Core & Saved Meals](../../requirements/user-stories/US-0020-nutrition-core.md)
- **Related Specs & ADRs:** [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) (Section 1 Phase 7 & Section 3.8), [DESIGN_SYSTEM.md](../DESIGN_SYSTEM.md) (`Approved`), [us-0004-workouts-core.md](us-0004-workouts-core.md) (`Approved`), [us-0005-workout-templates.md](us-0005-workout-templates.md) (`Approved`), [ADR-0001](../../architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md) (`Accepted`), [ADR-0002](../../architecture/adr/ADR-0002-session-persistence-web-client-contract.md) (`Accepted`), [ADR-0004](../../architecture/adr/ADR-0004-open-food-facts-proxy-in-process-cache-snapshots.md) (`Accepted`), [ADR-0005](../../architecture/adr/ADR-0005-shared-food-library-photos.md) (`Proposed`, [US-0040](../../requirements/user-stories/US-0040-shared-food-library-photos.md))

---

## Overview

This document specifies the end-to-end architecture for **`US-0020` — Nutrition Core & Saved Meals**, introducing the **Nutrition** domain pillar of ProjectElumia across PostgreSQL 17 (`supabase/`), FastAPI (`apps/api/`), the generated TypeScript SDK (`packages/api-client/`), and the cross-platform Expo / React Native client (`apps/mobile/` on iOS, Android, and Web).

Nutrition V1 tracks essential daily energy and macronutrient intake — **Calories (`kcal`)** and **3 Macronutrients (`Protein`, `Carbohydrates`, `Fat` in `g`)** — against fixed manual daily targets across four standard meal slots (`Breakfast`, `Lunch`, `Dinner`, `Snacks`) per calendar day in the user's `app.profiles.timezone`. External food text search and `EAN`/`UPC` barcode lookup run exclusively through a FastAPI Application-Plane proxy and bounded in-process cache over **Open Food Facts** ([ADR-0004](../../architecture/adr/ADR-0004-open-food-facts-proxy-in-process-cache-snapshots.md)) with zero pre-populated catalog in PostgreSQL, persisting immutable `per 100g` nutrition snapshots alongside RLS-isolated user **Custom Foods**, native `expo-camera` barcode scanning (with Web manual `EAN`/`UPC` parity), private reusable **Saved Meals** applied as independent editable copies, a 4th active **Precision Dock** tab (`Nutrition`), and a **Daily Macro/Calorie Summary** card positioned as `SEC.01 // DAILY NUTRITION` on `Home`.

## The Problem

Adding daily nutrition tracking alongside Workouts (`US-0004`, `US-0005`) and the Samsung Health Data Archive (`US-0014`, `US-0019`, `US-0018`) introduces six concrete engineering problems:

1. **Untrusted third-party food lookup under strict RLS and non-Redis constraints:** Open Food Facts enforces `10 req/min` search and `100 req/min` product rate limits and returns unvalidated community data, while `elumia_api` (`SET LOCAL ROLE authenticated` + `FORCE ROW LEVEL SECURITY`) forbids permissive `USING (true)` shared cache tables and must never hold a pooled DB connection during external HTTP calls.
2. **Historical immutability across both external and custom foods:** Editing or deleting a Custom Food—or upstream edits/outages on Open Food Facts—must never silently alter past daily calorie/macro totals or corrupt existing Saved Meals, nor lock users out of cleaning up their Custom Foods with `409` deletion blocks.
3. **Cross-platform barcode discrepancies (`UPC-A` vs. `EAN-13`):** Native iOS (`AVFoundation` inside `expo-camera`) reports 12-digit North American `UPC-A` barcodes as `0`-prefixed 13-digit `EAN-13` codes, whereas Android scanners, Web manual inputs, and product packaging often use 12 digits. Without canonical GTIN normalization, a custom food entered on Web (`012345678905`) would fail to match when scanned on iOS (`0012345678905`) or allow ambiguous duplicate custom barcodes.
4. **Timezone-aware calendar diary vs. unconfigured targets:** `"today"` on both `Nutrition` and `Home` must resolve deterministically in `app.profiles.timezone` (with safe `"UTC"` fallback), and users who have not configured daily targets yet must receive an explicit unconfigured state (`targets: null`) with zero expected-path `404` errors.
5. **Independent-copy Saved Meals & atomic slot capture:** Users must build Saved Meals from scratch or capture an already-logged meal slot ("Save slot as meal") and apply any Saved Meal to a date and slot as independent diary rows without bi-directional coupling.
6. **5-tab Precision Dock evolution & `Home` telemetry cadence:** Expanding the `(app)` Precision Dock to 4 active tabs (`Home · Workouts · Nutrition · Profile`, toward the 5-tab target with `Habits`) must prevent label truncation on 360px mobile screens and wide Web viewports, while `Home` must prioritize daily nutrition telemetry (`SEC.01`) above weekly workout telemetry (`SEC.02`) and static account preferences (`SEC.03`).

## Goals

- Satisfy `AC-1` through `AC-12` of [US-0020](../../requirements/user-stories/US-0020-nutrition-core.md) with zero coupling to or interference with Samsung Health tables (`app.health_records`, `app.external_activities`, `app.health_data_imports`, `app.health_archive_imports`).
- Create five owner-only `app.*` tables (`app.nutrition_targets`, `app.custom_foods`, `app.nutrition_diary_entries`, `app.saved_meals`, `app.saved_meal_items`) with `ENABLE` + `FORCE ROW LEVEL SECURITY`, `ON DELETE CASCADE` to `auth.users(id)`, and zero pre-populated food rows.
- Implement `OpenFoodFactsClient` and FastAPI nutrition routers per [ADR-0004](../../architecture/adr/ADR-0004-open-food-facts-proxy-in-process-cache-snapshots.md), export OpenAPI 3.1, and regenerate `@elumia/api-client` with zero manual DTO duplication.
- Deliver the `Nutrition` Precision Dock tab (`Diary | Saved Meals | Custom Foods`), `Home` `SEC.01 // DAILY NUTRITION` card, manual daily targets editor, OFF + Custom Food lookup, `expo-camera` native barcode scanner (`recordAudioAndroid: false`) with manual `EAN`/`UPC` fallback on all platforms, and Saved Meals flows across all 10 Space Themes.

## Non-Goals

- Micronutrients, fiber, sugar, sodium, alcohol macros, or glycemic metrics.
- Any pre-populated food catalog in PostgreSQL or writing products back to Open Food Facts.
- Food photos *(amended by [US-0040](../../requirements/user-stories/US-0040-shared-food-library-photos.md) / [ADR-0005](../../architecture/adr/ADR-0005-shared-food-library-photos.md): direct `https://images.openfoodfacts.org` thumbnails under `CC BY-SA`, still zero Storage copies)*, Supabase Storage buckets, or AI/vision calorie estimation.
- Multi-serving recipe yield math, multi-day meal plans, dynamic TDEE/workout target adjustments, or reading Samsung Health food records.
- Hydration/caffeine (`US-0021`), supplement protocols (`US-0022`), and multi-day nutrition trend charts.

## Resolved Open Points (Design Decisions `D1`–`D5`)

Resolved interactively with the user on `2026-12-19`:

| ID | Story Open Point | Resolved Decision | Rationale & Architectural Consequence |
| :--- | :--- | :--- | :--- |
| **`D1`** | Open Food Facts ADR & caching strategy | Author **[ADR-0004](../../architecture/adr/ADR-0004-open-food-facts-proxy-in-process-cache-snapshots.md)** (`Accepted`): FastAPI Application-Plane proxy with **bounded in-process LRU+TTL cache**, keyed singleflight `asyncio.Lock`, sliding-window upstream rate guard, zero DB checkout during external HTTP, and **zero shared `app.*` cache tables** (+ explicit multi-replica `shortcut:`). *(Partially amended by [ADR-0005](../../architecture/adr/ADR-0005-shared-food-library-photos.md) (`Proposed`) for `app.food_library`, `app.personal_foods`, and direct `images.openfoodfacts.org` thumbnails.)* | Preserves strict owner-only `FORCE RLS` without `USING (true)` policies, cross-user cache poisoning, timing side-channels, or Supabase Free plan storage bloat. |
| **`D2`** | Snapshot & custom-food schema modeling | Store **inline denormalized `per 100g` snapshot columns** directly on `app.nutrition_diary_entries` and `app.saved_meal_items`, paired with an optional composite provenance FK `(custom_food_id, user_id) REFERENCES app.custom_foods(id, user_id) ON DELETE SET NULL (custom_food_id)`. | Diary reads require zero joins; deleting entries or editing Saved Meals leaves zero orphan snapshot rows; editing or deleting a Custom Food never alters historical logs or existing Saved Meals and never blocks user cleanup with `409`. |
| **`D3`** | Barcode formats, normalization & precedence | Accept digit-only GTIN codes of exact lengths **`8`** (`EAN-8`/`UPC-E`), **`12`** (`UPC-A`), **`13`** (`EAN-13`), and **`14`** (`GTIN-14`). Normalize `12`-digit codes to `'0' \|\| barcode` (`13` chars) as the canonical comparison/uniqueness key (`12 <-> 13` alias for iOS `AVFoundation`). **User Custom Foods take short-circuit precedence** over Open Food Facts. | Eliminates iOS vs. Android/Web `UPC-A` mismatch and duplicate custom barcodes; scanning a user's Custom Food resolves immediately with zero OFF call and remains functional during OFF `503` outages. |
| **`D4`** | Numeric bounds & per-user caps | **Targets:** `calories_kcal` `INT` `500..15000`; `protein_g`, `carbs_g`, `fat_g` `NUMERIC(6,1)` `0..2000` (no forced `4P+4C+9F = kcal`). **`per 100g`:** `calories_kcal_100g` `NUMERIC(6,2)` `0..1200`; each macro `NUMERIC(5,2)` `0..100`. **Entry quantity:** `NUMERIC(7,2)` `0.1..5000` `g`. **Caps (`pg_advisory_xact_lock`):** `500` Custom Foods/user, `100` Saved Meals/user (`1..30` items/meal), `100` diary entries/user/day. | Blocks malformed upstream data and abuse while accommodating real-world nutrition label rounding, zero-carb/low-fat regimens, and Supabase Free quota limits. |
| **`D5`** | Precision Dock 5-column target & `Home` hierarchy | Align [DESIGN_SYSTEM.md](../DESIGN_SYSTEM.md) Section 5 row 5 to the **5-column target** (`Home · Workouts · Nutrition · Habits · Profile`; 4 active tabs in `US-0020`, `wideWebDock` `maxWidth: 600`, `dockCell` `paddingHorizontal: 4`). Order `Home` cards by cadence: **`SEC.01 // DAILY NUTRITION`** -> **`SEC.02 // WEEKLY TELEMETRY`** -> **`SEC.03 // ACCOUNT & THEME`**, with 1 primary `brandAmber` CTA per domain card (`+ Log Food` and `+ Log Workout`). | Surfaces daily habits/intake above weekly summaries and static settings, prevents 4/5-tab label clipping on 360px viewports, and gives both active domain pillars symmetric primary entry points. |

---

## Critical User Journeys (CUJs)

### CUJ 1: Configure Daily Targets & Monitor `Home` + `Nutrition`

- **Given:** An authenticated, onboarded user with no configured nutrition targets (`app.nutrition_targets` has no row).
- **When:** They open `Home`, view `SEC.01 // DAILY NUTRITION` (`[targets: unconfigured]`), tap `Set Targets` (or open `Nutrition` -> `Targets`), save `2200 kcal · 165g P · 230g C · 65g F`, and return to `Home`.
- **Then:** Neither `Home` nor `Nutrition` ever receives a `404`; `PUT /v1/nutrition/targets` persists the targets; both `Nutrition` (for `"today"` in `profiles.timezone`) and `Home` `SEC.01` immediately display `0 / 2200 kcal` and `0 / 165g P`, `0 / 230g C`, `0 / 65g F` in `JetBrains Mono` (`tabular-nums`).

### CUJ 2: Search Open Food Facts & Log an Immutable `100g` Snapshot

- **Given:** An authenticated user viewing `Breakfast` on `2026-12-19` in `Nutrition`.
- **When:** They tap `+ Add Food`, search `"Greek Yogurt"`, select an Open Food Facts result (`59 kcal`, `10.3g P`, `3.6g C`, `0.4g F` per `100g`), enter `170 g`, and tap `Log Food`.
- **Then:** FastAPI persists an immutable `per 100g` snapshot row in `app.nutrition_diary_entries` (`quantity_g = 170`); the diary displays derived item macros (`100 kcal · 17.5g P · 6.1g C · 0.7g F`), updates the `Breakfast` subtotal and full-day progress immediately, and preserves those exact values even if Open Food Facts later becomes unreachable (`503`) or alters the product.

### CUJ 3: Scan or Enter an `EAN`/`UPC` Barcode Across Native & Web

- **Given:** An authenticated user in the Food Lookup flow on iOS/Android (native dev build) or Web.
- **When:** On iOS/Android they tap `Scan Barcode`, grant camera-only permission, and scan `012345678905` (reported as `0012345678905` on iOS `AVFoundation`), or on Web/denied-permission fallback they enter `012345678905` manually.
- **Then:** FastAPI resolves the canonical barcode against `app.custom_foods` first (short-circuiting if matched) and otherwise queries Open Food Facts. If found, the quantity sheet opens pre-populated (`100 g` default); if not found (or if OFF only has an incomplete stub), the UI offers `Create Custom Food` pre-filled with the scanned barcode (and any stub name/brand).

### CUJ 4: Manage Private Custom Foods Without Corrupting History

- **Given:** An authenticated user who created a Custom Food (`"Homemade Granola"`, `450 kcal/100g`), logged `80 g` of it in yesterday's diary, and included `60 g` of it in a Saved Meal.
- **When:** They edit `"Homemade Granola"` to `410 kcal/100g` or delete `"Homemade Granola"`.
- **Then:** Yesterday's diary total and the existing Saved Meal retain `450 kcal/100g` (`custom_food_id` becomes `NULL` on delete via `ON DELETE SET NULL (custom_food_id)`), no `409` error blocks deletion, and future logs of an edited Custom Food use the updated `410 kcal/100g`.

### CUJ 5: Capture a Meal Slot as a Saved Meal & Apply as an Independent Copy

- **Given:** An authenticated user with 3 logged items in today's `Breakfast` slot.
- **When:** They tap `Save as Meal` on `Breakfast`, name it `"Standard Breakfast"`, navigate to tomorrow's `Lunch`, and apply `"Standard Breakfast"`.
- **Then:** Three new independent `app.nutrition_diary_entries` rows are inserted into tomorrow's `Lunch`; editing the gram quantity or deleting one of tomorrow's `Lunch` rows leaves `"Standard Breakfast"` and today's `Breakfast` untouched, and later deleting `"Standard Breakfast"` leaves all logged diary days untouched.

---

## System Architecture & Data Flow

```mermaid
flowchart LR
    subgraph Mobile["apps/mobile (iOS, Android, Web SPA)"]
        Dock["(app)/_layout.tsx\nPrecision Dock: Home · Workouts · Nutrition · Profile"]
        Home["(app)/home.tsx\nSEC.01 Daily Nutrition · SEC.02 Weekly Workouts · SEC.03 Account"]
        Nutr["(app)/nutrition/*\nDiary (4 slots) · Lookup · Scanner · Saved Meals · Custom Foods"]
        Scanner["expo-camera (iOS/Android)\nManual EAN/UPC input (All/Web)"]
        SDK["@elumia/api-client\nGenerated OpenAPI 3.1 SDK"]
    end

    subgraph API["apps/api (FastAPI + psycopg_pool + httpx)"]
        Auth["ES256 JWKS Verification\nget_current_user"]
        FoodRouter["routers/nutrition_foods.py\nCustom Foods CRUD + Barcode + OFF Search"]
        DiaryRouter["routers/nutrition_diary.py\nTargets + Diary CRUD + Daily Summary"]
        MealsRouter["routers/saved_meals.py\nSaved Meals CRUD + From-Slot + Apply"]
        OFFClient["services/open_food_facts.py\nBounded LRU/TTL Cache + Singleflight + Rate Guard"]
    end

    subgraph External["External Third-Party"]
        OFF["world.openfoodfacts.org\nHTTPS Read-Only (No DB conn held)"]
    end

    subgraph DB["supabase/ (PostgreSQL 17 · app schema · FORCE RLS)"]
        Targets["app.nutrition_targets"]
        Custom["app.custom_foods"]
        Entries["app.nutrition_diary_entries\nInline 100g Snapshots"]
        Meals["app.saved_meals +\napp.saved_meal_items (Inline 100g Snapshots)"]
    end

    Dock --> Home
    Dock --> Nutr
    Nutr --> Scanner
    Home --> SDK
    Nutr --> SDK
    SDK -->|"Bearer ES256 JWT"| Auth
    Auth --> FoodRouter
    Auth --> DiaryRouter
    Auth --> MealsRouter
    FoodRouter -->|"No DB checkout"| OFFClient
    OFFClient -->|"HTTPS + 512 KiB cap"| OFF
    FoodRouter -->|"SET LOCAL ROLE authenticated"| Custom
    DiaryRouter -->|"SET LOCAL ROLE authenticated"| Targets
    DiaryRouter -->|"SET LOCAL ROLE authenticated"| Entries
    MealsRouter -->|"SET LOCAL ROLE authenticated"| Meals
    MealsRouter -->|"Apply / From-Slot"| Entries
```

---

## 1. Database & Migration Layer (`supabase/`)

One additive, passwordless SQL migration is introduced:

- `supabase/migrations/20261220000001_create_nutrition_schema_and_rls.sql` *(or next monotonic timestamp if another migration merges first)*.

Zero rows are seeded (`AC-4`). Every table lives in `app` (excluded from PostgREST), revokes all privileges from `PUBLIC`, `anon`, `authenticated`, and `elumia_api`, grants only explicit DML privileges to `authenticated`, and enables both `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY`.

### 1.1 Schema Definitions

#### `app.nutrition_targets`

Lazy 1:1 row per user (`user_id` is the `PRIMARY KEY`, matching `app.profiles` so unconfigured users simply have zero rows and never trigger `404`):

```sql
CREATE TABLE app.nutrition_targets (
    user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    calories_kcal INTEGER NOT NULL,
    protein_g NUMERIC(6, 1) NOT NULL,
    carbs_g NUMERIC(6, 1) NOT NULL,
    fat_g NUMERIC(6, 1) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT nutrition_targets_calories_check CHECK (
        calories_kcal BETWEEN 500 AND 15000
    ),
    CONSTRAINT nutrition_targets_protein_check CHECK (
        protein_g >= 0 AND protein_g <= 2000
    ),
    CONSTRAINT nutrition_targets_carbs_check CHECK (
        carbs_g >= 0 AND carbs_g <= 2000
    ),
    CONSTRAINT nutrition_targets_fat_check CHECK (
        fat_g >= 0 AND fat_g <= 2000
    )
);

CREATE TRIGGER set_app_nutrition_targets_updated_at
    BEFORE UPDATE ON app.nutrition_targets
    FOR EACH ROW
    EXECUTE FUNCTION app.set_updated_at();
```

#### `app.custom_foods`

Private per-user food definitions with canonical `12 <-> 13` barcode uniqueness (`D3`):

```sql
CREATE TABLE app.custom_foods (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    brand TEXT,
    barcode TEXT,
    calories_kcal_100g NUMERIC(6, 2) NOT NULL,
    protein_g_100g NUMERIC(5, 2) NOT NULL,
    carbs_g_100g NUMERIC(5, 2) NOT NULL,
    fat_g_100g NUMERIC(5, 2) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT custom_foods_id_user_uq UNIQUE (id, user_id),
    CONSTRAINT custom_foods_name_length_check CHECK (
        char_length(btrim(name)) BETWEEN 1 AND 120
    ),
    CONSTRAINT custom_foods_brand_length_check CHECK (
        brand IS NULL OR char_length(btrim(brand)) BETWEEN 1 AND 80
    ),
    CONSTRAINT custom_foods_barcode_format_check CHECK (
        barcode IS NULL OR barcode ~ '^([0-9]{8}|[0-9]{12,14})$'
    ),
    CONSTRAINT custom_foods_calories_100g_check CHECK (
        calories_kcal_100g >= 0 AND calories_kcal_100g <= 1200
    ),
    CONSTRAINT custom_foods_protein_100g_check CHECK (
        protein_g_100g >= 0 AND protein_g_100g <= 100
    ),
    CONSTRAINT custom_foods_carbs_100g_check CHECK (
        carbs_g_100g >= 0 AND carbs_g_100g <= 100
    ),
    CONSTRAINT custom_foods_fat_100g_check CHECK (
        fat_g_100g >= 0 AND fat_g_100g <= 100
    )
);

-- Prevents duplicate custom food names (case-insensitive, trimmed) per user when brand is equal/absent.
CREATE UNIQUE INDEX custom_foods_user_name_brand_uq
    ON app.custom_foods (
        user_id,
        lower(btrim(name)),
        COALESCE(lower(btrim(brand)), '')
    );

-- Normalizes 12-digit UPC-A ('012345678905') to 13-digit EAN-13 ('0012345678905') so
-- iOS AVFoundation and Android/Web cannot create ambiguous duplicate barcodes and barcode
-- lookups use a single O(log N) index scan.
CREATE UNIQUE INDEX custom_foods_user_canonical_barcode_uq
    ON app.custom_foods (
        user_id,
        (CASE WHEN char_length(barcode) = 12 THEN '0' || barcode ELSE barcode END)
    )
    WHERE barcode IS NOT NULL;

CREATE TRIGGER set_app_custom_foods_updated_at
    BEFORE UPDATE ON app.custom_foods
    FOR EACH ROW
    EXECUTE FUNCTION app.set_updated_at();
```

#### `app.nutrition_diary_entries`

Daily logged food items with inline `per 100g` snapshots (`D2`):

```sql
CREATE TABLE app.nutrition_diary_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    entry_date DATE NOT NULL,
    meal_slot TEXT NOT NULL,
    source_type TEXT NOT NULL,
    custom_food_id UUID,
    off_code TEXT,
    food_name TEXT NOT NULL,
    brand TEXT,
    barcode TEXT,
    calories_kcal_100g NUMERIC(6, 2) NOT NULL,
    protein_g_100g NUMERIC(5, 2) NOT NULL,
    carbs_g_100g NUMERIC(5, 2) NOT NULL,
    fat_g_100g NUMERIC(5, 2) NOT NULL,
    quantity_g NUMERIC(7, 2) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT nutrition_diary_entries_custom_food_owner_fk
        FOREIGN KEY (custom_food_id, user_id)
        REFERENCES app.custom_foods (id, user_id)
        ON DELETE SET NULL (custom_food_id),
    CONSTRAINT nutrition_diary_entries_date_bounds_check CHECK (
        entry_date BETWEEN DATE '2000-01-01' AND DATE '2100-12-31'
    ),
    CONSTRAINT nutrition_diary_entries_meal_slot_check CHECK (
        meal_slot IN ('breakfast', 'lunch', 'dinner', 'snacks')
    ),
    CONSTRAINT nutrition_diary_entries_source_provenance_check CHECK (
        (source_type = 'open_food_facts'
            AND custom_food_id IS NULL
            AND off_code IS NOT NULL
            AND char_length(btrim(off_code)) BETWEEN 1 AND 64)
        OR (source_type = 'custom' AND off_code IS NULL)
    ),
    CONSTRAINT nutrition_diary_entries_food_name_check CHECK (
        char_length(btrim(food_name)) BETWEEN 1 AND 120
    ),
    CONSTRAINT nutrition_diary_entries_brand_check CHECK (
        brand IS NULL OR char_length(btrim(brand)) BETWEEN 1 AND 80
    ),
    CONSTRAINT nutrition_diary_entries_barcode_check CHECK (
        barcode IS NULL OR barcode ~ '^([0-9]{8}|[0-9]{12,14})$'
    ),
    CONSTRAINT nutrition_diary_entries_calories_100g_check CHECK (
        calories_kcal_100g >= 0 AND calories_kcal_100g <= 1200
    ),
    CONSTRAINT nutrition_diary_entries_protein_100g_check CHECK (
        protein_g_100g >= 0 AND protein_g_100g <= 100
    ),
    CONSTRAINT nutrition_diary_entries_carbs_100g_check CHECK (
        carbs_g_100g >= 0 AND carbs_g_100g <= 100
    ),
    CONSTRAINT nutrition_diary_entries_fat_100g_check CHECK (
        fat_g_100g >= 0 AND fat_g_100g <= 100
    ),
    CONSTRAINT nutrition_diary_entries_quantity_g_check CHECK (
        quantity_g >= 0.1 AND quantity_g <= 5000
    )
);

CREATE INDEX nutrition_diary_entries_user_date_order_idx
    ON app.nutrition_diary_entries (user_id, entry_date, created_at ASC, id ASC);

CREATE INDEX nutrition_diary_entries_custom_food_idx
    ON app.nutrition_diary_entries (custom_food_id, user_id)
    WHERE custom_food_id IS NOT NULL;

CREATE TRIGGER set_app_nutrition_diary_entries_updated_at
    BEFORE UPDATE ON app.nutrition_diary_entries
    FOR EACH ROW
    EXECUTE FUNCTION app.set_updated_at();
```

#### `app.saved_meals` & `app.saved_meal_items`

Private reusable meal templates with inline `per 100g` item snapshots (`D2`, `D4`):

```sql
CREATE TABLE app.saved_meals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT saved_meals_id_user_uq UNIQUE (id, user_id),
    CONSTRAINT saved_meals_name_length_check CHECK (
        char_length(btrim(name)) BETWEEN 1 AND 80
    )
);

CREATE UNIQUE INDEX saved_meals_user_name_uq
    ON app.saved_meals (user_id, lower(btrim(name)));

CREATE TRIGGER set_app_saved_meals_updated_at
    BEFORE UPDATE ON app.saved_meals
    FOR EACH ROW
    EXECUTE FUNCTION app.set_updated_at();

CREATE TABLE app.saved_meal_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    saved_meal_id UUID NOT NULL,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    item_order INTEGER NOT NULL,
    source_type TEXT NOT NULL,
    custom_food_id UUID,
    off_code TEXT,
    food_name TEXT NOT NULL,
    brand TEXT,
    barcode TEXT,
    calories_kcal_100g NUMERIC(6, 2) NOT NULL,
    protein_g_100g NUMERIC(5, 2) NOT NULL,
    carbs_g_100g NUMERIC(5, 2) NOT NULL,
    fat_g_100g NUMERIC(5, 2) NOT NULL,
    quantity_g NUMERIC(7, 2) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT saved_meal_items_meal_owner_fk
        FOREIGN KEY (saved_meal_id, user_id)
        REFERENCES app.saved_meals (id, user_id)
        ON DELETE CASCADE,
    CONSTRAINT saved_meal_items_custom_food_owner_fk
        FOREIGN KEY (custom_food_id, user_id)
        REFERENCES app.custom_foods (id, user_id)
        ON DELETE SET NULL (custom_food_id),
    CONSTRAINT saved_meal_items_position_uq
        UNIQUE (saved_meal_id, item_order),
    CONSTRAINT saved_meal_items_order_check CHECK (
        item_order BETWEEN 0 AND 29
    ),
    CONSTRAINT saved_meal_items_source_provenance_check CHECK (
        (source_type = 'open_food_facts'
            AND custom_food_id IS NULL
            AND off_code IS NOT NULL
            AND char_length(btrim(off_code)) BETWEEN 1 AND 64)
        OR (source_type = 'custom' AND off_code IS NULL)
    ),
    CONSTRAINT saved_meal_items_food_name_check CHECK (
        char_length(btrim(food_name)) BETWEEN 1 AND 120
    ),
    CONSTRAINT saved_meal_items_brand_check CHECK (
        brand IS NULL OR char_length(btrim(brand)) BETWEEN 1 AND 80
    ),
    CONSTRAINT saved_meal_items_barcode_check CHECK (
        barcode IS NULL OR barcode ~ '^([0-9]{8}|[0-9]{12,14})$'
    ),
    CONSTRAINT saved_meal_items_calories_100g_check CHECK (
        calories_kcal_100g >= 0 AND calories_kcal_100g <= 1200
    ),
    CONSTRAINT saved_meal_items_protein_100g_check CHECK (
        protein_g_100g >= 0 AND protein_g_100g <= 100
    ),
    CONSTRAINT saved_meal_items_carbs_100g_check CHECK (
        carbs_g_100g >= 0 AND carbs_g_100g <= 100
    ),
    CONSTRAINT saved_meal_items_fat_100g_check CHECK (
        fat_g_100g >= 0 AND fat_g_100g <= 100
    ),
    CONSTRAINT saved_meal_items_quantity_g_check CHECK (
        quantity_g >= 0.1 AND quantity_g <= 5000
    )
);

CREATE INDEX saved_meal_items_user_id_idx
    ON app.saved_meal_items (user_id);

CREATE INDEX saved_meal_items_custom_food_idx
    ON app.saved_meal_items (custom_food_id, user_id)
    WHERE custom_food_id IS NOT NULL;
```

**Schema & Referential Integrity Notes:**

- **Why `source_type = 'custom'` allows `custom_food_id IS NULL`:** When a user deletes a row in `app.custom_foods`, PostgreSQL 17 executes `ON DELETE SET NULL (custom_food_id)` on both `app.nutrition_diary_entries` and `app.saved_meal_items`, leaving `user_id` intact, `source_type = 'custom'`, and `off_code IS NULL`. Requiring `custom_food_id IS NOT NULL` inside the `CHECK` constraint would cause `DELETE FROM app.custom_foods` to fail with a `check_violation`. On initial API creation of a new custom entry, Pydantic requires `custom_food_id` (unless copying an existing diary entry/Saved Meal item whose custom food was already deleted).
- **Composite ownership FKs:** Foreign key checks bypass RLS, so `(custom_food_id, user_id)` and `(saved_meal_id, user_id)` guarantee at the database constraint layer that no row can ever point to another user's Custom Food or Saved Meal.
- **Zero `RESTRICT` hazard on `DELETE FROM auth.users`:** Every table references `auth.users(id) ON DELETE CASCADE` and uses `ON DELETE SET NULL (custom_food_id)` (never `ON DELETE RESTRICT`), so deleting a user from `auth.users` cascades cleanly in any table evaluation order without requiring a `SECURITY DEFINER` cleanup trigger.

### 1.2 `FORCE ROW LEVEL SECURITY` Policies & Grants

For each of the five tables (`app.nutrition_targets`, `app.custom_foods`, `app.nutrition_diary_entries`, `app.saved_meals`, `app.saved_meal_items`):

- `REVOKE ALL ON TABLE app.<table> FROM PUBLIC, anon, authenticated, elumia_api;`
- `ALTER TABLE app.<table> ENABLE ROW LEVEL SECURITY;`
- `ALTER TABLE app.<table> FORCE ROW LEVEL SECURITY;`

| Table | Grants to `authenticated` | `SELECT` / `DELETE` `USING` | `INSERT` `WITH CHECK` | `UPDATE` `USING` + `WITH CHECK` |
| :--- | :--- | :--- | :--- | :--- |
| **`app.nutrition_targets`** | `SELECT, INSERT, UPDATE, DELETE` | `user_id = (SELECT auth.uid())` | `user_id = (SELECT auth.uid())` | `user_id = (SELECT auth.uid())` |
| **`app.custom_foods`** | `SELECT, INSERT, UPDATE, DELETE` | `user_id = (SELECT auth.uid())` | `user_id = (SELECT auth.uid())` | `user_id = (SELECT auth.uid())` |
| **`app.nutrition_diary_entries`** | `SELECT, INSERT, UPDATE, DELETE` | `user_id = (SELECT auth.uid())` | `user_id = (SELECT auth.uid())` | `user_id = (SELECT auth.uid())` |
| **`app.saved_meals`** | `SELECT, INSERT, UPDATE, DELETE` | `user_id = (SELECT auth.uid())` | `user_id = (SELECT auth.uid())` | `user_id = (SELECT auth.uid())` |
| **`app.saved_meal_items`** | `SELECT, INSERT, UPDATE, DELETE` | `user_id = (SELECT auth.uid())` | `user_id = (SELECT auth.uid())` | `user_id = (SELECT auth.uid())` |

- `UPDATE` is granted and owner-policed on `app.saved_meal_items` as well so `ON DELETE SET NULL (custom_food_id)` succeeds under every PostgreSQL role setup even when `FORCE ROW LEVEL SECURITY` is active; application edits to Saved Meals still replace items atomically via `DELETE` + `INSERT`.
- Every policy uses `(SELECT auth.uid())` for InitPlan evaluation per [supabase/AGENTS.md](../../../supabase/AGENTS.md).

### 1.3 Rollout & Rollback

- **Rollout:** Apply migration -> deploy FastAPI -> regenerate `@elumia/api-client` -> deploy mobile/Web. Existing endpoints remain untouched.
- **Rollback:** `DROP TABLE app.saved_meal_items, app.saved_meals, app.nutrition_diary_entries, app.custom_foods, app.nutrition_targets;` (permanently deletes nutrition data only; profiles, workouts, workout templates, and Samsung Health archive tables are completely unaffected).

---

## 2. Backend API Layer (`apps/api/`)

### 2.1 Error Taxonomy, Configuration & `lifespan` Wiring

- **`apps/api/src/api/schemas/errors.py`:** Add `ExternalServiceUnavailableError(ApiError)` returning HTTP `503` with `code = "external_service_unavailable"` and default message `"External food catalog service is temporarily unavailable."` (distinct from `AuthServiceUnavailableError`'s `auth_service_unavailable`, so mobile/Web clients never confuse an Open Food Facts outage with an authentication verification outage).
- **`apps/api/src/api/config.py` (`OffSettings`):** Define a standalone `OffSettings(BaseSettings)` (matching `CorsSettings` at `config.py:4`, with every field carrying a safe default so zero `.env` variables are required for local dev, `export_openapi.py`, or existing zero-env CI unit tests that pre-inject only `jwks_client` and `db_pool`):
  - `off_base_url: str = "https://world.openfoodfacts.org"` — validated via `urllib.parse.urlsplit` to enforce `scheme == "https"`, `hostname in {"world.openfoodfacts.org", "world.openfoodfacts.net"}`, `username is None and password is None`, `port in {None, 443}`, `path in {"", "/"}`, and empty `query` and `fragment` (normalized without trailing slash so misconfiguration cannot introduce SSRF).
  - `off_user_agent: str = "ProjectElumia/0.1 (+https://github.com/Alessandrop919/ProjectElumia)"`
  - `off_connect_timeout_seconds: float = 3.0`
  - `off_read_timeout_seconds: float = 5.0`
  - `off_barcode_cache_ttl_seconds: int = 86400`
  - `off_negative_cache_ttl_seconds: int = 900`
  - `off_search_cache_ttl_seconds: int = 900`
- **`apps/api/src/api/main.py` (`lifespan`) & `get_off_client` dependency:**
  - Leave `if not (preinjected_jwks and preinjected_pool) and settings is None:` untouched so existing offline `TestClient` unit suites never instantiate `Settings()`.
  - When `getattr(app.state, "off_client", None) is None`, construct `created_off = OpenFoodFactsClient.from_settings(OffSettings())`, assign `app.state.off_client = created_off`, and close/delete it on `lifespan` exit.
  - Expose `get_off_client(request: Request) -> OpenFoodFactsClient` raising `ExternalServiceUnavailableError` (`503`) if `getattr(request.app.state, "off_client", None)` is `None` (e.g., under `httpx.ASGITransport` tests that bypass `lifespan` without pre-injecting `off_client`, matching `get_current_user` in `auth/dependencies.py`).
  - Register `nutrition_foods_router`, `nutrition_diary_router`, and `saved_meals_router`.

### 2.2 `OpenFoodFactsClient` (`apps/api/src/api/services/open_food_facts.py`)

Implements [ADR-0004](../../architecture/adr/ADR-0004-open-food-facts-proxy-in-process-cache-snapshots.md) over `httpx.AsyncClient(follow_redirects=False, ...)`:

1. **Canonical barcode helpers:**
   - `validate_barcode(raw: str) -> str`: strips whitespace and validates `^([0-9]{8}|[0-9]{12,14})$` (raising `422` if invalid).
   - `canonical_barcode_key(barcode: str) -> str`: returns `'0' + barcode` when `len(barcode) == 12`, else `barcode`.
   - `off_barcode_candidates(barcode: str) -> tuple[str, ...]`:
     - length `12`: `(barcode, '0' + barcode)`
     - length `13` starting with `'0'`: `(barcode, barcode[1:])`
     - length `8` or non-zero-prefixed `13` or `14`: `(barcode,)`
2. **Bounded LRU + TTL caches & singleflight:**
   - Barcode cache (`OrderedDict`, `max_entries=1024`, keyed by `canonical_barcode_key(barcode)`): caches `BarcodeLookupCacheEntry(food: NormalizedOffFood | None, prefill_name: str | None, prefill_brand: str | None, expires_at: float)` with `24h` TTL when `food is not None` and `15m` TTL when `food is None`.
   - Search cache (`OrderedDict`, `max_entries=512`, keyed by `(" ".join(q.strip().lower().split()), limit)`): caches `tuple[NormalizedOffFood, ...]` with `15m` TTL.
   - Singleflight lock map `_inflight_locks: dict[str, tuple[asyncio.Lock, int]]`: deduplicates concurrent cache misses on the same key. Each waiter **re-checks the TTL cache immediately after acquiring `async with lock:` and before touching the sliding-window rate guard** so coalesced concurrent misses consume zero extra rate-guard tokens; the lock entry is removed when the reference count drops to `0` inside `finally:`.
3. **Sliding-window rate guard & HTTP execution:**
   - Separate `collections.deque[float]` monotonic timestamps for product (`<= 90` upstream calls / `60s`) and search (`<= 9` upstream calls / `60s`). Cache hits consume **zero** upstream budget. When an uncached upstream HTTP call would exceed the window budget, raise `ExternalServiceUnavailableError` (`503`) immediately.
   - Outbound endpoints (`follow_redirects=False`):
     - Barcode: `GET /api/v2/product/{candidate}?fields=code,product_name,brands,nutriments`. When `off_barcode_candidates(barcode)` yields two `12 <-> 13` alias candidates and candidate 1 returns either `not_found` (`404` / `status == 0`) **or** an incomplete stub (`status == 1` lacking valid `per 100g` macros), query candidate 2 as well—returning candidate 2 if complete, or falling back to candidate 1's `prefill_name` / `prefill_brand` stub metadata before caching a `15m` negative entry.
     - Search: `GET /cgi/search.pl?search_terms={q}&search_simple=1&action=process&json=1&page=1&page_size={fetch_size}&fields=code,product_name,brands,nutriments` (where `fetch_size = min(max(limit * 2, 20), 40)` so incomplete community records filtered out during normalization still yield up to `limit` valid items).
   - Stream response chunks via `response.aiter_bytes()` up to `524_288` bytes (`512 KiB`). Timeout, network error, redirect (`3xx`), HTTP `429` or `>= 500`, unexpected non-`200`/`404` status, body `> 512 KiB`, or invalid JSON raises `ExternalServiceUnavailableError` (`503`).
4. **Nutriment normalization (`normalize_off_product`):**
   - **Code vs. Barcode separation:** Require `isinstance(raw_code, (str, int)) and not isinstance(raw_code, bool)`, then validate `off_code = str(raw_code).strip()` has length `1..64` with zero ASCII control characters (`\x00-\x1f`, `\x7f`); otherwise skip the product. Set `barcode = off_code` **only** when `off_code` matches `^([0-9]{8}|[0-9]{12,14})$`, and `barcode = None` otherwise (so valid OFF search items with PLUs or non-GTIN codes remain loggable without violating `barcode` constraints).
   - **Name & Brand:** Extract trimmed `product_name` stripped of control characters (truncate cleanly to `120` chars and right-strip; if empty, product is unloggable). Extract optional `brand` as the **first non-empty trimmed token** in `brands.split(",")` stripped of control characters (truncated to `80` chars and right-stripped; `None` if no non-empty token exists).
   - **Numeric helper (`_parse_finite_decimal`):** Explicitly reject `bool` (`isinstance(val, bool)`), `None`, `""`, `NaN`, and `Infinity` across **both** energy and macro fields before converting `int | float | str` to `Decimal`.
   - **Energy & Macros (`per 100g`):**
     - `kcal`: `_parse_finite_decimal(nutriments.get("energy-kcal_100g"))`; else if `_parse_finite_decimal(nutriments.get("energy-kj_100g"))` (or `energy_100g` when `str(nutriments.get("energy_unit", "")).strip().lower() == "kj"`) is present, compute `kj / Decimal("4.184")`.
     - `protein`, `carbs`, `fat`: require all three keys `proteins_100g`, `carbohydrates_100g`, `fat_100g` to parse via `_parse_finite_decimal` (**never** default missing macros to `0`).
     - Round each to `2` decimals (`ROUND_HALF_UP`) and verify `0 <= kcal <= 1200` and `0 <= macro <= 100` for all three macros.
   - In text search, skip any product failing `off_code`, `product_name`, or nutriment rules (deduplicating by `off_code` and truncating to `limit`).
   - In barcode lookup, if OFF returns `status == 1` with a non-empty `product_name` that fails nutriment completeness, return `food = None` with `prefill_name` and `prefill_brand` populated so the client can pre-fill Custom Food creation (`AC-7`).

### 2.3 Endpoint Surface & OpenAPI Operations

All endpoints require `get_current_user` (`ES256` JWT) and use `ConfigDict(extra="forbid")` on request models.

| Router | Method & Path | `operation_id` | Status | DB / Upstream Behavior |
| :--- | :--- | :--- | :--- | :--- |
| **`nutrition_diary.py`** | `GET /v1/nutrition/targets` | `getNutritionTargets` | `200` | `AuthenticatedDb`; returns `{ configured: bool, targets: NutritionTargetsResponse \| null }` (never `404`) |
| **`nutrition_diary.py`** | `PUT /v1/nutrition/targets` | `upsertNutritionTargets` | `200` | `AuthenticatedDb`; `INSERT ... ON CONFLICT (user_id) DO UPDATE` |
| **`nutrition_diary.py`** | `GET /v1/nutrition/summary` | `getNutritionDailySummary` | `200` | `AuthenticatedDb`; resolves `"today"` in validated `profiles.timezone` (`"UTC"` fallback) for `Home` `SEC.01` |
| **`nutrition_diary.py`** | `GET /v1/nutrition/diary` | `getNutritionDiaryDay` | `200` | `AuthenticatedDb`; `?date=YYYY-MM-DD` (defaults to `"today"` in `profiles.timezone`); returns targets, day totals, and 4 meal slots |
| **`nutrition_diary.py`** | `POST /v1/nutrition/diary/entries` | `createNutritionDiaryEntry` | `201` | `AuthenticatedDb`; advisory lock on `(user_id, entry_date)` enforcing `<= 100` entries/day; snapshots custom food or validated OFF payload |
| **`nutrition_diary.py`** | `PUT /v1/nutrition/diary/entries/{entry_id}` | `updateNutritionDiaryEntry` | `200` | `AuthenticatedDb`; updates `quantity_g` and/or `meal_slot` (`404` if missing/other user) |
| **`nutrition_diary.py`** | `DELETE /v1/nutrition/diary/entries/{entry_id}` | `deleteNutritionDiaryEntry` | `204` | `AuthenticatedDb`; deletes entry (`404` if missing/other user) |
| **`nutrition_foods.py`** | `GET /v1/nutrition/custom-foods` | `listCustomFoods` | `200` | `AuthenticatedDb`; `?search=&limit=50&offset=0` (`1 <= limit <= 100`, `0 <= offset <= 500`), ordered `updated_at DESC, id DESC` |
| **`nutrition_foods.py`** | `POST /v1/nutrition/custom-foods` | `createCustomFood` | `201` | `AuthenticatedDb`; advisory lock enforcing `<= 500` custom foods/user; `409` on duplicate `(name, brand)` or canonical barcode |
| **`nutrition_foods.py`** | `PUT /v1/nutrition/custom-foods/{food_id}` | `updateCustomFood` | `200` | `AuthenticatedDb`; updates custom food (`404` if missing, `409` on duplicate name/brand or canonical barcode) |
| **`nutrition_foods.py`** | `DELETE /v1/nutrition/custom-foods/{food_id}` | `deleteCustomFood` | `204` | `AuthenticatedDb`; deletes custom food (`ON DELETE SET NULL` preserves historical diary & Saved Meal snapshots) |
| **`nutrition_foods.py`** | `GET /v1/nutrition/foods/search` | `searchOpenFoodFacts` | `200` | **No `AuthenticatedDb`** (`get_current_user` + `get_off_client` only); `?q=<trimmed 2..80 chars>&limit=20` (`1 <= limit <= 25`); `503` on OFF outage |
| **`nutrition_foods.py`** | `GET /v1/nutrition/foods/barcode/{barcode}` | `lookupFoodByBarcode` | `200` | **Does NOT inject `AuthenticatedDb`**; opens `asynccontextmanager(get_authenticated_db)(request, user)` solely to query `app.custom_foods` with `barcode IS NOT NULL AND (CASE WHEN char_length(barcode) = 12 THEN '0' \|\| barcode ELSE barcode END) = %s` (matching the partial expression index) and **closes the DB block** before calling `off_client` if unmatched (`503` on OFF outage) |
| **`saved_meals.py`** | `GET /v1/nutrition/saved-meals` | `listSavedMeals` | `200` | `AuthenticatedDb`; returns user's Saved Meals (`<= 100`) with computed per-meal macro totals and item count, ordered `updated_at DESC, id DESC` |
| **`saved_meals.py`** | `POST /v1/nutrition/saved-meals` | `createSavedMeal` | `201` | `AuthenticatedDb`; advisory lock enforcing `<= 100` Saved Meals/user; `1..30` items (`409` on duplicate name) |
| **`saved_meals.py`** | `POST /v1/nutrition/saved-meals/from-slot` | `createSavedMealFromSlot` | `201` | `AuthenticatedDb`; atomically copies snapshots + quantities from `(entry_date, meal_slot)` (`422` if slot has `0` entries or `> 30` entries; `409` on duplicate name or `> 100` meals) |
| **`saved_meals.py`** | `GET /v1/nutrition/saved-meals/{meal_id}` | `getSavedMeal` | `200` | `AuthenticatedDb`; returns Saved Meal detail + ordered items (`404` if missing) |
| **`saved_meals.py`** | `PUT /v1/nutrition/saved-meals/{meal_id}` | `updateSavedMeal` | `200` | `AuthenticatedDb`; locks meal `FOR UPDATE`, updates name, replaces items (`404` if missing, `409` on duplicate name) |
| **`saved_meals.py`** | `DELETE /v1/nutrition/saved-meals/{meal_id}` | `deleteSavedMeal` | `204` | `AuthenticatedDb`; deletes Saved Meal and cascades its items without touching diary entries (`404` if missing) |
| **`saved_meals.py`** | `POST /v1/nutrition/saved-meals/{meal_id}/apply` | `applySavedMeal` | `201` | `AuthenticatedDb`; locks `SELECT id FROM app.saved_meals WHERE id = %s FOR SHARE` (`404` if missing), reads `app.saved_meal_items`, acquires advisory lock on `(user_id, entry_date)` checking `existing_count + meal_item_count <= 100`, inserts independent diary entry copies into `(entry_date, meal_slot)`, returns updated `NutritionDiaryDayResponse` |

### 2.4 Request/Response Contracts, Validation & Derived Math

- **Common validation invariants (`schemas/nutrition.py`):**
  - Every request DTO sets `model_config = ConfigDict(extra="forbid")`.
  - `MealSlot = Literal["breakfast", "lunch", "dinner", "snacks"]`; `FoodSourceType = Literal["open_food_facts", "custom"]`.
  - **Date bounds:** Every `date` / `entry_date` query or body parameter validates `date(2000, 1, 1) <= value <= date(2100, 12, 31)` (matching `nutrition_diary_entries_date_bounds_check` so out-of-range dates return `422 validation_error`, never `500 CheckViolation`).
  - **String & barcode hygiene:** Required strings (`name`, `food_name`, `off_code`, search `q`) are trimmed, reject ASCII control characters (`\x00-\x1f`, `\x7f`), and enforce exact length bounds (`name`: `1..80` on Saved Meals, `1..120` on Custom Foods; `food_name`: `1..120`; `off_code`: `1..64`; `q`: `2..80` after `.strip()`). Optional `brand` (`1..80` after trim) and `barcode` (`^([0-9]{8}|[0-9]{12,14})$` after trim) normalize empty/whitespace-only strings to `None` before validation.
  - **Derived macro math:** All derived item, slot, Saved Meal, and daily consumed metrics (`NutritionTotalsResponse`) compute exact `Decimal` products (`quantity_g * metric_100g / Decimal(100)`), sum unrounded `Decimal` contributions for slot/meal/day rollups, and return `float` values rounded to `1` decimal (`ROUND_HALF_UP`). Headline UI surfaces format `kcal` via `Math.round(calories_kcal)`.
- **Complete OpenAPI Request & Response DTO Specifications (`schemas/nutrition.py`):**
  - **`NutritionTargetsWriteRequest`:** `{ calories_kcal: int (500..15000), protein_g: float (0..2000, max 1 dec), carbs_g: float (0..2000, max 1 dec), fat_g: float (0..2000, max 1 dec) }`.
  - **`NutritionTargetsResponse`:** `{ calories_kcal: int, protein_g: float, carbs_g: float, fat_g: float, created_at: datetime, updated_at: datetime }`.
  - **`NutritionTargetsEnvelopeResponse` (`GET /v1/nutrition/targets`):** `{ configured: bool, targets: NutritionTargetsResponse | None }`.
  - **`NutritionTotalsResponse`:** `{ calories_kcal: float, protein_g: float, carbs_g: float, fat_g: float }`.
  - **`NutritionSnapshotFields`:** `{ food_name: str (1..120), brand: str | None (1..80), barcode: str | None, calories_kcal_100g: float (0..1200, max 2 dec), protein_g_100g: float (0..100, max 2 dec), carbs_g_100g: float (0..100, max 2 dec), fat_g_100g: float (0..100, max 2 dec) }`.
  - **`CustomFoodWriteRequest`:** `{ name: str (1..120), brand: str | None = None, barcode: str | None = None, calories_kcal_100g: float (0..1200), protein_g_100g: float (0..100), carbs_g_100g: float (0..100), fat_g_100g: float (0..100) }`.
  - **`CustomFoodResponse`:** `{ id: UUID, name: str, brand: str | None, barcode: str | None, calories_kcal_100g: float, protein_g_100g: float, carbs_g_100g: float, fat_g_100g: float, created_at: datetime, updated_at: datetime }`.
  - **`CustomFoodListResponse` (`GET /v1/nutrition/custom-foods`):** `{ items: list[CustomFoodResponse], total: int, limit: int, offset: int, has_more: bool }`.
  - **`FoodCandidateResponse`:** `{ source_type: FoodSourceType, custom_food_id: UUID | None, off_code: str | None, food_name: str, brand: str | None, barcode: str | None, calories_kcal_100g: float, protein_g_100g: float, carbs_g_100g: float, fat_g_100g: float }`.
  - **`FoodSearchResponse` (`GET /v1/nutrition/foods/search`):** `{ items: list[FoodCandidateResponse] }`.
  - **`BarcodeLookupResponse` (`GET /v1/nutrition/foods/barcode/{barcode}`):** `{ barcode: str, found: bool, food: FoodCandidateResponse | None, prefill_name: str | None, prefill_brand: str | None }`.
  - **`DiaryEntryItemInput` (discriminated on `source_type`):**
    - `DiaryCustomFoodItemInput`: `{ source_type: Literal["custom"], custom_food_id: UUID, quantity_g: float (0.1..5000, max 2 dec) }` — no `per 100g` fields accepted; FastAPI locks `app.custom_foods` (`FOR KEY SHARE` under RLS; `422` if missing) and snapshots its authoritative columns.
    - `DiaryOffFoodItemInput`: `{ source_type: Literal["open_food_facts"], off_code: str (1..64), snapshot: NutritionSnapshotFields, quantity_g: float (0.1..5000, max 2 dec) }`.
  - **`CreateNutritionDiaryEntryRequest`:** `{ entry_date: date, meal_slot: MealSlot, item: DiaryEntryItemInput }`.
  - **`UpdateNutritionDiaryEntryRequest`:** `{ quantity_g: float | None = None (0.1..5000), meal_slot: MealSlot | None = None }` with a model validator rejecting payloads where both fields are `None` (`422`).
  - **`NutritionDiaryEntryResponse`:** `{ id: UUID, entry_date: date, meal_slot: MealSlot, source_type: FoodSourceType, custom_food_id: UUID | None, off_code: str | None, food_name: str, brand: str | None, barcode: str | None, calories_kcal_100g: float, protein_g_100g: float, carbs_g_100g: float, fat_g_100g: float, quantity_g: float, consumed: NutritionTotalsResponse, created_at: datetime, updated_at: datetime }`.
  - **`NutritionMealSlotResponse`:** `{ meal_slot: MealSlot, subtotal: NutritionTotalsResponse, entries: list[NutritionDiaryEntryResponse] }`.
  - **`NutritionDiaryDayResponse` (`GET /v1/nutrition/diary`, `applySavedMeal`):** `{ timezone: str, today_date: date, date: date, targets_configured: bool, targets: NutritionTargetsResponse | None, consumed: NutritionTotalsResponse, slots: list[NutritionMealSlotResponse] }` (always 4 slots in canonical order `breakfast`, `lunch`, `dinner`, `snacks`).
  - **`NutritionDailySummaryResponse` (`GET /v1/nutrition/summary`):** `{ timezone: str, date: date, targets_configured: bool, targets: NutritionTargetsResponse | None, consumed: NutritionTotalsResponse, entry_count: int }`.
  - **`SavedMealItemInput`:** `{ source_type: FoodSourceType, custom_food_id: UUID | None = None, off_code: str | None = None, snapshot: NutritionSnapshotFields | None = None, quantity_g: float (0.1..5000, max 2 dec) }` validated deterministically across three mutually exclusive cases:
    1. **New custom food from picker (`source_type == "custom"` and `snapshot is None`):** `custom_food_id: UUID` is required (`off_code` must be `None`); FastAPI snapshots the live `app.custom_foods` row (`FOR KEY SHARE`, `422` if missing).
    2. **Preserved existing custom-food meal item (`source_type == "custom"` and `snapshot is not None`):** `off_code` must be `None`; FastAPI preserves the submitted immutable `snapshot` (`CUJ 4`) so editing a Saved Meal's name or quantities never overwrites historical custom-food macros. If `custom_food_id` is non-null, FastAPI checks ownership via `SELECT id FROM app.custom_foods WHERE id = %s FOR KEY SHARE` and retains `custom_food_id` when found or degrades it to `None` when concurrently deleted (never failing `PUT` with `422`).
    3. **Open Food Facts item (`source_type == "open_food_facts"`):** `custom_food_id` must be `None`, and both `off_code` (`1..64`) and `snapshot` are required.
  - **`SavedMealWriteRequest`:** `{ name: str (1..80), items: list[SavedMealItemInput] (1..30) }`.
  - **`CreateSavedMealFromSlotRequest`:** `{ name: str (1..80), entry_date: date, meal_slot: MealSlot }`.
  - **`ApplySavedMealRequest`:** `{ entry_date: date, meal_slot: MealSlot }`.
  - **`SavedMealItemResponse`:** `{ id: UUID, item_order: int, source_type: FoodSourceType, custom_food_id: UUID | None, off_code: str | None, food_name: str, brand: str | None, barcode: str | None, calories_kcal_100g: float, protein_g_100g: float, carbs_g_100g: float, fat_g_100g: float, quantity_g: float, totals: NutritionTotalsResponse }`.
  - **`SavedMealSummaryResponse` (`GET /v1/nutrition/saved-meals`):** `{ id: UUID, name: str, item_count: int, totals: NutritionTotalsResponse, created_at: datetime, updated_at: datetime }`.
  - **`SavedMealDetailResponse`:** `{ id: UUID, name: str, item_count: int, totals: NutritionTotalsResponse, items: list[SavedMealItemResponse], created_at: datetime, updated_at: datetime }`.
- **Advisory lock namespaces (`pg_advisory_xact_lock` via `hashtextextended`):**
  - `'app.custom_foods:' || user_id::text` -> caps at `500` (`409 conflict` `"Maximum of 500 custom foods reached."`).
  - `'app.saved_meals:' || user_id::text` -> caps at `100` (`409 conflict` `"Maximum of 100 saved meals reached."`).
  - `'app.nutrition_diary_entries:' || user_id::text || ':' || entry_date::text` -> caps at `100` entries per calendar day (`409 conflict` `"Maximum of 100 diary entries per day reached."`).

---

## 3. Shared API Contract (`packages/api-client/`)

1. Run `uv run --directory apps/api python scripts/export_openapi.py` to update `packages/api-client/openapi.json`.
2. Run `pnpm --filter @elumia/api-client run generate` and `pnpm --filter @elumia/api-client run build`.
3. Verify zero drift via `uv run --directory apps/api python scripts/export_openapi.py --check`.

---

## 4. Cross-Platform Client Architecture (`apps/mobile/`)

### 4.1 Native Dependency & Least-Privilege Camera Config (`app.json`)

- **Approved dependency gate:** After human approval of this design, install `expo-camera` via `npx expo install expo-camera` inside `apps/mobile/` (never `npm`/`yarn`/`pnpm add`).
- **Camera-only config plugin (`apps/mobile/app.json`):** Add `expo-camera` to `expo.plugins` with explicit microphone opt-out so Android never requests `RECORD_AUDIO` and iOS includes only `NSCameraUsageDescription`:
  ```json
  [
    "expo-camera",
    {
      "cameraPermission": "Allow Elumia to use your camera to scan food barcodes.",
      "recordAudioAndroid": false
    }
  ]
  ```
- **Platform isolation:** Isolate `expo-camera` behind platform files `src/features/nutrition/BarcodeScannerView.native.tsx` (imports `CameraView`, `useCameraPermissions` from `expo-camera` with `barcodeScannerSettings={{ barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e'] }}`) and `src/features/nutrition/BarcodeScannerView.web.tsx` (zero `expo-camera` import; renders the manual `EAN`/`UPC` Observatory input panel directly).

### 4.2 Precision Dock 5-Column Target & Routing (`src/app/(app)/`)

- **[DESIGN_SYSTEM.md](../DESIGN_SYSTEM.md) Section 5 row 5 alignment (`D5`):**
  - Update target specification from 4 columns to **5 columns** (`Home · Workouts · Nutrition · Habits · Profile`), documenting the active 4-tab scope (`Home · Workouts · Nutrition · Profile` in `US-0004` + `US-0020`) and `Habits` reserved for `US-0006`.
- **`src/app/(app)/_layout.tsx` & `src/app/(app)/nutrition/_layout.tsx` updates:**
  - Add `<Tabs.Screen name="nutrition" options={{ title: 'Nutrition', tabBarButtonTestID: 'tab-nutrition', tabBarIcon: renderNutritionTabIcon }} />` between `workouts` and `profile` (`SymbolView` `name={{ ios: 'fork.knife', android: 'restaurant', web: 'restaurant' }}`, verified in `sf-symbols-typescript@2.2.0` and `expo-symbols@58.0.5`).
  - Adjust `dockCell` horizontal padding from `12` to `4` and `wideWebDock` `maxWidth` from `520` to `600` so 4 tabs now (and 5 tabs in `US-0006`) render single-line `JetBrains Mono` labels cleanly on 360px phones and desktop Web.
  - Export `export const unstable_settings = { initialRouteName: 'index' };` in `src/app/(app)/nutrition/_layout.tsx` (matching `workouts/_layout.tsx`) so deep/cross-tab navigation with `{ withAnchor: true }` always mounts `nutrition/index` underneath pushed screens.
  - Extend `PrecisionDock` hide rule using `segments[0] === '(app)' && segments[1] === 'nutrition' && segments.length > 2` so every nested screen under `nutrition/*` (`lookup`, `scanner`, `targets`, `custom-foods/new`, `custom-foods/[id]`, `saved-meals/new`, `saved-meals/[id]`) hides the bottom dock while `nutrition/index` (`segments.length === 2`) keeps it visible.

| Route under `(app)/nutrition/` | Purpose | Precision Dock |
| :--- | :--- | :--- |
| `index` (`?view=diary\|meals\|foods&date=YYYY-MM-DD`) | Main Nutrition screen with `Diary \| Meals \| Foods` `SegmentedControl` (default `diary`) | Visible |
| `targets` | Daily Calorie & Macro Targets editor (`500..15000 kcal`, `P/C/F g`) | Hidden |
| `lookup` (`?date=YYYY-MM-DD&slot=breakfast\|lunch\|dinner\|snacks`) | Food Lookup & Logging (`My Custom Foods` + Open Food Facts search + manual `EAN`/`UPC` + native `Scan` trigger + gram quantity sheet) | Hidden |
| `scanner` (`?date=YYYY-MM-DD&slot=...`) | Native `expo-camera` barcode scanner screen (Web redirects/renders manual `EAN`/`UPC` lookup) | Hidden |
| `custom-foods/new` (`?barcode=&name=&brand=&return_to=...`) | Create private Custom Food (supports pre-fill from not-found/incomplete barcode scan) | Hidden |
| `custom-foods/[id]` | Edit private Custom Food | Hidden |
| `saved-meals/new` (`?from_date=YYYY-MM-DD&from_slot=...`) | Create Saved Meal from scratch or capture an existing diary slot ("Save as meal") | Hidden |
| `saved-meals/[id]` | Saved Meal detail, edit, delete (with confirmation), and "Apply to date & slot" sheet | Hidden |

### 4.3 `Home` Card Order & CTA Hierarchy (`src/app/(app)/home.tsx`, `D5`)

`HomeScreen` renders domain cards ordered from highest-frequency daily cadence to static account configuration:

1. **`SEC.01 // DAILY NUTRITION` (`testID="home-daily-nutrition-card"`, new `DailyNutritionCard` component):**
   - Re-fetches `GET /v1/nutrition/summary` on focus via `useFocusEffect` (ignoring `401` during logout transitions, matching `WeeklySummaryCard`).
   - Header telemetry displays resolved local date (`YYYY-MM-DD`).
   - Status tag row:
     - When `targets_configured === false`: `[targets: unconfigured]` (`tone="muted"`).
     - When `targets_configured === true`: `[kcal: <consumed> / <target>]` (`tone="amber"` when within `90%..110%` of target, `"accent"` otherwise) and `[entries: <N>]` (`tone="muted"` when `0`, `"accent"` when `> 0`).
   - 4-column `1px` gridded `JetBrains Mono` (`tabular-nums`) KPI cells: **`KCAL`**, **`PROTEIN`**, **`CARBS`**, **`FAT`**, displaying `<Math.round(consumed)> / <target>` (or `<Math.round(consumed)>` + `—` target sublabel in `inkMuted` when unconfigured) with thin `2px` horizontal linear progress bars (`brandAmber` for `KCAL`, `accentPrimary` for `PROTEIN`, `accentSecondary` for `CARBS`, `borderStrong`/`inkSecondary` for `FAT`, clamped visually to `0..100%` width; `warn` token when exceeding `110%` of calorie target).
   - Action row:
     - Primary Group A `brandAmber` CTA: **`+ Log Food`** (`testID="home-log-food-button"`, calls `router.navigate('/(app)/nutrition/lookup?slot=breakfast' as Href, { withAnchor: true })` so `nutrition/index` anchors the stack even on cold start before `Nutrition` was visited).
     - Secondary wireframe CTA: **`Set Targets`** (`router.navigate('/(app)/nutrition/targets' as Href, { withAnchor: true })`) when `targets_configured === false`, or **`Diary`** (`testID="home-nutrition-diary-button"`, calls `openNutritionDiary(router, navigation.getState())`—mirroring `features/workouts/open-history.ts` so non-draft sub-screens dismiss cleanly to `/(app)/nutrition?view=diary` while active unsaved drafts stay protected) when configured.
   - Includes loading state (`SYNCING NUTRITION...`) and retryable `ErrorBanner` (`testID="home-nutrition-error"`).
2. **`SEC.02 // WEEKLY TELEMETRY` (`testID="home-weekly-summary-card"`, existing `WeeklySummaryCard`):**
   - Section header code updated from `SEC.01 // WEEKLY TELEMETRY` to `SEC.02 // WEEKLY TELEMETRY`; keeps its primary `+ Log Workout` and secondary `History` CTAs and all existing `testID`s unchanged.
3. **`SEC.03 // ACCOUNT & THEME` (`testID="home-preferences-card"`):**
   - Section header code updated from `SEC.02 // ACCOUNT & THEME` to `SEC.03 // ACCOUNT & THEME`; keeps its secondary wireframe `Customize profile & appearance` CTA.

### 4.4 `Nutrition` Tab Views (`Diary | Meals | Foods`)

- **Diary Panel (`?view=diary`):**
  - **Date navigator bar:** `← Prev` | `TODAY · YYYY-MM-DD` (or selected date + `Jump to Today` chip when `date !== today_date`) | `Next →`, driven by server-resolved `today_date` (`profiles.timezone`).
  - **Daily Target & Intake Header Card (`NUT.01 // DAILY INTAKE`):** 4-cell tabular monospace rollup (`KCAL`, `PROTEIN`, `CARBS`, `FAT` with consumed, remaining/over delta, `2px` progress bars, and `Targets` action button opening `/(app)/nutrition/targets`; unconfigured state shows prompt banner + `Configure Targets` button).
  - **Four Fixed Meal Slot Cards (`SLT.01 // BREAKFAST`, `SLT.02 // LUNCH`, `SLT.03 // DINNER`, `SLT.04 // SNACKS`):**
    - Header shows slot name and tabular subtotal (`<kcal> kcal · P <g>g · C <g>g · F <g>g`).
    - Body lists logged entries for that slot (`food_name`, optional `brand`, `[custom]` or `[off]` subtle badge, `<quantity_g>g`, and derived `kcal` + `P/C/F`); tapping an entry opens an inline/modal **Edit Entry Sheet** allowing instant adjustment of `quantity_g` (`0.1..5000g`, localized comma decimal support `,` -> `.`), moving to another `meal_slot`, or `Delete`.
    - Slot footer actions: `+ Add Food` (opens `lookup` pre-bound to `(date, meal_slot)`), `Apply Meal` (opens Saved Meal picker bound to `(date, meal_slot)`), and—when `entries.length > 0`—`Save as Meal` (opens `saved-meals/new?from_date=...&from_slot=...`).
- **Food Lookup & Barcode Flow (`lookup.tsx` & `scanner.tsx`):**
  - Search bar (`Style B` terminal underline `> Search foods...`) + action bar with **`Scan Barcode`** (rendered on iOS/Android; omitted on Web per `AC-7`), **`Enter EAN/UPC`** toggle/inline digit box (available on iOS, Android, and Web), and **`+ Custom Food`**.
  - **Dual-resilient results (`AC-4`):** Queries `listCustomFoods({ search })` and (on debounced/submitted query `>= 2` chars) `searchOpenFoodFacts({ q })` independently. `MY CUSTOM FOODS` section renders even if Open Food Facts returns `503 external_service_unavailable`, in which case a retryable `ErrorBanner` explains that Open Food Facts is temporarily unavailable while Custom Foods remain loggable.
  - **Barcode resolution (`lookupFoodByBarcode`):**
    - `BarcodeScannerView.native.tsx` gates `<CameraView>` mounting and barcode callbacks on `useIsFocused()` (releasing the native camera hardware immediately when `scanner.tsx` pushes `custom-foods/new` or loses focus) alongside a single-scan ref lock preventing duplicate triggers while a barcode request is in flight.
    - Permission denied or unavailable camera on native renders an Observatory fallback card with `Enter EAN/UPC Manually`, `Search by Name`, and `+ Create Custom Food`.
    - When `found === false`, shows `"Barcode <code> not found"` with primary CTA `Create Custom Food` pre-filling `barcode` (plus `prefill_name` / `prefill_brand` if OFF had an incomplete stub).
- **Saved Meals Panel (`?view=meals`) & Editor (`saved-meals/*`):**
  - Flat list of Saved Meals (`<= 100`) showing meal name, item count, derived total `kcal` and `P/C/F`, primary `Apply` CTA (picks target date defaulting to active diary date + target meal slot -> calls `applySavedMeal`), and tap-to-open detail/editor.
  - Editor supports adding items via the shared Food Lookup picker, editing per-item `quantity_g`, reordering/removing items (`1..30` items), `Save as Meal` pre-population from a diary slot without mutating the source slot (`POST /v1/nutrition/saved-meals/from-slot` when the slot has `<= 30` items and is saved unchanged; if the source slot has `31..100` entries or items are edited before saving, the editor displays an inline `<= 30` item-cap notice requiring excess items to be removed and submits via `POST /v1/nutrition/saved-meals`), unsaved-changes discard guard, and explicit delete confirmation (`AC-8`, `AC-9`).
- **Custom Foods Panel (`?view=foods`) & Editor (`custom-foods/*`):**
  - Searchable list of the user's private Custom Foods with `+ New Custom Food`, `Edit`, and `Delete` (with confirmation explaining past diary entries and Saved Meals keep their recorded values).

---

## 5. Alternatives Considered

### Alternative A: Shared PostgreSQL Cache Table for Open Food Facts (`app.off_food_cache`)

- **Pros:** Survives FastAPI process restarts without re-querying Open Food Facts.
- **Cons:** Breaks strict owner-only `FORCE ROW LEVEL SECURITY` (`user_id = (SELECT auth.uid())`), introduces cross-user cache-poisoning and query side-channel risks, holds DB connections around food search, and consumes Supabase Free plan storage.
- **Reason for Rejection:** Rejected per `D1` and [ADR-0004](../../architecture/adr/ADR-0004-open-food-facts-proxy-in-process-cache-snapshots.md) in favor of bounded in-process LRU+TTL caching in FastAPI + immutable per-user snapshots on write.

### Alternative B: Normalized `app.food_snapshots` Table Referenced via `ON DELETE RESTRICT`

- **Pros:** Avoids repeating `food_name` and 4 numeric `per 100g` columns when the exact same food is logged many times.
- **Cons:** Requires joins on every diary and Saved Meal read, accumulates orphaned snapshot rows whenever diary entries or Saved Meals are edited/deleted (or requires reference-counting triggers), and complicates `DELETE FROM auth.users` cascade ordering (`RESTRICT` triggers). Storage overhead of 4 `NUMERIC` columns + short name on diary rows is `< 120` bytes/row (~`4 MB` for 10 years of 10 entries/day).
- **Reason for Rejection:** Rejected per `D2` in favor of inline denormalized `per 100g` columns with `ON DELETE SET NULL (custom_food_id)`.

### Alternative C: Re-Fetching Open Food Facts Server-Side During `POST /v1/nutrition/diary/entries`

- **Pros:** Server never trusts client-submitted OFF `per 100g` snapshot values even within physical bounds.
- **Cons:** Forces an outbound third-party HTTP call (or cache-miss failure) on the critical write path of logging a meal, doubles latency, risks failing a user's save if OFF blips between search and save, and complicates offline-tolerant UI interactions while users can already author arbitrary valid macros via Custom Foods.
- **Reason for Rejection:** Rejected by design: FastAPI strictly validates every `per 100g` snapshot field (`extra="forbid"`, `0..1200 kcal`, `0..100g` macros, non-empty `off_code`) on write without coupling DB transactions to third-party HTTP availability.

---

## 6. Non-Functional Requirements

- **Security & Privacy:**
  - Strict owner-only `FORCE ROW LEVEL SECURITY` across all 5 `app.*` tables; cross-user resource IDs return `404 not_found` without leaking existence.
  - Zero SSRF: `OpenFoodFactsClient` connects exclusively to hardcoded `https://world.openfoodfacts.org` using digit-validated barcodes and URL-encoded query parameters, caps response streams at `512 KiB`, and checks out zero DB connections during outbound HTTP.
  - Least-privilege native permissions: `expo-camera` sets `recordAudioAndroid: false` so Android never requests microphone access.
  - Complete domain isolation (`AC-11`): zero SQL queries, foreign keys, or delete handlers cross between `app.nutrition_*` / `app.custom_foods` / `app.saved_meal*` and `app.health_*` / `app.external_activities`.
- **Performance & Footprint:**
  - Single-index range scan `(user_id, entry_date, created_at, id)` serves full-day diary and `Home` daily summary queries in `< 5 ms` locally with zero joins.
  - Bounded memory footprint in FastAPI: `1,024` cached barcodes + `512` cached search lists stay under `~5 MB` RSS per worker.

---

## 7. Detailed Implementation Plan & Target Files

To satisfy [DEFINITION_OF_READY.md](../../delivery/DEFINITION_OF_READY.md) Item 11 (`1` area, `<= 5` non-test files, `<= ~300` changed non-test lines, `<= 1` new public interface, `<= 4` extra files to read, and `<= 5` Execution Plan steps per atomic task during Phase 3 decomposition), implementation touches the following target files:

1. **`supabase/`:**
   - `supabase/migrations/20261220000001_create_nutrition_schema_and_rls.sql` *(Create — may be split into core tables + Saved Meals migrations in Phase 3 if needed to respect `<= 1` logical table group / `~300` lines per task)*
2. **`apps/api/`:**
   - `apps/api/src/api/schemas/errors.py` *(Modify — `ExternalServiceUnavailableError`)*
   - `apps/api/src/api/config.py` *(Modify — `off_*` settings with safe defaults)*
   - `apps/api/src/api/services/open_food_facts.py` *(Create — `OpenFoodFactsClient`, barcode canonicalization, LRU/TTL cache, singleflight, rate guard, normalization)*
   - `apps/api/src/api/schemas/nutrition.py` *(Create — Pydantic request/response DTOs with `extra="forbid"`)*
   - `apps/api/src/api/routers/nutrition_foods.py` *(Create — Custom Foods CRUD + OFF search + barcode lookup)*
   - `apps/api/src/api/routers/nutrition_diary.py` *(Create — Targets + Daily Summary + 4-slot Diary CRUD)*
   - `apps/api/src/api/routers/saved_meals.py` *(Create — Saved Meals CRUD + `from-slot` + `apply`)*
   - `apps/api/src/api/main.py` *(Modify — `lifespan` `off_client` + router registration)*
   - `apps/api/tests/test_rls_integration.py`, `apps/api/tests/test_open_food_facts.py`, `apps/api/tests/test_nutrition_diary.py`, `apps/api/tests/test_nutrition_foods.py`, `apps/api/tests/test_saved_meals.py` *(Modify / Create)*
3. **`packages/api-client/`:**
   - `packages/api-client/openapi.json` & `packages/api-client/src/generated/*` *(Regenerate & build)*
4. **`apps/mobile/`:**
   - `apps/mobile/package.json` & `pnpm-lock.yaml` *(Modify via `npx expo install expo-camera` after human gate)*
   - `apps/mobile/app.json` *(Modify — `expo-camera` plugin with `recordAudioAndroid: false`)*
   - `apps/mobile/src/app/(app)/_layout.tsx` *(Modify — 4th active `Nutrition` tab, `dockCell` padding `4`, `wideWebDock` `600`, hide rules)*
   - `apps/mobile/src/app/(app)/home.tsx`, `apps/mobile/src/features/nutrition/DailyNutritionCard.tsx`, `apps/mobile/src/features/nutrition/open-nutrition-diary.ts`, & `apps/mobile/src/features/profile/__tests__/home-shell.test.tsx` *(Modify / Create — `SEC.01 // DAILY NUTRITION`, bump Workouts to `SEC.02`, Account to `SEC.03`, update `Home` shell test mocks for 4 tabs, `maxWidth: 600`, `/v1/nutrition/summary`, and section headers)*
   - `apps/mobile/src/app/(app)/nutrition/_layout.tsx`, `index.tsx`, `targets.tsx`, `lookup.tsx`, `scanner.tsx`, `custom-foods/new.tsx`, `custom-foods/[id].tsx`, `saved-meals/new.tsx`, `saved-meals/[id].tsx` *(Create)*
   - `apps/mobile/src/features/nutrition/*` (`DiaryPanel.tsx`, `SavedMealsPanel.tsx`, `CustomFoodsPanel.tsx`, `BarcodeScannerView.native.tsx`, `BarcodeScannerView.web.tsx`, `formatting.ts`, `__tests__/*`) *(Create)*
5. **`docs/` & EGM `README.md` contracts:**
   - `supabase/README.md`, `apps/api/README.md`, `apps/api/src/api/README.md`, `apps/api/tests/README.md`, `packages/api-client/README.md`, `apps/mobile/README.md`, `docs/INDEX.md` *(Modify)*

---

## 8. Verification Plan

Every area check required by [AGENTS.md](../../../AGENTS.md), area `AGENTS.md` files, and [DEFINITION_OF_DONE.md](../../delivery/DEFINITION_OF_DONE.md) must pass:

1. **Database & `FORCE RLS` Integration (`supabase/` + `apps/api/`):**
   - `pnpm exec supabase start` and `pnpm exec supabase db reset` — verifies clean migration application and **zero pre-populated food rows** (`AC-4`). *(Report `supabase/tests/` `pgTAP` truthfully as unconfigured.)*
   - `uv run --directory apps/api pytest -rs` (`test_rls_integration.py`):
     - User A vs. User B isolation across all 5 tables (`nutrition_targets`, `custom_foods`, `nutrition_diary_entries`, `saved_meals`, `saved_meal_items`); fail-closed `permission denied` without `SET LOCAL ROLE authenticated`.
     - Cross-owner composite FK rejection on `(custom_food_id, user_id)` and `(saved_meal_id, user_id)`.
     - Canonical `12 <-> 13` barcode unique index (`012345678905` collides with `0012345678905` for same user, allowed across distinct users).
     - `DELETE FROM app.custom_foods` triggers `ON DELETE SET NULL (custom_food_id)` on both `nutrition_diary_entries` and `saved_meal_items` while preserving every snapshot column (`AC-6`, `D2`).
     - `DELETE FROM auth.users` cascades cleanly across all 5 tables even when custom foods are referenced by diary entries and Saved Meals (`AC-1`).
     - Concurrent cap enforcement under `pg_advisory_xact_lock` (`500` custom foods, `100` saved meals, `100` diary entries/day).
     - Samsung Health `Delete imported data` leaves all 5 nutrition tables untouched, and nutrition deletes leave `app.health_records` / `app.external_activities` untouched (`AC-11`).
2. **Backend Unit & Contract Verification (`apps/api/` + `packages/api-client/`):**
   - `uv run --directory apps/api ruff check`
   - `uv run --directory apps/api pytest -rs` covering:
     - `OpenFoodFactsClient`: compliant `User-Agent`, `fields=` projection, `kJ -> kcal` fallback, incomplete/missing macro filtering, `12 <-> 13` barcode alias resolution, LRU+TTL hit/miss/expiry, singleflight deduplication under concurrent callers, `512 KiB` response cap, sliding-window rate guard, and `503 external_service_unavailable` mapping on timeout/`429`/`5xx`/malformed JSON (`AC-4`).
     - Barcode lookup short-circuiting on user's Custom Food even when simulated OFF transport raises `503` (`AC-7`, `D3`).
     - Unconfigured targets (`200 OK` with `configured: false, targets: null`), timezone `"today"` resolution + invalid IANA fallback to `"UTC"`, `extra="forbid"`, numeric boundary rejections (`422`), Saved Meal `from-slot` capture, and `apply` independent-copy isolation (`AC-2`, `AC-3`, `AC-5`, `AC-8`, `AC-9`).
   - `uv run --directory apps/api python scripts/export_openapi.py --check`
   - `pnpm --filter @elumia/api-client run build`
3. **Cross-Platform Client & Governance (`apps/mobile/` + root):**
   - `pnpm run typecheck:mobile` (`tsc --noEmit`)
   - `pnpm run lint:mobile` (`expo lint`)
   - `pnpm --filter mobile run test` (`jest`) covering:
     - 4-tab Precision Dock (`Home · Workouts · Nutrition · Profile`), `Home` card order (`SEC.01 // DAILY NUTRITION` -> `SEC.02 // WEEKLY TELEMETRY` -> `SEC.03 // ACCOUNT & THEME`), unconfigured vs. configured targets, and retryable error states (`AC-10`, `D5`).
     - 4-slot diary day navigation, localized decimal comma quantities, OFF `503` degradation with Custom Foods remaining usable (`AC-3`, `AC-4`).
     - Mocked `expo-camera` permission granted / denied / unavailable / scan / not-found -> pre-filled Custom Food recovery, plus Web manual `EAN`/`UPC` lookup without camera scanner (`AC-7`).
     - Saved Meals create, `Save as Meal` from slot, edit, delete confirmation, and `Apply` independent copy (`AC-8`, `AC-9`).
   - `node scripts/verify-governance.mjs`
   - Targeted manual check on Web and an Android/iOS development build (`npx expo run:android` / `run:ios`) for live `expo-camera` `EAN`/`UPC` scanning (`recordAudioAndroid: false` verified by absence of microphone permission prompt).

---

*Drafted with EGM*
