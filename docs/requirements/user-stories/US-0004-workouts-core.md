# US-0004: Workouts Core — Hybrid Sessions, Exercise Catalog, PR Badges & Weekly Home Summary

- **ID:** `US-0004`
- **Tracking Issue:** `pending`
- **Status:** `Ready` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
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
   - `GET /v1/exercises` returns both standard catalog exercises and the caller's own custom exercises (supporting filtering by `modality`, `muscle_group`, `scope`, and case-insensitive `search`);
   - `POST /v1/exercises`, `PUT /v1/exercises/{exercise_id}`, and `DELETE /v1/exercises/{exercise_id}` allow creating, updating, and deleting the caller's own custom exercises (`409 conflict` on duplicate custom name per user or when deleting an exercise referenced by existing sets; `403 forbidden` when attempting to mutate/delete a global catalog exercise; `404 not_found` for nonexistent or other users' exercises);
   - all request schemas enforce `extra="forbid"` and return canonical `ErrorResponse` envelopes.
3. **AC-3 (Hybrid Workout Session CRUD, Duplication & Backend `[pr: ★]` Calculation):** Given authenticated requests to `/v1/workouts`, when verified by `pytest`, then:
   - `POST /v1/workouts`, `GET /v1/workouts`, `GET /v1/workouts/{session_id}`, `PUT /v1/workouts/{session_id}`, and `DELETE /v1/workouts/{session_id}` support hybrid sessions containing strength sets (`reps`, canonical `weight_kg`, optional `rpe` in `1.0..10.0` step `0.5`) and/or cardio entries (`duration_seconds`, optional canonical `distance_km`, optional `rpe`), validating every `exercise_id` and its `modality` inside a single transaction;
   - `POST /v1/workouts/{session_id}/duplicate` atomically clones an existing user-owned session and all its ordered sets into a new session without mutating the source session;
   - FastAPI computes `is_pr` per exercise on read from persisted history (weighted strength: highest `weight_kg` with `reps` tie-breaker; bodyweight strength: highest `reps`; cardio with distance: longest `distance_km`; duration-only cardio: longest `duration_seconds`) so editing or deleting sessions immediately keeps `[pr: ★]` flags accurate without stale stored flags.
4. **AC-4 (Weekly Workout Summary & Timezone-Aware Streak API):** Given authenticated requests to `GET /v1/workouts/summary`, when verified by `pytest`, then:
   - FastAPI computes current ISO week (Monday–Sunday) boundaries using the caller's `app.profiles.timezone` (falling back to `"UTC"`), returning `sessions_count`, canonical `total_volume_kg`, canonical `total_distance_km`, `weekly_streak_weeks` (consecutive active ISO weeks), `pr_count_this_week`, and nullable `last_session`.
5. **AC-5 (OpenAPI 3.1 Contract & CORS Readiness):** Given updated FastAPI routes and schemas, when OpenAPI export and package build run, then:
   - `apps/api/src/api/main.py` allows `GET`, `POST`, `PUT`, `DELETE`, `OPTIONS` in `CORSMiddleware`;
   - `uv run python scripts/export_openapi.py --check` passes with zero drift and `@elumia/api-client` regenerates and builds cleanly into `dist/` with zero manual DTO duplication in `apps/mobile/`.
6. **AC-6 (Precision Dock `Workouts` Tab, Hybrid Logger, Custom Exercises & Unit Conversion):** Given an authenticated, onboarded user in `apps/mobile/` on iOS, Android, or Web, when verified by `jest-expo` + RNTL tests, then:
   - the `(app)` Style A Precision Dock renders 3 active tabs (`Home`, `Workouts`, `Profile`; no placeholder `Habits` tab);
   - the `Workouts` stack (`/(app)/workouts`, `/new`, `/[id]`, `/exercises`) lets users browse filterable workout history (`All | Strength | Cardio | Hybrid`), create/edit/delete hybrid sessions via grouped exercise blocks with previous-set prefill, duplicate any session directly from its History card or Detail view via `POST /v1/workouts/{id}/duplicate` (opening the clone immediately in edit mode with a `Discard` option), manage custom exercises, and view signature `brandAmber` `[pr: ★]` `TelemetryTag` badges (plus a post-save PR summary banner when records are achieved);
   - all weight, volume, and distance displays and numeric inputs convert cleanly between canonical `kg`/`km` and `lb`/`mi` based on `profiles.unit_system`, using [DESIGN_SYSTEM.md](../../designs/DESIGN_SYSTEM.md) tokens and primitives (`ObservatoryCard`, `Button`, `TelemetryTag`, `FormField`, `SegmentedControl`, `ErrorBanner`).
7. **AC-7 (`Home` Weekly Summary Replacement & Verification):** Given an authenticated, onboarded user on `/(app)/home`, when verified by `jest-expo` + RNTL and full repo checks, then:
   - the `US-0002`/`US-0003` "Workspace ready" placeholder card (and temporary `US-0003` UI Specimen cards) are replaced by the **Weekly Workout Summary** `ObservatoryCard` (`SEC.01 // WEEKLY TELEMETRY`) positioned above `SEC.02 // ACCOUNT & THEME` (whose CTA becomes `secondary` so `+ Log Workout` is the sole `brandAmber` primary CTA on `Home`), displaying weekly sessions, total volume, total distance in a 3-column tabular grid, weekly streak, weekly PR count (when `> 0`), last-session one-liner (when present), `+ Log Workout` + `History` actions, retryable error state, and a zero-shift 0-session empty state;
   - all backend, OpenAPI client, and mobile verification commands (`uv run ruff check`, `uv run pytest -rs`, `uv run python scripts/export_openapi.py --check`, `pnpm --filter @elumia/api-client run build`, `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`) pass and impacted EGM `README.md` contracts and `docs/INDEX.md` are updated.

## Out of Scope

- Advanced Observatory SVG visualizations (`Constellation Workout Map`, `Signal Waveform`, `Step Telemetry Trace`, `Dot-Matrix Spectrogram`, `Orbital Goal Rings`) — deferred to `US-0005` / `US-0006` / Future.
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

- [ ] `pending` — Tasks will be decomposed via `github-task-planner` after human review and approval of `US-0004` and [us-0004-workouts-core.md](../../designs/features/us-0004-workouts-core.md).

## Definition of Ready Checklist

Before transitioning to `Ready`, verify every item in [DEFINITION_OF_READY.md](../../delivery/DEFINITION_OF_READY.md):

- [x] Product scope and roadmap approved in [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) (`US-0004` Section 3.5).
- [x] Technical design ([us-0004-workouts-core.md](../../designs/features/us-0004-workouts-core.md)) reviewed and approved by the user (including PostgreSQL schema & `FORCE RLS` migration approval).
- [x] Testable acceptance criteria and explicit *Out of Scope* defined.
- [x] Dependencies, API/data contracts, and security controls clarified with zero blocking ambiguities.
