# US-0020: Nutrition Core & Saved Meals

> **Note (Partially Superseded):** The content and layout of `Home` in AC-10 are replaced by [US-0030](US-0030-first-light-home.md). The look and layout of the `Nutrition` screens and sheets in AC-3 and AC-6 through AC-10 are replaced by [US-0032](US-0032-first-light-nutrition.md). Data, validation rules, snapshot immutability, routes, and endpoints are unchanged.

- **ID:** `US-0020`
- **Tracking Issue:** `#144`
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Priority:** `High`
- **Impacted Areas:** `supabase, api, api-client, mobile, docs`
- **Origin / Product Vision:** [docs/product/PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) — Section 1 (Phase 7) and Section 3.8 (*Nutrition Core & Saved Meals*)
- **Related Designs / ADRs:** [us-0020-nutrition-core.md](../../designs/features/us-0020-nutrition-core.md) (`Approved`), [ADR-0004](../../architecture/adr/ADR-0004-open-food-facts-proxy-in-process-cache-snapshots.md) (`Accepted`), [DESIGN_SYSTEM.md](../../designs/DESIGN_SYSTEM.md) (`Approved`), [us-0004-workouts-core.md](../../designs/features/us-0004-workouts-core.md) (`Approved`), [us-0005-workout-templates.md](../../designs/features/us-0005-workout-templates.md) (`Approved`), [ADR-0001](../../architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md) (`Accepted`), [ADR-0002](../../architecture/adr/ADR-0002-session-persistence-web-client-contract.md) (`Accepted`)

## Statement

**As an** authenticated ProjectElumia user on iOS, Android, or Web
**I want** to configure fixed daily calorie and macronutrient targets, log foods and barcodes across four daily meal slots using Open Food Facts snapshots and my own custom foods, reuse Saved Meals as independent copies, and monitor today's intake from both the `Nutrition` tab and `Home`
**So that** I can track my daily energy and macronutrient intake with fast logging, immutable historical accuracy, and strict personal data isolation

## Context

`US-0020` introduces the **Nutrition** domain pillar of ProjectElumia ([PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) Section 3.8). To prevent double-counting and avoid cross-story blocking dependencies, the Elumia nutrition diary is 100% independent of the Samsung Health Data Archive ([US-0014](US-0014-samsung-health-export-import.md), `US-0019`, `US-0018`).

Nutrition V1 focuses strictly on essential daily metrics — **Calories (`kcal`)** and **3 Macronutrients (`Protein`, `Carbohydrates`, `Fat` in `g`)** — organized into four standard meal slots (`Breakfast`, `Lunch`, `Dinner`, `Snacks`) per calendar day in the user's `app.profiles.timezone`. Rather than shipping or maintaining a pre-populated generic food catalog in PostgreSQL, FastAPI acts as an Application-Plane proxy and cache over **Open Food Facts** ([ADR-0001](../../architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md)), persisting immutable `per 100g` nutrition snapshots whenever an external food is logged or saved, alongside RLS-isolated user custom foods (following [US-0004](US-0004-workouts-core.md)) and reusable **Saved Meals** applied as independent copies (following [US-0005](US-0005-workout-templates.md)).

**Terms**

- **Daily Targets:** user-configured fixed daily goals for Calories (`kcal`), Protein (`g`), Carbohydrates (`g`), and Fat (`g`).
- **Meal Slot:** one of the four fixed daily meal buckets: `breakfast`, `lunch`, `dinner`, or `snacks` (`Breakfast`, `Lunch`, `Dinner`, `Snacks`).
- **Nutrition Snapshot:** the immutable `per 100g` nutritional record (`kcal`, `Protein g`, `Carbohydrates g`, `Fat g`, plus name and optional brand/barcode metadata) stored in PostgreSQL when an item is logged or saved so historical totals never change if external Open Food Facts data changes or becomes unavailable.
- **Custom Food:** a private, user-authored food record (`per 100g` calories and macros, with optional brand and `EAN`/`UPC` barcode) visible and editable only by its owner.
- **Saved Meal (`Meal Template`):** a private, named list of foods with predefined gram amounts (`g`) that can be applied to any date and meal slot as an independent, editable set of diary entries.

## Acceptance Criteria

Every criterion must be objectively verifiable through automated tests or inspection:

### Data Isolation, Targets, and Daily Diary

1. **AC-1 (Isolation and deletion readiness):** Given two authenticated users, when either one reads, creates, updates, or deletes nutrition targets, custom foods, persisted food snapshots, daily meal entries, or Saved Meals, then only their own user-owned records are accessible, enforced at both the FastAPI JWT boundary (`401` on invalid/missing token; `404 not_found` on another user's private resource) and PostgreSQL `ENABLE ROW LEVEL SECURITY` + `FORCE ROW LEVEL SECURITY` (`elumia_api` with `SET LOCAL ROLE authenticated`). All user-owned nutrition tables reside in the `app` schema (excluded from PostgREST) and reference `auth.users(id) ON DELETE CASCADE`.
2. **AC-2 (Essential metrics and manual daily targets):** Given an authenticated user, when they read or update their daily nutrition targets, then only Calories (`kcal`) and the 3 Macronutrients (`Protein`, `Carbohydrates`, `Fat` in `g`) are stored and exposed (no micronutrients or extra nutrient fields). Valid updates persist fixed manual targets; negative, non-numeric, or out-of-range values, or unknown payload fields (`extra="forbid"`), are rejected with `422 validation_error`. Before targets are first configured, diary and `Home` summary endpoints return an explicit unconfigured-target state without `404` errors.
3. **AC-3 (Four meal slots and timezone-aware day navigation):** Given an authenticated user viewing the `Nutrition` diary, when they open the default day or navigate backward and forward by calendar date (`YYYY-MM-DD`), then `"today"` resolves in the user's `app.profiles.timezone` (falling back safely to `"UTC"` if invalid) and every date renders the four standard meal slots (`Breakfast`, `Lunch`, `Dinner`, `Snacks`). Adding, editing the gram quantity (`g`) or slot of, or deleting a diary entry updates per-item derived macros/calories (`quantity_g / 100 * per_100g`), per-slot subtotals, and full-day consumed vs. target totals immediately. Non-positive or out-of-bounds gram quantities are rejected with `422 validation_error`.

### Open Food Facts Proxy, Immutable Snapshots, Custom Foods, and Barcodes

4. **AC-4 (Open Food Facts proxy/cache via FastAPI and zero pre-populated catalog):** Given PostgreSQL migrations applied on a clean database, when verified, then no pre-populated baseline food catalog exists in PostgreSQL. When an authenticated client performs food text search or `EAN`/`UPC` barcode lookup, requests go exclusively to FastAPI (`ADR-0001` Dual-Plane boundary; mobile and Web clients never call Open Food Facts directly). FastAPI validates search queries and barcode formats, queries Open Food Facts with bounded timeouts and server-side caching as defined in the technical design, normalizes `per 100g` `kcal` and `P/C/F` (`g`), and maps upstream timeouts or `5xx` outages to a retryable canonical error (`503`) while custom foods, Saved Meals, and existing diary entries remain fully operational.
5. **AC-5 (Immutable `100g` nutrition snapshot):** Given a food retrieved from Open Food Facts, when the user logs it into a meal slot or saves it inside a Saved Meal, then its `per 100g` values (`kcal`, `Protein g`, `Carbohydrates g`, `Fat g`, display name, and optional brand/barcode) are persisted as an immutable snapshot in PostgreSQL. If Open Food Facts later modifies or deletes that product or becomes unreachable, previously logged diary entries and existing Saved Meals keep their exact persisted nutritional values.
6. **AC-6 (Private custom foods CRUD and historical integrity):** Given an authenticated user, when they create, list/search, update, or delete custom foods (`name`, optional `brand` and `EAN`/`UPC` barcode, and `per 100g` `kcal`, `Protein g`, `Carbohydrates g`, `Fat g`), then CRUD operations apply strictly to their own custom foods under `FORCE ROW LEVEL SECURITY`. Editing or deleting a custom food never silently alters historical diary totals (enforced via immutable per-entry snapshots and/or `409 conflict` in-use protection as specified in the technical design).
7. **AC-7 (Cross-platform barcode lookup):** Given the food lookup flow on iOS and Android development builds, when the user taps barcode scan, then the app requests camera permission via `expo-camera`, scans `EAN`/`UPC` barcodes, and resolves matches through FastAPI (matching the user's custom food barcode when defined by technical design, or Open Food Facts). If camera permission is denied, unavailable, or a barcode is not found, the UI provides clear recovery to text search, manual `EAN`/`UPC` input, or pre-filled custom food creation. Given the Web client, food lookup offers text search and manual `EAN`/`UPC` code entry with no camera scanner requirement.

### Saved Meals (`Meal Templates`)

8. **AC-8 (Saved Meals CRUD and "Save from meal slot"):** Given an authenticated user, when they create, list, inspect, edit, or delete a Saved Meal, then each Saved Meal stores a validated name and one or more food items with predefined positive gram quantities (`g`), created either from scratch or from an already-logged meal slot ("Save as meal") without mutating the source slot. Deleting a Saved Meal requires explicit confirmation, and validation or transient network errors preserve entered editor state.
9. **AC-9 (Apply Saved Meal as an independent copy):** Given an existing Saved Meal, when the user applies it to a target date and meal slot (`Breakfast`, `Lunch`, `Dinner`, or `Snacks`), then all items in the Saved Meal are inserted into that slot as independent, individually editable diary entries. Editing or deleting those logged entries never modifies the Saved Meal, and subsequent edits to or deletion of the Saved Meal never alter any previously logged diary entries.

### Navigation Shell, `Home` Summary, Domain Boundary, and Regression

10. **AC-10 (Precision Dock `Nutrition` tab and `Home` Daily Summary card):** Given an authenticated, onboarded user on iOS, Android, or Web, when the `(app)` shell renders, then:
    - the Style A Precision Dock displays 4 active tabs (`Home · Workouts · Nutrition · Profile`, toward the 5-tab target `Home · Workouts · Nutrition · Habits · Profile` once `US-0006` is delivered);
    - `Home` renders a **Daily Macro/Calorie Summary** `ObservatoryCard` alongside the Weekly Workout Summary card (`US-0004`) and Account & Theme card, displaying today's (`profiles.timezone`) consumed vs. target `kcal` and `P/C/F` (`g`) in `JetBrains Mono` (`tabular-nums`) with empty/unconfigured-target and retryable error states and direct navigation into `Nutrition`;
    - all screens and components adhere strictly to [DESIGN_SYSTEM.md](../../designs/DESIGN_SYSTEM.md) across all 10 Space Themes with zero ad-hoc hex colors.
11. **AC-11 (Samsung Health independence):** Given a user who also imports or deletes Samsung Health data ([US-0014](US-0014-samsung-health-export-import.md), `US-0019`, `US-0018`), when nutrition entries, targets, custom foods, or Saved Meals are read or mutated — or when `Delete imported data` is executed in `Profile -> Integrations` — then neither domain reads, mutates, double-counts, or deletes records belonging to the other.
12. **AC-12 (Contract and regression verification):** Given the completed story, when the checks mandated by all impacted area `AGENTS.md` files run, then `uv run python scripts/export_openapi.py --check` passes with zero OpenAPI 3.1 drift, `@elumia/api-client` builds cleanly with zero manual DTO duplication in `apps/mobile/`, and `ruff`, `pytest -rs` (unit + PostgreSQL `FORCE RLS` integration), mobile `tsc`, `expo lint`, `jest`, and `node scripts/verify-governance.mjs` pass without regressing existing authentication, profile, workout, workout template, or Samsung Health archive flows.

## Out of Scope

- Micronutrients, fiber, sugar/sodium breakdowns, alcohol macro tracking, or glycemic metrics.
- Pre-populated generic food catalogs seeded into PostgreSQL.
- Writing or contributing new/edited products back to Open Food Facts.
- Meal photos, Supabase Storage buckets for food images, or AI/vision calorie estimation.
- Multi-serving recipe yield math, meal plans/calendar scheduling, or sharing custom foods / Saved Meals across users.
- Automatic calorie/macro coaching or dynamic daily target adjustments based on logged Elumia workouts or Samsung Health External Activities.
- Importing, syncing, or displaying Samsung Health food records inside the `Nutrition` diary.
- Hydration & caffeine tracking (`US-0021`), daily supplement protocols (`US-0022`), and multi-day nutrition trend charts.

## Dependencies and Constraints

- **Story / ADR dependencies:**
  - Builds on `US-0001` (Auth/Onboarding/Profile & `profiles.timezone`), `US-0002` (App Shell), `US-0003` (Observatory Design System & Space Themes), [DESIGN_SYSTEM.md](../../designs/DESIGN_SYSTEM.md) (`Approved`), [ADR-0001](../../architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md) (`Accepted`), and [ADR-0002](../../architecture/adr/ADR-0002-session-persistence-web-client-contract.md) (`Accepted`).
  - Zero blocking dependencies on `US-0014`, `US-0019`, `US-0018`, `US-0006`, `US-0007`, or `US-0008`.
  - Requires an approved `US-0020` technical design (`docs/designs/features/us-0020-nutrition-core.md`) — and an `Accepted` ADR if Open Food Facts outbound integration/caching introduces a cross-cutting architectural policy — before transitioning to `Ready`.
- **Technical and security constraints:**
  - **Human gates ([AGENTS.md](../../../AGENTS.md)):**
    1. Explicit human approval of all new `app.*` PostgreSQL tables, constraints, indexes, and `FORCE ROW LEVEL SECURITY` policies before writing any SQL migration (`Mandatory Deep` review scope).
    2. Explicit human approval before installing `expo-camera` in `apps/mobile/` via `npx expo install expo-camera` (`apps/api/` already includes `httpx` in `pyproject.toml`; any additional backend/mobile dependency requires separate approval).
  - **Native camera runtime & least-privilege permissions:** `expo-camera` barcode scanning on iOS and Android must configure camera-only permissions (explicitly setting `recordAudioAndroid: false` in `app.json` so no microphone permission is requested) and be verified on a native development build where required by [apps/mobile/AGENTS.md](../../../apps/mobile/AGENTS.md), with Jest mocks covering permission, scan, not-found, and Web fallback states.
  - **Dual-plane & SSRF/upstream safety:** FastAPI constructs outbound Open Food Facts URLs strictly from validated search parameters and digit-only `EAN`/`UPC` codes against a hardcoded official Open Food Facts base URL (never user-supplied URLs), sets a compliant `User-Agent`, enforces request timeouts and response size bounds, and checks out no database connection while awaiting external HTTP responses.

## Open Points for Technical Design

Resolved as `D1`–`D5` and approved in [us-0020-nutrition-core.md](../../designs/features/us-0020-nutrition-core.md) (`Approved`) and [ADR-0004](../../architecture/adr/ADR-0004-open-food-facts-proxy-in-process-cache-snapshots.md) (`Accepted`):

- **Open Food Facts ADR & caching strategy:** whether outbound Open Food Facts rate limits, `User-Agent` policy, field normalization/incomplete-product filtering, and server-side caching (comparing bounded in-process FastAPI TTL caching vs. PostgreSQL caching — where any shared `app.*` cache table must satisfy `SET LOCAL ROLE authenticated` + `FORCE ROW LEVEL SECURITY` anti-poisoning and zero cross-user side-channel invariants within non-Redis stack rules) require a dedicated `ADR-0004`.
- **Snapshot & custom-food schema modeling:** whether logged meal entries and Saved Meal items store denormalized `per 100g` nutrition columns directly on each item row, reference immutable food-snapshot rows, or combine custom-food FKs with snapshot columns (and how custom-food edits/deletions affect Saved Meals that reference them).
- **Barcode precedence & validation rules:** supported barcode lengths (`EAN-8`, `UPC-A`, `EAN-13`, etc.) and precedence when a user's custom food defines the same barcode as an Open Food Facts product.
- **Numeric limits & per-user caps:** exact bounds for daily targets (`kcal`, `P/C/F`), per-entry gram quantities, Saved Meal item counts, and total Saved Meals / custom foods per user.
- **Design System & `Home` layout alignment:** updating [DESIGN_SYSTEM.md](../../designs/DESIGN_SYSTEM.md) Section 5 row 5 from the 4-column Precision Dock target (`Home · Workouts · Habits · Profile`) to the 5-column target (`Home · Workouts · Nutrition · Habits · Profile`, 4 active tabs in `US-0020`), and defining the `Home` card order and primary CTA hierarchy alongside the Weekly Workout Summary card (`US-0004`).

## Derived Tasks

High-level functional workstreams, to be split into atomic single-area tasks obeying every [DEFINITION_OF_READY.md](../../delivery/DEFINITION_OF_READY.md) Item 11 limit (including `<= 1` new public interface, `<= 5` files, and `~300` changed lines, tests excluded) and mirrored to GitHub Issues via `github-task-planner` once the technical design is approved and `US-0020` transitions to `Ready`:

1. PostgreSQL `app.*` nutrition schema (targets, food snapshots / custom foods, daily meal entries, Saved Meals), `FORCE ROW LEVEL SECURITY`, indexes, and RLS integration tests (`supabase`).
2. Open Food Facts HTTP client, barcode/search normalization, and server-side cache/error mapping with unit tests (`apps/api`).
3. Daily targets, custom foods CRUD, and daily meal diary + `Home` daily summary FastAPI endpoints and tests (`apps/api`).
4. Saved Meals CRUD, "save from slot", and "apply as independent copy" FastAPI endpoints and tests (`apps/api`).
5. OpenAPI 3.1 export and `@elumia/api-client` regeneration and build (`packages/api-client`).
6. Precision Dock `Nutrition` tab, `Home` Daily Macro/Calorie Summary card, and daily targets configuration UI (`apps/mobile`).
7. Daily 4-slot nutrition diary, food text search, manual `EAN`/`UPC` lookup, and custom food CRUD screens/modals (`apps/mobile`).
8. `expo-camera` native barcode scanner integration with permission/fallback states and Web compatibility (`apps/mobile`).
9. Mobile Saved Meals list/editor, "Save slot as meal", and "Apply Saved Meal" flows (`apps/mobile`).
10. EGM `README.md` contracts and `docs/INDEX.md` synchronization (`docs`).
- [x] [`TASK-0091`](../../delivery/tasks/archive/US-0020/TASK-0091-supabase-nutrition-core-schema-rls.md) (`#145`)
- [x] [`TASK-0092`](../../delivery/tasks/archive/US-0020/TASK-0092-supabase-saved-meals-schema-rls.md) (`#146`)
- [x] [`TASK-0093`](../../delivery/tasks/archive/US-0020/TASK-0093-api-open-food-facts-client-config-errors.md) (`#147`)
- [x] [`TASK-0094`](../../delivery/tasks/archive/US-0020/TASK-0094-api-nutrition-pydantic-schemas.md) (`#148`)
- [x] [`TASK-0095`](../../delivery/tasks/archive/US-0020/TASK-0095-api-nutrition-foods-router.md) (`#149`)
- [x] [`TASK-0096`](../../delivery/tasks/archive/US-0020/TASK-0096-api-nutrition-diary-router.md) (`#150`)
- [x] [`TASK-0097`](../../delivery/tasks/archive/US-0020/TASK-0097-api-saved-meals-router.md) (`#151`)
- [x] [`TASK-0098`](../../delivery/tasks/archive/US-0020/TASK-0098-api-main-wiring-and-rls-integration-tests.md) (`#152`)
- [x] [`TASK-0099`](../../delivery/tasks/archive/US-0020/TASK-0099-api-client-nutrition-openapi-codegen.md) (`#153`)
- [x] [`TASK-0100`](../../delivery/tasks/archive/US-0020/TASK-0100-mobile-nutrition-shell-and-dock-tab.md) (`#154`)
- [x] [`TASK-0101`](../../delivery/tasks/archive/US-0020/TASK-0101-mobile-home-nutrition-card-and-targets-screen.md) (`#155`)
- [x] [`TASK-0102`](../../delivery/tasks/archive/US-0020/TASK-0102-mobile-diary-panel-and-edit-entry-modal.md) (`#156`)
- [x] [`TASK-0103`](../../delivery/tasks/archive/US-0020/TASK-0103-mobile-custom-foods-panel-and-screens.md) (`#157`)
- [x] [`TASK-0104`](../../delivery/tasks/archive/US-0020/TASK-0104-mobile-food-lookup-screen.md) (`#158`)
- [x] [`TASK-0105`](../../delivery/tasks/archive/US-0020/TASK-0105-mobile-install-expo-camera-config.md) (`#159`)
- [x] [`TASK-0106`](../../delivery/tasks/archive/US-0020/TASK-0106-mobile-barcode-scanner-view-and-screen.md) (`#160`)
- [x] [`TASK-0107`](../../delivery/tasks/archive/US-0020/TASK-0107-mobile-saved-meals-panel-and-index-wiring.md) (`#161`)
- [x] [`TASK-0108`](../../delivery/tasks/archive/US-0020/TASK-0108-mobile-saved-meal-editor-and-screens.md) (`#162`)
- [x] [`TASK-0109`](../../delivery/tasks/archive/US-0020/TASK-0109-docs-egm-readme-sync-supabase-api-client.md) (`#163`)
- [x] [`TASK-0110`](../../delivery/tasks/archive/US-0020/TASK-0110-docs-egm-readme-sync-mobile-us-0020.md) (`#164`)

## Definition of Ready Checklist

- [x] Product scope and roadmap position approved in [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) (Section 1 Phase 7, Section 3.8, and Section 5).
- [x] Testable acceptance criteria and explicit *Out of Scope* defined.
- [x] `US-0020` technical design (`docs/designs/features/us-0020-nutrition-core.md`), any required Open Food Facts ADR, PostgreSQL schema/RLS design, `DESIGN_SYSTEM.md` 5-tab dock alignment, and `expo-camera` dependency gate reviewed and approved by the user with all open points above resolved.
- [x] Satisfies every criterion in [DEFINITION_OF_READY.md](../../delivery/DEFINITION_OF_READY.md) prior to transitioning to `Ready`.
