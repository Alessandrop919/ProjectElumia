# US-0004: Workouts Core — Hybrid Sessions, Exercise Catalog, PR Badges & Weekly Home Summary

> **Note (Partially Superseded):** The content and layout of `Home` in AC-7 are replaced by [US-0030](US-0030-first-light-home.md). Data, rules, and endpoints are unchanged.
>
> The look and layout of the `Workouts` screens in AC-6 are replaced by [US-0033](US-0033-first-light-workouts.md): set stars replace the `ConstellationChart`, and personal records are shown as text with `★`. Data, validation rules, routes, and endpoints are unchanged.

- **ID:** `US-0004`
- **Tracking Issue:** `#34`
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Priority:** `High`
- **Impacted Areas:** `supabase, api, api-client, mobile, docs`
- **Origin / Product Vision:** [docs/product/PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) — Section 1 (Phase 4) and Section 3.5 (*Workouts Core*)
- **Related Designs / ADRs:** [us-0004-workouts-core.md](../../designs/features/us-0004-workouts-core.md) (`Approved`), [DESIGN_SYSTEM.md](../../designs/DESIGN_SYSTEM.md) (`Approved`), [ADR-0001](../../architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md) (`Accepted`), [ADR-0002](../../architecture/adr/ADR-0002-session-persistence-web-client-contract.md) (`Accepted`)

## Statement

**As an** authenticated ProjectElumia user on iOS, Android, or Web
**I want** to log and manage hybrid strength and cardio workout sessions using a standard exercise catalog plus my own custom exercises, duplicate previous sessions, see backend-computed `[pr: ★]` personal record badges, and review my weekly workout summary on `Home` in my preferred `unit_system`
**So that** I can track my physical performance accurately inside the Observatory experience with zero manual unit math and strict personal data isolation

## Context

ProjectElumia's official product domain is a **Personal Performance & Habits Observatory** uniting Workouts, Daily Habits, and Personal Goals ([PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md)). Having delivered the authentication/onboarding foundation (`US-0001`), the post-login shell and DiceBear avatars (`US-0002`), and the canonical Observatory Design System with 10 Space Themes (`US-0003`), `US-0004` introduces the first domain vertical slice: **Workouts Core**.

This slice adds dedicated `app.*` PostgreSQL tables (`app.exercises`, `app.workout_sessions`, `app.workout_sets`) protected by `FORCE ROW LEVEL SECURITY`, exposes CRUD, duplication, and weekly telemetry endpoints via FastAPI and `@elumia/api-client`, adds the `Workouts` tab to the `(app)` Precision Dock (`Home · Workouts · Profile`; `Habits` remains reserved for `US-0006`), and replaces the `Home` "Workspace ready" placeholder card with a live Weekly Workout Summary.

## Acceptance Criteria

Every criterion must be objectively verifiable through automated tests or inspection:

1. **AC-1 (Database Schema, Standard Catalog & `FORCE RLS` Isolation):** Given the new passwordless Supabase SQL migrations applied to PostgreSQL 17, when verified via `supabase db reset` and `pytest` RLS integration tests (`elumia_api` with `SET LOCAL ROLE authenticated`), then:
   - `app.exercises`, `app.workout_sessions`, and `app.workout_sets` exist in the `app` schema (excluded from PostgREST) with `ENABLE ROW LEVEL SECURITY`, `FORCE ROW LEVEL SECURITY`, `ON DELETE CASCADE` to `auth.users(id)`, `CHECK` constraints enforcing modality-specific fields (`strength`: `reps` required, cardio fields `NULL`; `cardio`: `duration_seconds` required, strength fields `NULL`), and indexes covering all FK and RLS filter columns;
   - a curated baseline catalog of ~40–50 standard strength and cardio exercises (`user_id IS NULL`) is pre-populated idempotently and is strictly **read-only** for `authenticated` users (any `INSERT`, `UPDATE`, or `DELETE` against global rows is denied by RLS);
   - user custom exercises (`user_id = auth.uid()`), workout sessions, and workout sets are strictly isolated per user with zero cross-user read, update, or delete exposure.
2. **AC-2 (Exercise Catalog & Custom Exercise CRUD API):** Given authenticated requests to `/v1/exercises`, when verified by `pytest`, then:
   - `GET /v1/exercises` returns both standard catalog exercises and the caller's own custom exercises (supporting filtering by `modality`, `muscle_group`, `scope`, and case-insensitive `search`), including `slug` (`str | None`, populated for standard catalog exercises for deterministic movement-artwork mapping) and an `is_in_use: bool` flag indicating whether the exercise is referenced by any logged workout set;
   - `POST /v1/exercises`, `PUT /v1/exercises/{exercise_id}`, and `DELETE /v1/exercises/{exercise_id}` allow creating, updating, and deleting the caller's own custom exercises (`409 conflict` on duplicate custom name per user, when changing `modality` on a custom exercise already referenced by existing sets while still allowing `name`/`muscle_group`/`equipment` edits, or when deleting an exercise referenced by existing sets; `403 forbidden` when attempting to mutate/delete a global catalog exercise; `404 not_found` for nonexistent or other users' exercises);
   - all request schemas enforce `extra="forbid"` and return canonical `ErrorResponse` envelopes.
3. **AC-3 (Hybrid Workout Session CRUD, Duplication & Backend `[pr: ★]` Calculation):** Given authenticated requests to `/v1/workouts`, when verified by `pytest`, then:
   - `POST /v1/workouts`, `GET /v1/workouts`, `GET /v1/workouts/{session_id}`, `PUT /v1/workouts/{session_id}`, and `DELETE /v1/workouts/{session_id}` support hybrid sessions containing strength sets (`reps`, canonical `weight_kg`, optional `rpe` in `1.0..10.0` step `0.5`) and/or cardio entries (`duration_seconds`, optional canonical `distance_km`, optional `rpe`), validating every `exercise_id` and its `modality` inside a single transaction, normalizing `weight_kg = 0` and `distance_km = 0` to `null`, rejecting future `performed_at` timestamps beyond `+5 minutes` clock-skew tolerance with `422 validation_error`, and preserving existing `performed_at` on `PUT` when omitted;
   - `GET /v1/workouts` supports server-side filtering via `?session_type=all|strength|cardio|hybrid&limit=20&offset=0` and returns a paginated envelope (`{ items, total, limit, offset, has_more }`) where each session summary also includes its ordered per-exercise summary rows (`exercises[]`, with `exercise_slug`, set/rep/top-metric rollups, `has_pr`, and ordered set telemetry points for the intra-session `ConstellationChart`);
   - `POST /v1/workouts/{session_id}/duplicate` atomically clones an existing user-owned session and all its ordered sets into a new session without mutating the source session;
   - FastAPI computes `is_pr` per exercise on read from persisted history (weighted strength: highest `weight_kg` with `reps` tie-breaker; bodyweight strength: highest `reps`; cardio with distance: longest `distance_km` with fastest `MIN(duration_seconds)` tie-breaker; duration-only cardio: longest `duration_seconds`), using a strict single chronological winner (`performed_at ASC, entry_order ASC, set_number ASC, id ASC`) for ties so only the first occurrence receives `is_pr = true` and editing or deleting sessions immediately keeps `[pr: ★]` flags accurate without stale stored flags.
4. **AC-4 (Weekly Workout Summary & Timezone-Aware Streak API):** Given authenticated requests to `GET /v1/workouts/summary`, when verified by `pytest`, then:
   - FastAPI validates the caller's `app.profiles.timezone` via `zoneinfo.ZoneInfo` (falling back safely to `"UTC"` if missing or invalid) and computes current ISO week (Monday–Sunday) boundaries, returning `sessions_count`, canonical `total_volume_kg`, canonical `total_distance_km`, `weekly_streak_weeks` (consecutive active ISO weeks), `pr_count_this_week`, and nullable `last_session`.
5. **AC-5 (OpenAPI 3.1 Contract & CORS Readiness):** Given updated FastAPI routes and schemas, when OpenAPI export and package build run, then:
   - `apps/api/src/api/main.py` allows `GET`, `POST`, `PUT`, `DELETE`, `OPTIONS` in `CORSMiddleware`;
   - `uv run python scripts/export_openapi.py --check` passes with zero drift and `@elumia/api-client` regenerates and builds cleanly into `dist/` with zero manual DTO duplication in `apps/mobile/`.
6. **AC-6 (Precision Dock `Workouts` Tab, Hybrid Logger, Custom Exercises & Unit Conversion):** Given an authenticated, onboarded user in `apps/mobile/` on iOS, Android, or Web, when verified by `jest-expo` + RNTL tests, then:
   - the `(app)` Style A Precision Dock renders 3 active tabs (`Home`, `Workouts`, `Profile`; no placeholder `Habits` tab);
   - the `Workouts` stack (`/(app)/workouts`, `/new`, `/[id]`, `/exercises`) lets users:
     - browse server-filtered paginated workout history (`All | Strength | Cardio | Hybrid` with distinct empty states for empty history vs. empty filter results), where each session card displays its title + date/duration header, a normalized intra-session `ConstellationChart` (`Set 1 → Set N`, color-coded per exercise with `PR★` nodes), a complete uncapped compact table of all exercises in the session (left single-frame movement artwork keyed by `slug` (`US-0004` ships one shared placeholder image for all 45 standard slugs; the per-exercise illustrations are delivered by `TASK-0029`) with Observatory SVG fallback for custom exercises + chart color bar, exercise name, set/rep or duration summary, top weight/time with `★` if PR), and an inline `Duplicate` action;
     - create/edit hybrid sessions with a minimal header (Style B title + single collapsible metadata accordion for Date/Time, Duration, and Notes), grouped exercise blocks with wide set rows and a per-block `[+RPE]` toggle (auto-enabled when editing/duplicating sessions that contain RPE values), previous-set prefill, disabled last-set removal, inline field validation + preserved form state on `422`/`409`/network errors, in-flight mutation locks, a sticky bottom footer (`[ + Exercise ]` + `[ Save ]`), and the Precision Dock hidden during logging/editing;
     - pick exercises via a muscle-group sectioned `ExercisePickerModal` (`CHEST`, `BACK`, `LEGS`, ..., `CARDIO`, `CUSTOM`) with text search, inline `+ Custom` creation, and movement thumbnails;
     - inspect session details (`/[id]`) with an extended intra-session `ConstellationChart`, full grouped exercise set blocks, `brandAmber` `[pr: ★]` `TelemetryTag` badges (plus a post-save PR summary banner), a sticky bottom action bar (`[ Edit ]` + `[ Duplicate ]`), `Delete Session` with explicit confirmation in the top bar, and `?mode=edit` cloned-session banner with `Discard` and Back-navigation guard (*Keep as-is / Discard clone / Continue editing*);
     - manage exercises in `workouts/exercises.tsx` with `MY CUSTOM` pinned at the top (disabling `modality` changes and `Delete` when `is_in_use` is true), followed by muscle-group sections of standard exercises and a Create/Edit custom exercise Modal;
   - all weight, volume, and distance displays and numeric inputs convert cleanly between canonical `kg`/`km` and `lb`/`mi` based on `profiles.unit_system` (normalizing `,` -> `.`, tracking per-cell dirty state in edit mode to prevent round-trip conversion drift, accepting cardio durations in `MM:SS` including `MM > 59` or `H:MM:SS`, and accepting optional session duration in integer minutes `0..1440`), using [DESIGN_SYSTEM.md](../../designs/DESIGN_SYSTEM.md) tokens and primitives (`ObservatoryCard`, `Button`, `TelemetryTag`, `FormField`, `SegmentedControl`, `ErrorBanner`).
7. **AC-7 (`Home` Weekly Summary Replacement & Verification):** Given an authenticated, onboarded user on `/(app)/home`, when verified by `jest-expo` + RNTL and full repo checks, then:
   - the `US-0002`/`US-0003` "Workspace ready" placeholder card (and temporary `US-0003` UI Specimen cards) are replaced by the **Weekly Workout Summary** `ObservatoryCard` (`SEC.01 // WEEKLY TELEMETRY`) positioned above `SEC.02 // ACCOUNT & THEME` (whose CTA becomes `secondary` so `+ Log Workout` is the sole `brandAmber` primary CTA on `Home`), displaying weekly sessions, total volume, total distance in a 3-column tabular grid, weekly streak, weekly PR count (when `> 0`), a clickable `LAST · <title>` shortcut (`→`) navigating directly to `/(app)/workouts/[last_id]` (when present), `+ Log Workout` + `History` actions, retryable error state, and a zero-shift 0-session empty state;
   - all backend, OpenAPI client, and mobile verification commands (`uv run ruff check`, `uv run pytest -rs`, `uv run python scripts/export_openapi.py --check`, `pnpm --filter @elumia/api-client run build`, `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`) pass and impacted EGM `README.md` contracts and `docs/INDEX.md` are updated.

## Out of Scope

- Multi-session/interval Observatory SVG visualizations (`Signal Waveform`, `Step Telemetry Trace`, `Dot-Matrix Spectrogram`, `Orbital Goal Rings`) — deferred to `US-0005` / `US-0006` / Future. (Intra-session `Constellation Workout Map` is included in `US-0004`.)
- Reusable workout templates/routines and live workout or rest timers — deferred to `US-0005`.
- Daily Habits module and 4th Precision Dock tab (`Habits`) — deferred to `US-0006`.
- Personal Goals module — deferred to Future.
- Offline write queues/sync, Redis, dedicated asynchronous workers, and microservices (excluded per [AGENTS.md](../../../AGENTS.md)).
- New third-party runtime or dev dependencies without explicit human approval.

## Dependencies and Constraints

- **Story / ADR dependencies:**
  - Builds on `US-0001` (Auth/Onboarding/Profile & RLS), `US-0002` (App Shell & Avatar), `US-0003` (Observatory Design System & Space Themes), [DESIGN_SYSTEM.md](../../designs/DESIGN_SYSTEM.md) (`Approved`), [ADR-0001](../../architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md) (`Accepted`), and [ADR-0002](../../architecture/adr/ADR-0002-session-persistence-web-client-contract.md) (`Accepted`).
  - Requires explicit human approval before applying PostgreSQL schema/RLS migrations (`supabase/migrations/`) per [AGENTS.md](../../../AGENTS.md).
- **Technical and security constraints:**
  - Strict `ES256` JWT verification prior to DB connection checkout; every query executes inside a transaction on `elumia_api` (`NOINHERIT NOBYPASSRLS`) with `SET LOCAL ROLE authenticated`.
  - Zero `USING (true)` RLS policies; global exercises use explicit `user_id IS NULL OR user_id = (SELECT auth.uid())` on `SELECT` only and strict `user_id = (SELECT auth.uid())` on writes.
  - Zero new packages required in `apps/api/`, `packages/api-client/`, or `apps/mobile/`.
  - All UI components must conform strictly to [DESIGN_SYSTEM.md](../../designs/DESIGN_SYSTEM.md) (no ad-hoc hex colors; `JetBrains Mono` with `tabular-nums` for telemetry metrics).

## Derived Tasks

- [x] [`TASK-0022`](../../delivery/tasks/archive/US-0004/TASK-0022-supabase-workouts-schema-rls-catalog-seed.md) (`#35`) — Create `app.exercises`, `app.workout_sessions`, `app.workout_sets` Schema, `FORCE RLS` & 45-Exercise Catalog Seed (`supabase`)
- [x] [`TASK-0023`](../../delivery/tasks/archive/US-0004/TASK-0023-api-exercises-crud-errors-cors-rls-tests.md) (`#36`) — FastAPI Typed Errors, CORS Update, `/v1/exercises` CRUD & Exercise RLS Tests (`apps/api`)
- [x] [`TASK-0024`](../../delivery/tasks/archive/US-0004/TASK-0024-api-workouts-crud-duplicate-pr-summary-tests.md) (`#37`) — FastAPI Hybrid Workouts CRUD, Atomic Duplication, Derived `[pr: ★]`, Weekly Summary (`/v1/workouts`) & RLS Tests (`apps/api`)
- [x] [`TASK-0025`](../../delivery/tasks/archive/US-0004/TASK-0025-api-client-workouts-openapi-codegen-build.md) (`#38`) — Export Updated OpenAPI 3.1 Schema and Regenerate/Build `@elumia/api-client` (`packages/api-client`)
- [x] [`TASK-0026`](../../delivery/tasks/archive/US-0004/TASK-0026-mobile-workouts-units-logger-detail-pr-tests.md) (`#39`) — Mobile Workouts Unit Conversion (`units.ts`), Grouped-Block Hybrid Logger (`new.tsx`), Session Detail/Edit (`[id].tsx`), `[pr: ★]` Badges & Flow Tests (`apps/mobile`)
- [x] [`TASK-0027`](../../delivery/tasks/archive/US-0004/TASK-0027-mobile-dock-workouts-history-catalog-home-summary.md) (`#40`) — Mobile 3-Tab Precision Dock, Workouts History Feed (`index.tsx`), Exercise Catalog (`exercises.tsx`), `Home` Weekly Summary (`home.tsx`) & Tests (`apps/mobile`)
- [x] [`TASK-0028`](../../delivery/tasks/archive/US-0004/TASK-0028-egm-readme-contracts-docs-sync-us-0004.md) (`#41`) — Sync EGM `README.md` Contracts & `docs/INDEX.md` for `US-0004` (`docs`)

## Definition of Ready Checklist

Before transitioning to `Ready`, verify every item in [DEFINITION_OF_READY.md](../../delivery/DEFINITION_OF_READY.md):

- [x] Product scope and roadmap approved in [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) (`US-0004` Section 3.5).
- [x] Technical design ([us-0004-workouts-core.md](../../designs/features/us-0004-workouts-core.md)) reviewed and approved by the user (including PostgreSQL schema & `FORCE RLS` migration approval).
- [x] Testable acceptance criteria and explicit *Out of Scope* defined.
- [x] Dependencies, API/data contracts, and security controls clarified with zero blocking ambiguities.
