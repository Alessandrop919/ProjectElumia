# ProjectElumia V1 Vertical Slice: Authentication, Onboarding, and Account Profile

*   **Author:** Alessandro Petrini
*   **Status:** Approved
*   **Date:** 2026-12-02

--------------------------------------------------------------------------------

## Overview

This document specifies the first vertical slice of **ProjectElumia**: user authentication, first-time account setup (onboarding), and account profile management across iOS, Android, and Web (`apps/mobile/`), backed by the Python/FastAPI service (`apps/api/`), a generated TypeScript API client (`packages/api-client/`), and Supabase PostgreSQL and Auth (`supabase/`).

Before adding future product domain modules, the platform needs a verified identity, authorization, and data-isolation foundation. This slice proves the full path from the cross-platform Expo client through FastAPI to PostgreSQL with Row Level Security (RLS), while keeping the account profile separate from future domain data.

## The Problem

The repository currently contains a scaffolded monorepo (`apps/mobile/` with the temporary `create-expo-app` demo, `apps/api/` with only `GET /health`, empty `packages/api-client/`, and an unmigrated local `supabase/` configuration). No user can sign up, authenticate, persist a session, or read and update user-owned data through the backend.

Introducing authentication and profile management without trust boundaries and state modeling creates four structural risks that require significant rework to undo later:

1.  **Broken trust boundaries:** Calling PostgREST directly from the client bypasses FastAPI validation, while connecting FastAPI with `service_role` or `postgres` (`BYPASSRLS`) silently disables PostgreSQL RLS.
2.  **Weak local-to-production parity:** Disabling email confirmation or relying on shared HS256 secrets locally hides redirect, deep-link, and asymmetric JWKS failures until deployment.
3.  **Ambiguous onboarding state:** Creating incomplete profile rows automatically on signup or relying on `404` responses blurs the distinction between an unconfigured account and a completed profile.
4.  **Manual contract drift:** Hand-writing TypeScript API models in `apps/mobile/` duplicates FastAPI Pydantic schemas and breaks silently as endpoints evolve.

This design resolves these four risks in a single V1 vertical slice: Expo handles credential flows directly with Supabase Auth, FastAPI verifies asymmetric JWKS tokens and enforces RLS via a dedicated `NOBYPASSRLS` PostgreSQL role on an isolated schema, `packages/api-client/` is generated from FastAPI's OpenAPI specification, and onboarding state is projected by `GET /v1/me` from `app.profiles` row existence.

## Goals

*   **Authentication lifecycle:** Users can sign up with email and password (minimum 8 characters), verify their email address (mandatory in both local development via Mailpit and production), log in, recover and reset a forgotten password via email (same-device PKCE in V1), and sign out of the current device only (`scope: 'local'`).
*   **Defense-in-depth authorization:** FastAPI independently validates Supabase asymmetric JWTs via JWKS (`ES256` allow-list, signature, `iss`, `aud`, `role == "authenticated"`, `exp`, `sub`) and executes all user database queries inside non-autocommit transactions scoped with a `NOBYPASSRLS` database role (`elumia_api`) and `SET LOCAL ROLE authenticated`. Application tables are isolated from PostgREST so clients cannot bypass FastAPI.
*   **Atomic lazy account profile creation:** Users must save a non-empty `display_name` (alongside optional pre-filled `locale`, `timezone`, and `unit_system` preferences) in a single atomic `PUT /v1/me/profile` request before entering the main app. Row existence in `app.profiles` is the sole onboarding completion signal (`display_name NOT NULL`). Users can also sign out from the onboarding screen.
*   **Single contract source of truth:** FastAPI's OpenAPI schema drives generated TypeScript types and a typed fetch client in `packages/api-client/` via `@hey-api/openapi-ts`, with zero manual model duplication in `apps/mobile/`.
*   **Cross-platform session resilience:** The slice runs on iOS, Android, and Web (`web.output: "single"`), persists sessions via `expo-secure-store` on native and `window.localStorage` on Web, refreshes expired tokens via `supabase-js` (`autoRefreshToken` + `AppState`), forces re-login on invalid or revoked sessions, and preserves the session with a retryable error state during bootstrap network outages or upstream auth service outages (`503`).
*   **Verification coverage:** Automated `pytest` (unit + RLS integration) and `jest-expo` + React Native Testing Library suites verify API, RLS, and client behavior, complemented by targeted manual checks on Web (with Mailpit) and an Android Development Build.

## Non-Goals

*   **Future product domain modules:** All domain-specific data models and features beyond core account identity and profile settings are excluded from V1.
*   **Avatar image upload and Supabase Storage:** `avatar_url`, Storage buckets, Storage RLS policies, image pickers, MIME/size validation, and file lifecycle management are deferred until a later slice.
*   **Advanced authentication methods and cross-device password recovery:** OAuth providers (Google, Apple, etc.), MFA, email address changes, multi-device session management screens, and cross-device/OTP password recovery templates are deferred.
*   **In-app account deletion execution:** Account deletion is deferred prior to public release; V1 only establishes schema readiness (`ON DELETE CASCADE` from `auth.users`).
*   **Offline mode with synchronization and additional infrastructure:** Offline sync, Redis, dedicated async workers, and microservices are excluded.
*   **Preemptive `SecureStore` chunking or encryption:** No custom chunking or AES wrapper is built before measuring Supabase v2 session payload behavior during Android Development Build verification.
*   **Automated browser E2E, SQL test harnesses, and native E2E suites:** Playwright Web E2E + Mailpit automation, `pgTAP`, Detox, and Maestro are deferred out of V1. V1 relies on `pytest` (unit + RLS integration), `jest-expo` + RNTL, and targeted manual checks on Web and an Android Development Build (with iOS verification deferred prior to an iOS release build).

## Open Questions

*   **Question 1 (`expo-secure-store` 2048-byte limit on Android):** Supabase v2 session JSON can exceed the 2048-byte Android `expo-secure-store` limit. If Android Development Build verification shows `expo-secure-store` rejecting or truncating the session payload, activate a chunked key-storage adapter in `session-storage.ts` (see [Risks & Mitigations](#risks--mitigations)).

## Critical User Journeys (CUJs)

### CUJ 1: Sign Up, Mandatory Email Verification, and First-Time Profile Setup

*   **Given:** An unauthenticated user on iOS, Android, or Web with an unused email address and a password of at least 8 characters.
*   **When:** The user registers (with password confirmation), opens the verification email link (via Mailpit locally, redirecting to `/callback` on Web or `elumia://callback` on mobile), and submits a valid `display_name` with optional pre-filled preferences (`locale`, `timezone`, `unit_system`) on the onboarding profile-setup screen.
*   **Then:** Unverified login attempts are rejected before confirmation. Opening the verification link on the same device exchanges the PKCE code in `callback.tsx` and authenticates the user directly into `GET /v1/me` (opening the link on another device without the local `code_verifier` still confirms the account server-side and displays a fallback prompting manual sign-in on `/(auth)/login`). On first authenticated bootstrap, `GET /v1/me` returns `onboarding_state = "needs_profile"` (`profile: null`); submitting `PUT /v1/me/profile` atomically creates the `app.profiles` row (`display_name NOT NULL`), returns `onboarding_state = "completed"`, and navigates to the profile screen.

### CUJ 2: Incomplete Onboarding Enforcement and Account Switch

*   **Given:** An authenticated user who has verified their email and closed the app before submitting `PUT /v1/me/profile`.
*   **When:** The user reopens the app and the stored session is restored (or taps "Sign out" on the onboarding screen if signed into the wrong account).
*   **Then:** `GET /v1/me` returns `onboarding_state = "needs_profile"` and the router blocks access to the main app until `PUT /v1/me/profile` succeeds. Tapping "Sign out" invokes `signOut({ scope: 'local' })` and returns to `/(auth)/login`.

### CUJ 3: Session Restoration, Token Refresh, and Transient Network Failure

*   **Given:** A logged-in, onboarded user who closes and reopens or backgrounds and resumes the app.
*   **When:** (a) The access token is expired while the refresh token is valid, (b) the refresh token has been revoked, or (c) the device temporarily loses connectivity to FastAPI or Supabase (or FastAPI returns `503` due to an upstream JWKS fetch failure).
*   **Then:** In (a), `supabase-js` refreshes the session automatically via `autoRefreshToken` and `AppState` foreground hooks, and API requests succeed without re-login. In (b), the client clears local session state and redirects to `/(auth)/login`. In (c), if the failure occurs during app bootstrap (`GET /v1/me`), the local session is preserved and the UI displays a retryable error screen; if it occurs during a form submission, the form stays mounted with an in-place retryable error banner.

### CUJ 4: View and Edit Account Profile

*   **Given:** An authenticated, onboarded user viewing their profile screen.
*   **When:** The user updates `display_name`, `locale`, `timezone`, or `unit_system` via `PUT /v1/me/profile` and saves, then reloads or restarts the app.
*   **Then:** FastAPI validates the payload (rejecting blank `display_name`, invalid `unit_system`, invalid IANA `timezone`, malformed `locale`, explicit `null` for optional fields, or unknown fields via `extra="forbid"`), persists the update under PostgreSQL RLS, updates `updated_at`, and the updated values remain visible after restart.

### CUJ 5: Password Recovery and Reset (Same-Device PKCE)

*   **Given:** A verified user who forgot their password on a given device/browser.
*   **When:** The user requests a password reset email, opens the recovery link on the same device/browser (redirecting to `/reset-password` on Web or `elumia://reset-password` on mobile), and submits a new password of at least 8 characters (with confirmation).
*   **Then:** The `/reset-password` route enters `PasswordRecovery` mode before exchanging the PKCE code so `_layout.tsx` keeps the user on `reset-password` on both Web and native. After `supabase.auth.updateUser({ password })` succeeds (or if the user cancels), the client calls `supabase.auth.signOut({ scope: 'local' })` to clear the recovery session and navigates to `/(auth)/login`. The old password is no longer accepted, and the user can sign in with the new password. If opened on a different device or browser without the local PKCE `code_verifier`, the screen displays an error instructing the user to request a new reset link from the same device.

### CUJ 6: Single-Device Sign-Out and Cross-User Data Isolation

*   **Given:** User A is logged in on Device 1 and Device 2, and User B has a separate verified account and profile.
*   **When:** User A signs out on Device 1; and User B (or an unauthenticated caller) attempts to read or modify User A's profile or sends a missing, expired, `HS256`-signed, non-`authenticated`-role, or tampered JWT to FastAPI.
*   **Then:** Device 1 clears its local session (`signOut({ scope: 'local' })`) while Device 2 remains signed in. All invalid/missing JWT requests fail with `401 Unauthorized` before acquiring a database connection, and PostgreSQL RLS prevents User B from reading or modifying User A's row.

--------------------------------------------------------------------------------

## Technical Plan (Architecture)

### System Architecture & Trust Boundaries

ProjectElumia separates authentication (**Identity Plane**) from application logic and profile persistence (**Application Plane**). Clients never receive Supabase `service_role` credentials and cannot access application tables through PostgREST.

```mermaid
flowchart LR
    subgraph Client["apps/mobile (iOS, Android, Web SPA)"]
        UI["Expo Router UI\n(auth) / (onboarding) / (app)"]
        SBClient["supabase-js v2\nSecureStore (native) / localStorage (web)\nAppState refresh + expo-linking"]
        ApiClient["packages/api-client\n(@hey-api/openapi-ts generated client\n+ native interceptors)"]
    end

    subgraph Supabase["supabase/ (Local CLI / Cloud)"]
        GoTrue["Supabase Auth (GoTrue)\nES256 JWKS + Mailpit (local)"]
        PG["PostgreSQL 17\napp.profiles + RLS\n(excluded from PostgREST)"]
    end

    subgraph Backend["apps/api (FastAPI + psycopg_pool)"]
        JWKS["Async httpx + PyJWKSet Cache\n(ES256, 10m TTL, 60s kid cooldown, 503 on outage)"]
        API["GET /v1/me\nPUT /v1/me/profile"]
        DBDep["Transaction RLS Dependency\nelumia_api -> SET LOCAL ROLE authenticated"]
    end

    UI --> SBClient
    UI --> ApiClient
    SBClient -->|"Signup, Login, Verify,\nRefresh, Reset, Local SignOut"| GoTrue
    ApiClient -->|"HTTPS + Authorization: Bearer JWT"| JWKS
    JWKS -->|"Cached public keys\n/.well-known/jwks.json"| GoTrue
    JWKS -->|"Verified sub + role=authenticated"| API
    API --> DBDep
    DBDep -->|"Direct SQL (NOBYPASSRLS)\nSET LOCAL ROLE + set_config"| PG
```

### Database & Migration Layer (`supabase/`)

*   **Single Migration Engine:** `supabase/migrations/*.sql` owns all DDL, schemas, roles, grants, triggers, and RLS policies. Alembic is not used.
*   **Schema Isolation from PostgREST:** Application tables live in a dedicated `app` schema (`app.profiles`). Because `supabase/config.jsonc` exposes only `["public", "graphql_public"]` via PostgREST, `authenticated` users cannot query or mutate `app.profiles` through `/rest/v1/*`, forcing all profile mutations through FastAPI.
*   **Table Definition (`app.profiles`):**
    *   `id`: primary key referencing `auth.users(id)` with `ON DELETE CASCADE` (enables cascading deletion for future account deletion; email is never duplicated).
    *   `display_name`: required non-empty text (trimmed length `1..80`).
    *   `locale`: required text defaulting to `'en'` (trimmed length `2..35`).
    *   `timezone`: required text defaulting to `'UTC'` (trimmed length `1..64`).
    *   `unit_system`: required enum-constrained text (`'metric'` or `'imperial'`, defaulting to `'metric'`).
    *   `created_at` / `updated_at`: timestamps, with `updated_at` maintained by a `BEFORE UPDATE` trigger `app.set_updated_at()` (`SET search_path = ''`); no trigger is placed on `auth.users`.
*   **Least-Privilege Role, Credential Separation & RLS Enforcement:**
    *   An idempotent migration creates login role `elumia_api` (`LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS`) with **no password in Git**. Because of `NOINHERIT` and zero direct grants on `app.profiles`, any FastAPI query that omits `SET LOCAL ROLE authenticated` fails closed with `permission denied`.
    *   Local development provisions `elumia_api`'s password via `supabase/seed.sql` (`db.seed.enabled = true`); staging and production provision the password externally via managed secrets.
    *   Role grants execute `GRANT authenticated TO elumia_api`, `GRANT USAGE ON SCHEMA app TO authenticated`, and `GRANT SELECT, INSERT, UPDATE ON app.profiles TO authenticated` (no `DELETE` grant in V1).
    *   RLS is enabled and forced (`ENABLE ROW LEVEL SECURITY`, `FORCE ROW LEVEL SECURITY`) on `app.profiles` with three policies for role `authenticated`:
        *   `SELECT`: `USING (id = (SELECT auth.uid()))`
        *   `INSERT`: `WITH CHECK (id = (SELECT auth.uid()))`
        *   `UPDATE`: `USING (id = (SELECT auth.uid())) WITH CHECK (id = (SELECT auth.uid()))`
*   **Auth Configuration (`supabase/config.jsonc`):**
    *   Mandatory email confirmations (`auth.email.enable_confirmations = true`, locally verified via Mailpit on port `54324`) and `auth.minimum_password_length = 8`.
    *   Redirect allow-list: `site_url = "http://localhost:8081"` and `additional_redirect_urls` enumerating exact Expo Router paths (`/callback` and `/reset-password` for `http://localhost:8081`, `http://127.0.0.1:8081`, and `elumia://`, with no open wildcards).
    *   Deterministic local ES256 signing keys via `"signing_keys_path": "./signing_keys.json"` (already commented on line 199 of `supabase/config.jsonc` and excluded from Git via `supabase/.gitignore`).

### Backend API Layer (`apps/api/`)

*   **App Construction vs. `lifespan` Initialization (`pydantic-settings`):**
    *   Because Starlette forbids calling `app.add_middleware()` inside `lifespan`, a lightweight `CorsSettings(BaseSettings)` (`cors_origins: list[str] = []`, `extra="ignore"`) is read at app construction to register `CORSMiddleware(allow_origins=..., allow_credentials=False, allow_methods=["GET", "PUT", "OPTIONS"], allow_headers=["Authorization", "Content-Type"])`.
    *   Full runtime `Settings` (`extra="ignore"` so test-only variables such as `TEST_ADMIN_DATABASE_URL` in `.env` do not fail startup), the `psycopg_pool.AsyncConnectionPool`, and the async JWKS verifier are initialized lazily inside FastAPI `lifespan` and stored on `app.state`. Importing `api.main:app` for `export_openapi.py` or `test_health.py` requires zero environment variables.
*   **Bounded Async JWKS Verification (`httpx` + `pyjwt[crypto]`):**
    *   Extracts `Authorization: Bearer <token>` and rejects missing/malformed tokens with `401` before acquiring any database connection.
    *   Derives `jwks_url = f"{settings.supabase_url.rstrip('/')}/auth/v1/.well-known/jwks.json"` and fetches keys asynchronously with a shared `httpx.AsyncClient(timeout=5.0)` into `jwt.PyJWKSet`.
    *   Protects cache refreshes with a singleflight `asyncio.Lock`, a 10-minute TTL (`jwks_cache_ttl_seconds = 600`), and a 60-second unknown-`kid` refetch cooldown (preventing unknown-`kid` request floods from saturating upstream Auth or worker threads). Stale-while-revalidate grace windows and startup pre-warming are excluded from V1.
    *   Enforces `algorithms=["ES256"]`, `iss`, `aud == "authenticated"`, `role == "authenticated"`, `exp`, `nbf` (30s leeway), and UUID `sub`.
    *   Maps upstream network, timeout, or 5xx JWKS fetch failures to HTTP `503 Service Unavailable` (`code: "auth_service_unavailable"`); maps unknown `kid`, invalid signatures, or invalid claims to HTTP `401 Unauthorized` (`code: "unauthorized"`).
*   **Transaction-Scoped `psycopg_pool` + RLS Dependency:**
    *   Uses `psycopg[binary]` and `psycopg_pool.AsyncConnectionPool` directly (no SQLAlchemy ORM layer in V1) with bounded pool settings (`open=False`, `min_size=1`, `max_size=10`, `timeout=5.0`), `prepare_threshold=None` for Supavisor transaction-pooling compatibility, and `statement_timeout=5000` (5 seconds).
    *   Every authenticated endpoint depends on `get_authenticated_db(user)`, which enforces the non-autocommit transaction invariant (`async with conn.transaction():`), sets bound transaction-local parameters (`request.jwt.claims` containing `{ "sub", "role", "aud" }` and `request.jwt.claim.sub`), executes `SET LOCAL ROLE authenticated`, and yields the connection. Commit or rollback resets the role and settings before returning the connection to the pool.
*   **REST Endpoints:**
    *   `GET /health` — existing unauthenticated health check.
    *   `GET /v1/me` — returns `200 OK` with `MeResponse`.
    *   `PUT /v1/me/profile` — single atomic idempotent upsert endpoint for both first-time onboarding setup and subsequent profile edits, keyed by verified JWT `sub`. Requires trimmed non-empty `display_name`; optional `locale`, `timezone`, and `unit_system` use DB defaults on `INSERT` (`'en'`, `'UTC'`, `'metric'`) and preserve existing column values on `UPDATE` when omitted; explicit `null` values for present optional keys and unknown fields (`extra="forbid"`) are rejected with `422`. Returns `200 OK` with `MeResponse`.
    *   The `/v1` `APIRouter` registers `responses={422: {"model": ErrorResponse}}` and `main.py` overrides `RequestValidationError` so FastAPI's OpenAPI schema and runtime validation payloads share the same `ErrorResponse` contract.

#### API Request and Response Schemas

| Model | Field | Type / Constraints | Notes |
| :--- | :--- | :--- | :--- |
| **`ProfileResponse`** | `display_name` | `string` (1..80) | Trimmed non-empty display name |
| | `locale` | `string` (2..35) | BCP-47-like tag, defaults to `"en"` |
| | `timezone` | `string` (1..64) | Valid IANA timezone, defaults to `"UTC"` |
| | `unit_system` | `"metric" \| "imperial"` | Defaults to `"metric"` |
| | `created_at`, `updated_at` | `string` | ISO-8601 UTC timestamps |
| **`MeResponse`** | `user_id` | `UUID` (string) | Verified JWT `sub` |
| | `profile` | `ProfileResponse \| null` | `null` before first `PUT /v1/me/profile` |
| | `onboarding_state` | `"needs_profile" \| "completed"` | Derived from `profile is not None` |
| **`ProfileUpsertRequest`** (`extra="forbid"`) | `display_name` | `string` (required, trimmed 1..80) | Rejects blank/whitespace-only (`422`) |
| | `locale` | `string` (optional; explicit `null` rejected `422`) | Regex `^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$` |
| | `timezone` | `string` (optional; explicit `null` rejected `422`) | Validated against `zoneinfo.available_timezones()` (with `tzdata`) |
| | `unit_system` | `"metric" \| "imperial"` (optional; explicit `null` rejected `422`) | Enum validation |
| **`ErrorResponse`** | `error.code` | `string` | Canonical code from taxonomy below |
| | `error.message` | `string` | Human-readable summary |
| | `error.details` | `list \| dict \| null` | Validation details or `null` |

#### Error Taxonomy

| HTTP Status | `error.code` | Trigger |
| :--- | :--- | :--- |
| `401` | `unauthorized` | Missing/malformed Bearer token, unknown `kid`, invalid signature/alg/`iss`/`aud`/`exp`, or `role != "authenticated"` |
| `422` | `validation_error` | FastAPI `RequestValidationError` (blank `display_name`, invalid enum/IANA timezone/locale, explicit `null`, or forbidden extra field) |
| `503` | `auth_service_unavailable` | Upstream Supabase JWKS endpoint timeout, network failure, or 5xx response |
| `500` | `internal_error` | Unhandled server error (never leaks stack traces or `Authorization` headers) |

### Shared API Contract (`packages/api-client/`)

*   `apps/api/scripts/export_openapi.py` dumps FastAPI's OpenAPI 3.1 JSON schema deterministically to `packages/api-client/openapi.json` without starting a server or requiring `.env`.
*   `@hey-api/openapi-ts` (using `@hey-api/client-fetch`) generates TypeScript models and typed fetch operations into `packages/api-client/src/generated/`. Generated source files are committed to Git so `apps/mobile` builds without requiring a Python toolchain.
*   No hand-written `createElumiaApiClient` wrapper is created: `apps/mobile` uses the generated client and its native request/response interceptors directly.
*   Compiled to `dist/` (ESM + `.d.ts`) via `tsc` so Expo SDK 58 Metro and `jest-expo` on Windows resolve workspace imports without custom monorepo TypeScript transpilation overrides. Because `dist/` is gitignored, `pnpm --filter @elumia/api-client run build` must run before mobile typecheck/lint/tests on a fresh clone.

### Cross-Platform Client (`apps/mobile/`)

#### Starter Reset & App Config

*   Remove temporary `create-expo-app` demo files and unused demo assets. Update `apps/mobile/app.json` to `"web": { "output": "single" }` and `"scheme": "elumia"` (keeping `expo.name` and `expo.slug` as `"mobile"` in V1).

#### Supabase Client, Platform Storage & Deep Links

*   Initialize `@supabase/supabase-js` with `autoRefreshToken: true`, `persistSession: true`, `flowType: 'pkce'`, and `detectSessionInUrl: Platform.OS === 'web'`.
*   Native (iOS/Android): thin `expo-secure-store` storage adapter that surfaces storage errors; hook `AppState` foreground/background transitions to `supabase.auth.startAutoRefresh()` / `stopAutoRefresh()`.
*   Native deep links: parse incoming `elumia://callback` and `elumia://reset-password` URLs via `expo-linking` (`Linking.useURL()` / `Linking.getInitialURL()`) and exchange the `code` query parameter via `supabase.auth.exchangeCodeForSession(code)`.
*   Web: `window.localStorage` adapter (available at runtime because `web.output: "single"` disables SSR). Scrub auth query/hash parameters from browser history after callback handling.
*   Sign-out always invokes `supabase.auth.signOut({ scope: 'local' })`.

#### Auth & Onboarding State Machine (`AuthProvider`)

*   Follows React 19 and React Compiler rules (no ref reads or mutations during render).
*   Maintains states: `Bootstrapping`, `Unauthenticated`, `PasswordRecovery`, `NetworkError`, `NeedsProfile`, and `Completed`.
*   On API requests, the generated client's request interceptor attaches the current token from `supabase.auth.getSession()`. No custom `401` retry-refresh interceptor is added (avoiding concurrent refresh-token rotation races with `supabase-js`); a FastAPI `401` triggers `signOut({ scope: 'local' })` and transitions to `Unauthenticated`.
*   Global `NetworkError` is scoped to `Bootstrapping` (`GET /v1/me` network failure or `503`) so the stored session is preserved with a retry screen. Transient network/`503` errors during form mutations (`PUT /v1/me/profile`) are handled locally on the active screen via `ErrorBanner.tsx` so user input is not discarded.
*   To handle native PKCE recovery (where `exchangeCodeForSession` emits `SIGNED_IN` rather than `PASSWORD_RECOVERY`), `reset-password.tsx` enters `PasswordRecovery` explicitly before exchanging the code (and `AuthProvider` also listens for `PASSWORD_RECOVERY` on Web). On both password-update completion and cancellation, `reset-password.tsx` calls `supabase.auth.signOut({ scope: 'local' })` before navigating to `/(auth)/login`.
*   Device defaults detect `locale` (fallback `"en"`) and `timezone` (fallback `"UTC"`), with `unit_system` defaulting to `"metric"`.

```mermaid
stateDiagram-v2
    [*] --> Bootstrapping
    Bootstrapping --> Unauthenticated: No stored session or revoked refresh
    Bootstrapping --> NetworkError: GET /v1/me network error or 503
    Bootstrapping --> PasswordRecovery: /reset-password entry or PASSWORD_RECOVERY event
    Bootstrapping --> NeedsProfile: GET /v1/me -> needs_profile
    Bootstrapping --> Completed: GET /v1/me -> completed

    NetworkError --> Bootstrapping: User taps Retry
    Unauthenticated --> PasswordRecovery: /reset-password link (same-device PKCE)
    PasswordRecovery --> Unauthenticated: Password updated or cancelled (signOut scope='local')
    Unauthenticated --> NeedsProfile: Verified signup/login (no profile row)
    Unauthenticated --> Completed: Returning user login (profile row exists)

    NeedsProfile --> Completed: PUT /v1/me/profile succeeds
    NeedsProfile --> Unauthenticated: Sign out (scope='local') or 401
    Completed --> Unauthenticated: Sign out (scope='local') or 401
```

#### Expo Router Navigation Layout (`apps/mobile/src/app/`)

*   `_layout.tsx`: single auth, recovery, and onboarding route guard. Exempts `/(auth)/callback` and `/(auth)/reset-password` from premature redirects and preserves URL query parameters during `Bootstrapping` / `NetworkError`.
*   `(auth)/`: `login.tsx`, `signup.tsx` (enforces 8-character minimum password + confirm-password field client-side), `verify-email.tsx` (displays registered email, provides a "Resend verification email" action via `supabase.auth.resend({ type: 'signup', email })`, and an "I've verified my email — Sign in" button navigating to `login.tsx`), `forgot-password.tsx`, `reset-password.tsx` (resolves to `/reset-password`; enters `PasswordRecovery`, enforces 8-character minimum + confirm-password, calls `signOut({ scope: 'local' })` on save or cancel, and displays a same-device retry error if `code_verifier` is missing), `callback.tsx` (resolves to `/callback`; on same-device PKCE exchanges `code` and routes into `GET /v1/me`; on missing `code_verifier` displays a confirmation notice prompting manual sign-in).
*   `(onboarding)/`: `profile-setup.tsx` (mandatory `display_name` plus pre-filled optional `locale`, `timezone`, and `unit_system`, submitting once via `PUT /v1/me/profile`, plus a "Sign out" action).
*   `(app)/`: `profile.tsx` (view/edit profile calling `PUT /v1/me/profile`, plus single-device sign-out).

--------------------------------------------------------------------------------

## Non-Functional Requirements

*   **Security & Privacy:**
    *   Zero exposure of Supabase `service_role` keys or database passwords in `apps/mobile/` or client bundles; `.env` files and `supabase/signing_keys.json` are excluded from default Git tracking via `.gitignore` (`.env.example` templates only).
    *   Asymmetric JWT algorithm allow-list (`ES256`), `iss`/`aud`/`role == "authenticated"`/`exp`/`sub` validation, and parameterized `set_config` calls with zero SQL string interpolation.
    *   PostgreSQL `NOBYPASSRLS` role (`elumia_api`) + `FORCE ROW LEVEL SECURITY` + PostgREST schema isolation (`app.profiles`) enforce fail-closed user data isolation at the database layer.
    *   `Authorization` headers and tokens are scrubbed from FastAPI logs and Web URL history.
    *   All API write schemas enforce `extra="forbid"`.
    *   `CORS_ORIGINS` and Supabase `additional_redirect_urls` allow-lists contain no open wildcards.
    *   FastAPI rate limiting is enforced at the reverse proxy / API gateway layer as a pre-production prerequisite (no custom rate-limiting middleware in V1).
*   **Performance & Latency:**
    *   In-process async `PyJWKSet` caching (10-minute TTL, 5-second HTTP timeout, 60-second unknown-`kid` cooldown) avoids per-request network calls to Supabase Auth and bounds upstream fetch concurrency.
    *   Bounded `psycopg_pool` (`min_size=1`, `max_size=10`, `timeout=5.0`) and `statement_timeout=5000` prevent connection exhaustion.
    *   RLS policies wrap `auth.uid()` in `(SELECT auth.uid())` so PostgreSQL evaluates it once per statement rather than per row.
*   **Rollout & Rollback:**
    *   All database changes are additive SQL migrations under `supabase/migrations/`, verifiable via `pnpm exec supabase db reset`.
    *   FastAPI `/v1/*` routes and `app.profiles` have zero existing production data, so rollback is a migration revert or branch reset.

--------------------------------------------------------------------------------

## Risks & Mitigations

| Risk | Impact | Mitigation |
| :--- | :--- | :--- |
| **Web `localStorage` XSS token exposure** | Any script executing in the Web SPA origin can read Supabase access/refresh tokens. | Acceptable V1 SPA trade-off; prohibit unsanitized HTML injection (`dangerouslySetInnerHTML`), keep Supabase refresh-token rotation enabled, and require strict Content-Security-Policy (CSP) headers on Web hosting as a pre-production prerequisite. |
| **Stateless JWT revocation window** | After local sign-out or password reset, an already-issued access token remains cryptographically valid until `exp` (`jwt_expiry: 3600`s by default). | Acceptable V1 stateless JWT trade-off; reduce `jwt_expiry` (e.g., to `900`s) before production launch and pair with refresh-token rotation. |
| **Upstream JWKS endpoint outage or latency** | If JWKS fetch failures mapped to `401`, clients would force-logout active users; unbounded unknown-`kid` fetches could flood upstream Auth. | Async `httpx` + `PyJWKSet` cache uses a 5-second timeout, singleflight `asyncio.Lock`, and 60-second unknown-`kid` cooldown; upstream fetch errors map to HTTP `503 Service Unavailable`, preserving sessions on bootstrap and showing an in-place retry banner on mutations. |
| **Cross-device password recovery under PKCE** | Opening a password-reset email on another device lacks the local PKCE `code_verifier`. | V1 scopes CUJ 5 to same-device PKCE; `reset-password.tsx` detects exchange failure and shows an actionable error instructing the user to request a reset link from the same device. |
| **Android `expo-secure-store` 2048-byte limit** | Supabase v2 session payloads may exceed 2048 bytes on Android. | Measure session payload size during Android Development Build verification; if truncation or write failure occurs, switch `session-storage.ts` to chunked key storage with full chunk cleanup on removal. |
| **Supabase Cloud / Supavisor custom role routing** | Connecting as custom role `elumia_api` through Supavisor (`elumia_api.<project_ref>`) and `GRANT authenticated TO elumia_api` have cloud-specific constraints. | Keep `prepare_threshold=None` in `psycopg_pool`, keep migrations passwordless with managed-secret cloud password provisioning, and verify `elumia_api` Supavisor routing on a staging Supabase Cloud project before production launch. |
| **Production email delivery & local auth rate limits** | Supabase Cloud's built-in email sender is strictly rate-limited (2–4 emails/hour); local `config.jsonc` limits signups/verifications to 30 per 5 minutes per IP. | Configure custom SMTP as a pre-production rollout prerequisite and document local rate-limit ceilings for manual/automated testing. |

--------------------------------------------------------------------------------

## Alternatives Considered

### Alternative A: Proxying Signup, Login, and Token Refresh Through FastAPI

*   **Pros:** Single backend entry point for both authentication and domain requests; hides Supabase Auth URLs from the client.
*   **Cons:** Duplicates credential lifecycle logic already provided by Supabase Auth, adds an extra network hop and latency to every auth action, complicates refresh-token rotation, and makes mobile deep links and future OAuth flows harder to maintain.
*   **Reason for Rejection:** Keeping Expo connected directly to Supabase Auth avoids duplicating credential management while FastAPI independently enforces JWT verification for application APIs.

### Alternative B: Direct Expo to Supabase PostgREST Reads and Writes for `profiles`

*   **Pros:** Faster initial CRUD wiring with fewer backend endpoints.
*   **Cons:** Bypasses FastAPI, fails to prove the Expo <-> FastAPI <-> PostgreSQL vertical slice, and prevents centralizing Pydantic input validation and future business rules in the backend.
*   **Reason for Rejection:** FastAPI must be the single entry point for application logic and profile mutations, reinforced by isolating `app.profiles` outside PostgREST-exposed schemas.

### Alternative C: Database Trigger on `auth.users` to Auto-Create `profiles`

*   **Pros:** Every authenticated user immediately has a `profiles` row without waiting for a first profile write.
*   **Cons:** Forces either a nullable `display_name` or placeholder values, creates incomplete profile rows before onboarding starts, and adds cross-schema trigger coupling on Supabase-managed `auth.users`.
*   **Reason for Rejection:** Creating `app.profiles` lazily through FastAPI on the first valid `PUT /v1/me/profile` enforces `display_name NOT NULL` without placeholder rows or triggers on `auth.users`.

### Alternative D: Connecting FastAPI With `service_role` or `postgres` (`BYPASSRLS`)

*   **Pros:** Simpler connection setup with no per-transaction `SET LOCAL ROLE authenticated` or `set_config` boilerplate.
*   **Cons:** Silently disables PostgreSQL Row Level Security; any missing `WHERE id = :user_id` predicate in a FastAPI query becomes a cross-user data leak.
*   **Reason for Rejection:** Normal user traffic must never run with `BYPASSRLS`; connecting as dedicated `elumia_api` (`NOINHERIT NOBYPASSRLS`) ensures queries fail closed if RLS context is not set.

### Alternative E: Running Alembic Alongside `supabase/migrations/`

*   **Pros:** Supports ORM model-driven `--autogenerate` diffs in Python.
*   **Cons:** Creates two competing migration histories (`alembic_version` vs. `supabase_migrations.schema_migrations`), breaks `supabase db reset` workflows, and still requires raw SQL `op.execute()` blocks for RLS policies, role grants, and foreign keys to `auth.users`.
*   **Reason for Rejection:** `supabase/migrations/*.sql` is the single migration source of truth for DDL, roles, and RLS, while FastAPI executes parameterized queries directly with `psycopg`.

### Alternative F: Keeping Expo Web SSR (`web.output: "server"`)

*   **Pros:** Supports server-side rendering and Expo API routes on Web.
*   **Cons:** Introduces SSR hydration complexity and `window.localStorage` unavailability during server render for an authenticated app that needs neither SEO nor Expo API routes in V1.
*   **Reason for Rejection:** Switching `web.output` to `"single"` provides a client-only Web SPA that matches the authenticated V1 scope.

### Alternative G: Automated Browser E2E (Playwright), `pgTAP`, or Native E2E (Detox / Maestro) in V1

*   **Pros:** Fully automated UI and SQL regression runs across Web and native platforms.
*   **Cons:** Standing up Playwright multi-process Windows `webServer` orchestration, `pgTAP`, or macOS/emulator native E2E harnesses before CI exists adds heavy maintenance overhead for a 2-endpoint vertical slice.
*   **Reason for Rejection:** `pytest` (unit + RLS integration), `jest-expo` + RNTL, and targeted manual checks on Web (with Mailpit) and an Android Development Build cover V1 verification; Playwright E2E and `pgTAP` are deferred to CI introduction.

### Alternative H: Provisioning `avatar_url` or Client-Supplied Avatar Writes in V1

*   **Pros:** Reserves the column early or lets users paste external avatar URLs before Storage upload is implemented.
*   **Cons:** Client-supplied URLs expand the validation/security surface (`javascript:`, `data:`, SSRF), while a permanently `NULL` read-only column adds speculative schema, DTO, and test overhead when PostgreSQL supports instant metadata-only `ADD COLUMN` later.
*   **Reason for Rejection:** `avatar_url` is deferred until Supabase Storage upload, MIME validation, and Storage RLS policies are added in a later slice.

### Alternative I: Returning `404 Not Found` From `GET /me/profile` for Newly Authenticated Users

*   **Pros:** Strictly RESTful representation of a missing sub-resource.
*   **Cons:** Generates expected-path `404` responses in network logs and error monitors for every new user.
*   **Reason for Rejection:** `GET /v1/me` returns `200 OK` with `{ user_id, profile: Profile | null, onboarding_state }`, making onboarding routing unambiguous and free of expected-path error noise.

--------------------------------------------------------------------------------

## Additional Resources

*   Repository governance and rules: [AGENTS.md](../../../AGENTS.md) and [apps/mobile/AGENTS.md](../../../apps/mobile/AGENTS.md)
*   Delivery workflow and checklists: [AGENT_WORKFLOW.md](../../delivery/AGENT_WORKFLOW.md), [DEFINITION_OF_READY.md](../../delivery/DEFINITION_OF_READY.md), [DEFINITION_OF_DONE.md](../../delivery/DEFINITION_OF_DONE.md)
*   Templates: [USER_STORY_TEMPLATE.md](../../templates/USER_STORY_TEMPLATE.md), [ADR_TEMPLATE.md](../../templates/ADR_TEMPLATE.md), [TASK_TEMPLATE.md](../../templates/TASK_TEMPLATE.md)
*   Tooling and task orchestration (including the Elephant-Goldfish Model / EGM review process): [AGENT_TOOLING.md](../../operations/AGENT_TOOLING.md), [github-task-planner](../../../.agents/skills/github-task-planner/SKILL.md), [github-task-runner](../../../.agents/skills/github-task-runner/SKILL.md)
*   Supabase local configuration: [supabase/config.jsonc](../../../supabase/config.jsonc)

## Future Improvements

*   **Avatar Upload & Supabase Storage:** Add `avatar_url` to `app.profiles` and create a Supabase Storage `avatars` bucket with Storage RLS policies, MIME/size validation, and native/web image picker once core account flows are live.
*   **In-App Account Deletion (Pre-Public Release):** Add a dedicated admin-path endpoint (isolated from `elumia_api`) that revokes sessions and deletes the `auth.users` row, cascading automatically to `app.profiles` and future domain tables.
*   **OAuth, MFA, Cross-Device Recovery & Multi-Device Session Management:** Add Apple/Google sign-in, TOTP MFA, `token_hash`/OTP cross-device password recovery templates, email change flows, and a "sign out all devices" (`scope: 'global'`) action in a subsequent slice.
*   **Playwright Web E2E, `pgTAP` & CI Drift Gates:** Add `@playwright/test` + Mailpit Web E2E automation, `pgTAP` SQL tests, and a CI OpenAPI drift check (`export_openapi.py` + `generate` + `git diff --exit-code`) once CI workflows are introduced.
*   **Future Domain Modules:** Introduce domain-specific tables linked to `auth.users(id)` without overloading the account profile table.

--------------------------------------------------------------------------------

## Detailed Implementation Plan

Work is organized into a Pre-Implementation Governance Gate followed by five dependency-ordered implementation waves (`Waves 1–5`), structured so [github-task-planner](../../../.agents/skills/github-task-planner/SKILL.md) and [github-task-runner](../../../.agents/skills/github-task-runner/SKILL.md) can decompose each wave into atomic GitHub tasks without file-write collisions.

### Proposed Dependency Additions (Requires Human Approval of Exact Versions Before Wave Execution)

*   **`apps/api/pyproject.toml` (via `uv add`):**
    *   Runtime: `pyjwt[crypto]`, `psycopg[binary]`, `psycopg-pool`, `tzdata`, `httpx` (promoted from `[dependency-groups] dev` to runtime, removing the duplicate from `dev`).
*   **`packages/api-client/package.json` (via `pnpm --filter @elumia/api-client add -D`):**
    *   Dev: `@hey-api/openapi-ts`, `typescript`.
*   **`apps/mobile/package.json`:**
    *   Runtime via `npx expo install` (per `apps/mobile/AGENTS.md`): `@supabase/supabase-js`, `expo-secure-store`.
    *   Dev/Test via `npx expo install -- -D`: `jest-expo`, `@testing-library/react-native`, `jest`, `@types/jest`.
    *   Internal workspace dependency via `pnpm --filter mobile add @elumia/api-client@workspace:*`: `@elumia/api-client`.

### Pre-Implementation Governance Gate (`area:docs` — Must Be Approved Before Wave 1)

Per [AGENT_WORKFLOW.md](../../delivery/AGENT_WORKFLOW.md) and [DEFINITION_OF_READY.md](../../delivery/DEFINITION_OF_READY.md), the following governance documents must be created/approved prior to implementation:

1.  **`docs/product/PRODUCT_BRIEF.md`** (Create) — Canonical product root document defining vision, target users, V1 scope, future modules, and V1 exclusions.
2.  **`docs/requirements/user-stories/US-0001-auth-onboarding-profile.md`** (Create, using [USER_STORY_TEMPLATE.md](../../templates/USER_STORY_TEMPLATE.md)) — V1 user story, acceptance criteria mapped to CUJs 1–6, Out of Scope, linked to `PRODUCT_BRIEF.md`.
3.  **`docs/architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md`** (Create, using [ADR_TEMPLATE.md](../../templates/ADR_TEMPLATE.md)) — Dual-plane auth boundary, async `httpx` + `PyJWKSet` `ES256` verification, `supabase/migrations/` as sole DDL source of truth (no Alembic), direct `psycopg_pool` without ORM in V1, dedicated `elumia_api` (`NOINHERIT NOBYPASSRLS`) role with `SET LOCAL ROLE authenticated`, and `app` schema isolation from PostgREST.
4.  **`docs/architecture/adr/ADR-0002-session-persistence-web-client-contract.md`** (Create, using [ADR_TEMPLATE.md](../../templates/ADR_TEMPLATE.md)) — Expo Web `web.output: "single"`, scheme `elumia`, platform session storage (`expo-secure-store` on native with chunking only if measured payloads exceed 2048 B, `localStorage` on Web), single-device sign-out (`scope: 'local'`), same-device PKCE recovery, and OpenAPI codegen in `packages/api-client/` via `@hey-api/openapi-ts` compiled to `dist/`.
5.  **`docs/designs/features/v1-auth-onboarding-profile.md`** (Modify) — Update Status from `Proposed` to `Approved` after human sign-off.
6.  **`docs/INDEX.md`** (Modify) — Register `PRODUCT_BRIEF.md`, `US-0001`, `ADR-0001`, and `ADR-0002`, and update `v1-auth-onboarding-profile.md` status.

### Target Files to Create/Modify (Implementation Waves 1–5)

#### Wave 1 — Supabase Schema, Roles, Auth Hardening, and Local Bootstrap (`area:supabase`)

1.  **`supabase/config.jsonc`** (Modify)
    *   **Type / Scope:** Supabase Local Configuration
    *   **Proposed Changes:**
        *   Enable `db.seed.enabled = true` (keeping `sql_paths: ["./seed.sql"]`).
        *   Enable `auth.email.enable_confirmations = true` and set `auth.minimum_password_length = 8`.
        *   Set `auth.site_url = "http://localhost:8081"` and `auth.additional_redirect_urls` to `["http://localhost:8081/callback", "http://localhost:8081/reset-password", "http://127.0.0.1:8081/callback", "http://127.0.0.1:8081/reset-password", "elumia://callback", "elumia://reset-password"]`.
        *   Uncomment `"signing_keys_path": "./signing_keys.json"` (already present as a commented setting on line 199).
2.  **`supabase/.gitignore`** (Modify)
    *   **Type / Scope:** Git Ignore Rules
    *   **Proposed Changes:** Add `signing_keys.json` so locally generated ES256 private keys are excluded from Git tracking.
3.  **`supabase/migrations/20261202000001_create_app_profiles_and_rls.sql`** (Create)
    *   **Type / Scope:** SQL Database Migration (Passwordless)
    *   **Proposed Changes:**
        *   Create schema `app` and table `app.profiles` (`id` UUID PK referencing `auth.users(id) ON DELETE CASCADE`, `display_name` NOT NULL trimmed length `1..80`, `locale` NOT NULL default `'en'` trimmed length `2..35`, `timezone` NOT NULL default `'UTC'` trimmed length `1..64`, `unit_system` NOT NULL default `'metric'` checked in `('metric', 'imperial')`, `created_at`, `updated_at`).
        *   Create `app.set_updated_at()` `BEFORE UPDATE` trigger function with `SET search_path = ''`.
        *   Idempotently create passwordless role `elumia_api` (`LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS`) guarded by a `pg_roles` existence check.
        *   Execute `GRANT authenticated TO elumia_api`, `GRANT USAGE ON SCHEMA app TO authenticated`, and `GRANT SELECT, INSERT, UPDATE ON app.profiles TO authenticated` (no `DELETE`).
        *   Enable and force RLS on `app.profiles` with `SELECT` (`USING`), `INSERT` (`WITH CHECK`), and `UPDATE` (`USING` + `WITH CHECK`) policies scoped to `id = (SELECT auth.uid())`.
4.  **`supabase/seed.sql`** (Create)
    *   **Type / Scope:** Local-Only Database Seed
    *   **Proposed Changes:** Set the local development password for `elumia_api` during `pnpm exec supabase db reset` (matching `apps/api/.env.example`). Staging and production environments do not run `seed.sql` and provision `elumia_api`'s password externally via managed secrets.

#### Wave 2 — FastAPI Auth, `psycopg_pool` + RLS, Profile Endpoints, and Pytest Suite (`area:api`)

5.  **`apps/api/pyproject.toml`** & **`apps/api/uv.lock`** (Modify)
    *   **Type / Scope:** Python Dependency Manifest & Test Config
    *   **Proposed Changes:** Add human-approved runtime dependencies (`pyjwt[crypto]`, `psycopg[binary]`, `psycopg-pool`, `tzdata`, `httpx`), remove duplicate `httpx` from `[dependency-groups] dev`, set `asyncio_mode = "auto"` under `[tool.pytest.ini_options]`, and refresh `uv.lock` via `uv`.
6.  **`apps/api/.env.example`** (Create)
    *   **Type / Scope:** Environment Template (No Secrets)
    *   **Proposed Changes:** Document local development defaults for `DATABASE_URL` (connecting as `elumia_api` to `127.0.0.1:54322/postgres`), `TEST_ADMIN_DATABASE_URL` (connecting as local `postgres` for RLS test fixtures), `SUPABASE_URL` (`http://127.0.0.1:54321`), `SUPABASE_JWT_ISSUER` (`http://127.0.0.1:54321/auth/v1`), `SUPABASE_JWT_AUDIENCE` (`authenticated`), `JWKS_CACHE_TTL_SECONDS` (`600`), and `CORS_ORIGINS` (`["http://localhost:8081","http://127.0.0.1:8081"]`).
7.  **`apps/api/src/api/config.py`** (Create)
    *   **Type / Scope:** FastAPI Settings Module (`pydantic-settings`)
    *   **Proposed Changes:**
        *   `CorsSettings(BaseSettings)` (`cors_origins: list[str] = []`, `env_file=".env"`, `extra="ignore"`) read at app construction.
        *   `Settings(BaseSettings)` (`env_file=".env"`, `extra="ignore"`) instantiated inside `lifespan` with fields: `database_url: str`, `supabase_url: str`, `supabase_jwt_issuer: str`, `supabase_jwt_audience: str = "authenticated"`, `jwks_cache_ttl_seconds: int = 600`, `jwks_unknown_kid_cooldown_seconds: int = 60`, `db_pool_min_size: int = 1`, `db_pool_max_size: int = 10`, `db_pool_timeout_seconds: float = 5.0`.
8.  **`apps/api/src/api/auth/__init__.py`**, **`apps/api/src/api/auth/jwks.py`**, & **`apps/api/src/api/auth/dependencies.py`** (Create)
    *   **Type / Scope:** Bounded Async JWKS Verifier & Auth Dependency
    *   **Proposed Changes:** Implement async `JWKSClient` using shared `httpx.AsyncClient(timeout=5.0)` and `jwt.PyJWKSet`, guarded by an `asyncio.Lock`, 10-minute TTL, and 60-second unknown-`kid` refetch cooldown, deriving `jwks_url` from `supabase_url`. Enforce `algorithms=["ES256"]`, `iss`, `aud == "authenticated"`, `role == "authenticated"`, `exp`, `nbf` (30s leeway), and UUID `sub`. Map upstream JWKS fetch errors to `503` (`auth_service_unavailable`) and unknown `kid` / invalid tokens to `401` (`unauthorized`) before acquiring a DB connection.
9.  **`apps/api/src/api/db/__init__.py`** & **`apps/api/src/api/db/session.py`** (Create)
    *   **Type / Scope:** Async `psycopg_pool` & RLS Transaction Dependency
    *   **Proposed Changes:** Create `AsyncConnectionPool(..., open=False, min_size=1, max_size=10, timeout=5.0, kwargs={"prepare_threshold": None, "options": "-c statement_timeout=5000"})` opened/closed inside `lifespan`. `get_authenticated_db` opens a non-autocommit transaction (`async with conn.transaction():`), sets bound `request.jwt.claims` and `request.jwt.claim.sub` via `set_config(..., true)`, executes `SET LOCAL ROLE authenticated`, and yields the connection.
10. **`apps/api/src/api/schemas/__init__.py`**, **`apps/api/src/api/schemas/profile.py`**, & **`apps/api/src/api/schemas/errors.py`** (Create)
    *   **Type / Scope:** Pydantic v2 Request/Response & Error Schemas
    *   **Proposed Changes:** Implement `OnboardingState` (`needs_profile | completed`), `UnitSystem`, `ProfileResponse`, `MeResponse`, `ProfileUpsertRequest` (`extra="forbid"`, trimmed non-empty `display_name`, `@model_validator(mode="before")` rejecting `None` for present optional keys `locale`/`timezone`/`unit_system`, regex validation for `locale`, and `zoneinfo.available_timezones()` validation for `timezone`), and `ErrorResponse`.
11. **`apps/api/src/api/routers/__init__.py`** & **`apps/api/src/api/routers/me.py`** (Create)
    *   **Type / Scope:** FastAPI Router (`/v1/me`)
    *   **Proposed Changes:** Register `responses={422: {"model": ErrorResponse}}` on the `/v1` router. Implement `GET /v1/me` and `PUT /v1/me/profile` using `INSERT INTO app.profiles (id, display_name, locale, timezone, unit_system) VALUES (%s, %s, COALESCE(%s, 'en'), COALESCE(%s, 'UTC'), COALESCE(%s, 'metric')) ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name, locale = COALESCE(%s, app.profiles.locale), timezone = COALESCE(%s, app.profiles.timezone), unit_system = COALESCE(%s, app.profiles.unit_system)` keyed by verified JWT `sub`.
12. **`apps/api/src/api/main.py`** (Modify)
    *   **Type / Scope:** FastAPI Application Entrypoint
    *   **Proposed Changes:** Register `CORSMiddleware` at app construction from `CorsSettings` (`allow_credentials=False`, `allow_methods=["GET", "PUT", "OPTIONS"]`, `allow_headers=["Authorization", "Content-Type"]`), wire `lifespan` for `Settings`/`AsyncConnectionPool`/`JWKSClient` startup and shutdown on `app.state`, register `ErrorResponse` exception handlers (mapping `RequestValidationError` to `422 validation_error` and scrubbing `Authorization` headers from logs), and mount `/v1` router while preserving `GET /health`.
13. **`apps/api/scripts/export_openapi.py`** (Create)
    *   **Type / Scope:** OpenAPI Schema Export Script
    *   **Proposed Changes:** Serialize `app.openapi()` deterministically to `packages/api-client/openapi.json` via `uv run python scripts/export_openapi.py` (from `apps/api/`) with zero environment variables or live DB required.
14. **`apps/api/tests/conftest.py`**, **`apps/api/tests/test_auth_jwks.py`**, **`apps/api/tests/test_me_endpoints.py`**, & **`apps/api/tests/test_rls_integration.py`** (Create)
    *   **Type / Scope:** Pytest Unit & RLS Integration Test Suites
    *   **Proposed Changes:** `conftest.py` provides ephemeral ES256 keypair fixtures, mocked JWKS responses (`httpx.MockTransport`), and `TEST_ADMIN_DATABASE_URL` helpers for seeding/cleaning `auth.users` (skipping `test_rls_integration.py` via `pytest.mark.skipif` when local Supabase is unreachable). Cover ES256 validation, unknown-`kid` cooldown (`401`), JWKS outage (`503`), `role != "authenticated"` (`401`), `PUT /v1/me/profile` `COALESCE` + explicit-`null`/`extra="forbid"` (`422`), `elumia_api` fail-closed without `SET LOCAL ROLE`, cross-user RLS isolation, `ON DELETE CASCADE`, and pooled connection context reset between consecutive requests from different users.

#### Wave 3 — Generated TypeScript API Client (`area:api-client`)

15. **`packages/api-client/package.json`**, **`packages/api-client/tsconfig.json`**, & **`pnpm-lock.yaml`** (Create / Create / Modify)
    *   **Type / Scope:** Workspace Package Manifest (`@elumia/api-client`)
    *   **Proposed Changes:** Configure scripts (`generate`: `openapi-ts`, `build`: `tsc`, `typecheck`: `tsc --noEmit`), `@hey-api/openapi-ts` and `typescript` devDependencies, `tsconfig.json` (`module: "ESNext"`, `moduleResolution: "Bundler"`, `declaration: true`, `outDir: "dist"`), and ESM + `.d.ts` `exports` pointing to `dist/`.
16. **`packages/api-client/openapi-ts.config.ts`**, **`packages/api-client/openapi.json`**, **`packages/api-client/src/generated/**`** (generated), & **`packages/api-client/src/index.ts`** (Create)
    *   **Type / Scope:** OpenAPI Export Artifact, Codegen Config, Committed Generated Client & Public Exports
    *   **Proposed Changes:** Run `export_openapi.py` to create `packages/api-client/openapi.json` (owned by Wave 3), configure `@hey-api/openapi-ts` with `@hey-api/client-fetch` into `src/generated/` (committed to Git), and re-export generated types, client, and operations from `src/index.ts`.

#### Wave 4 — Cross-Platform Expo Client and Unit/Component Tests (`area:mobile`)

17. **`apps/mobile/app.json`** & **`apps/mobile/.env.example`** (Modify / Create)
    *   **Type / Scope:** Expo App Config & Env Template
    *   **Proposed Changes:** Set `"scheme": "elumia"`, `"web": { "output": "single" }`, keep `"name": "mobile"` and `"slug": "mobile"`, retain `"expo-secure-store"` in `plugins` when added by `npx expo install`; document local defaults in `.env.example` (`EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<local_publishable_key>`, `EXPO_PUBLIC_API_BASE_URL=http://127.0.0.1:8000`).
18. **`apps/mobile/package.json`**, **`pnpm-lock.yaml`**, **`apps/mobile/jest.config.js`**, **`apps/mobile/jest.setup.ts`**, & **`apps/mobile/eslint.config.js`** (Modify / Modify / Create / Create / Modify)
    *   **Type / Scope:** Mobile Dependencies, Jest & ESLint Configuration
    *   **Proposed Changes:** Remove `"reset-project"` script from `apps/mobile/package.json`; install `@supabase/supabase-js` and `expo-secure-store` via `npx expo install`; install `jest-expo`, `@testing-library/react-native`, `jest`, and `@types/jest` via `npx expo install -- -D`; add `@elumia/api-client@workspace:*` via `pnpm --filter mobile add`; add `"test": "jest"` script; configure `jest.config.js` (`preset: 'jest-expo'`, `@/*` path mapping, `jest.setup.ts` mocks for `expo-secure-store`, `expo-router`, `@supabase/supabase-js`); add an ESLint v9 flat-config override in `apps/mobile/eslint.config.js` (`files: ['**/*.test.{ts,tsx}', 'jest.setup.ts', 'jest.config.js']`, explicit `languageOptions.globals` for Jest with zero new ESLint dependencies).
19. **Temporary Demo Starter Removal** (Delete — exact file list)
    *   `apps/mobile/scripts/reset-project.js`
    *   `apps/mobile/src/global.css`, `apps/mobile/src/app/explore.tsx`
    *   `apps/mobile/src/components/animated-icon.module.css`, `apps/mobile/src/components/animated-icon.tsx`, `apps/mobile/src/components/animated-icon.web.tsx`, `apps/mobile/src/components/app-tabs.tsx`, `apps/mobile/src/components/app-tabs.web.tsx`, `apps/mobile/src/components/external-link.tsx`, `apps/mobile/src/components/hint-row.tsx`, `apps/mobile/src/components/themed-text.tsx`, `apps/mobile/src/components/themed-view.tsx`, `apps/mobile/src/components/web-badge.tsx`, `apps/mobile/src/components/ui/collapsible.tsx`
    *   `apps/mobile/src/constants/theme.ts`, `apps/mobile/src/hooks/use-color-scheme.ts`, `apps/mobile/src/hooks/use-color-scheme.web.ts`, `apps/mobile/src/hooks/use-theme.ts`
    *   Demo assets: `apps/mobile/assets/images/expo-badge-white.png`, `apps/mobile/assets/images/expo-badge.png`, `apps/mobile/assets/images/expo-logo.png`, `apps/mobile/assets/images/logo-glow.png`, `apps/mobile/assets/images/react-logo.png`, `apps/mobile/assets/images/react-logo@2x.png`, `apps/mobile/assets/images/react-logo@3x.png`, `apps/mobile/assets/images/tutorial-web.png`, `apps/mobile/assets/images/tabIcons/explore.png`, `apps/mobile/assets/images/tabIcons/explore@2x.png`, `apps/mobile/assets/images/tabIcons/explore@3x.png`, `apps/mobile/assets/images/tabIcons/home.png`, `apps/mobile/assets/images/tabIcons/home@2x.png`, `apps/mobile/assets/images/tabIcons/home@3x.png` (retaining `icon.png`, `favicon.png`, `splash-icon.png`, `android-icon-*.png`, and `assets/expo.icon/`).
20. **`apps/mobile/src/lib/session-storage.ts`**, **`apps/mobile/src/lib/supabase.ts`**, & **`apps/mobile/src/lib/api.ts`** (Create)
    *   **Type / Scope:** Client Infrastructure Modules
    *   **Proposed Changes:** `session-storage.ts` implements direct `expo-secure-store` on native (surfacing storage errors) and `window.localStorage` on Web. `supabase.ts` configures `@supabase/supabase-js` (`autoRefreshToken: true`, `persistSession: true`, `flowType: 'pkce'`, `detectSessionInUrl: Platform.OS === 'web'`) and `AppState` foreground/background auto-refresh hooks. `api.ts` configures the generated `@elumia/api-client` client with a Bearer request interceptor (`supabase.auth.getSession()`) and a `401` handler invoking `signOut({ scope: 'local' })` (no custom retry-refresh interceptor).
21. **`apps/mobile/src/features/auth/AuthProvider.tsx`**, **`apps/mobile/src/features/auth/deep-links.ts`**, & **`apps/mobile/src/features/auth/device-defaults.ts`** (Create)
    *   **Type / Scope:** Auth State Machine, Deep-Link Exchange & Locale/Timezone Helpers
    *   **Proposed Changes:** React Compiler-compliant `AuthProvider` (`Bootstrapping` / `Unauthenticated` / `PasswordRecovery` / `NetworkError` / `NeedsProfile` / `Completed`, `signOut({ scope: 'local' })`, Web URL param scrubbing via `history.replaceState`), `expo-linking` PKCE code extraction (`deep-links.ts`), and `Intl`-based `locale` (`"en"` fallback) / `timezone` (`"UTC"` fallback) detection.
22. **`apps/mobile/src/components/ScreenContainer.tsx`**, **`apps/mobile/src/components/FormField.tsx`**, & **`apps/mobile/src/components/ErrorBanner.tsx`** (Create)
    *   **Type / Scope:** Shared Form & Error UI Components
    *   **Proposed Changes:** Reusable layout container, labeled input field, and in-place retryable error banner shared across auth, onboarding, and profile screens.
23. **Expo Router Screens & Layouts** (Modify / Create — exact file list)
    *   **Modify:** `apps/mobile/src/app/_layout.tsx` (root auth, recovery, and onboarding route guard preserving URL params on `/callback` and `/reset-password`), `apps/mobile/src/app/index.tsx` (root entry redirecting via guard state)
    *   **Create:** `apps/mobile/src/app/(auth)/_layout.tsx`, `apps/mobile/src/app/(auth)/login.tsx`, `apps/mobile/src/app/(auth)/signup.tsx`, `apps/mobile/src/app/(auth)/verify-email.tsx`, `apps/mobile/src/app/(auth)/forgot-password.tsx`, `apps/mobile/src/app/(auth)/reset-password.tsx`, `apps/mobile/src/app/(auth)/callback.tsx`, `apps/mobile/src/app/(onboarding)/_layout.tsx`, `apps/mobile/src/app/(onboarding)/profile-setup.tsx`, `apps/mobile/src/app/(app)/_layout.tsx`, `apps/mobile/src/app/(app)/profile.tsx`
24. **`apps/mobile/src/features/auth/__tests__/AuthProvider.test.tsx`**, **`apps/mobile/src/features/auth/__tests__/deep-links.test.ts`**, & **`apps/mobile/src/features/profile/__tests__/profile-flow.test.tsx`** (Create)
    *   **Type / Scope:** Frontend Unit & Component Tests (`jest-expo` + RNTL)
    *   **Proposed Changes:** Test auth state transitions, explicit `/reset-password` `PasswordRecovery` entry + `signOut({ scope: 'local' })` on save/cancel, `callback.tsx` same-device auto-auth vs. cross-device fallback, onboarding routing (`needs_profile` -> `completed`) and onboarding Sign-out, bootstrap `NetworkError` preservation vs. in-place mutation `ErrorBanner`, `401` sign-out, native deep-link code extraction, and profile edit validation.

#### Wave 5 — EGM Contract & Documentation Alignment (`area:docs`)

25. **Documentation Updates** (Modify / Create — per-file actions)
    *   **Modify:** `README.md`, `apps/api/README.md`, `apps/api/src/api/README.md`, `apps/api/tests/README.md`, `apps/mobile/README.md`, `apps/mobile/AGENTS.md` (update test-runner note once Jest is configured), `docs/INDEX.md`
    *   **Create:** `packages/api-client/README.md`, `supabase/README.md`
    *   **Proposed Changes:** Update verified `Interface`, `Invariants`, `Side Effects`, and `Verification` EGM contract sections across touched workspaces after implementation passes verification.

### Wave Execution Sequence (For Task Decomposition)

| Stage | Scope | Area Label | Dependencies |
| :--- | :--- | :--- | :--- |
| **Pre-Gate** | Governance (`PRODUCT_BRIEF.md`, `US-0001`, `ADR-0001`, `ADR-0002`, approve design doc, `docs/INDEX.md`) | `area:docs` | Human Approval |
| **Wave 1** | Supabase `config.jsonc`, `.gitignore`, passwordless SQL migration, `seed.sql`, local ES256 key bootstrap | `area:supabase` | Pre-Gate |
| **Wave 2** | FastAPI `CorsSettings` + `lifespan`, async `httpx` + `PyJWKSet`, `psycopg_pool` + RLS dep, `/v1/me` & `PUT /v1/me/profile`, `export_openapi.py`, pytest unit + RLS integration | `area:api` | Wave 1 |
| **Wave 3** | `@elumia/api-client` OpenAPI export + codegen (`@hey-api/client-fetch`) + `tsc` `dist/` build | `area:api-client` | Wave 2 |
| **Wave 4** | Expo starter removal, config, Supabase/API/deep-link wiring, auth/onboarding/profile UI, `jest-expo` + RNTL tests | `area:mobile` | Wave 3 |
| **Wave 5** | EGM `README.md` contracts, `apps/mobile/AGENTS.md` test note & `docs/INDEX.md` alignment | `area:docs` | Wave 4 |

### Verification Plan

*   **Local Environment Prerequisites (CWD: repo root):**
    *   On a fresh clone, generate `supabase/signing_keys.json` in UTF-8 without BOM: `pnpm exec supabase gen signing-key --algorithm ES256 | Out-File -FilePath supabase/signing_keys.json -Encoding utf8NoBOM` (PowerShell) or `pnpm exec supabase gen signing-key --algorithm ES256 > supabase/signing_keys.json` (POSIX shells).
    *   Create local `apps/api/.env` from `apps/api/.env.example` and `apps/mobile/.env` from `apps/mobile/.env.example` (populating the local publishable key from `pnpm exec supabase status`).
*   **Database & Local Bootstrap (`supabase/`, CWD: repo root):**
    *   `pnpm exec supabase start && pnpm exec supabase db reset` (verifies migration application and `seed.sql` `elumia_api` local password provisioning).
*   **Backend API (`apps/api/`, CWD: `apps/api/`):**
    *   `uv run ruff check && uv run ruff format --check` (lint and formatting checks).
    *   `uv run pytest -rs` (runs unit tests and RLS integration tests against local Supabase, reporting any skipped integration tests per `AGENTS.md`).
    *   Verify `app.openapi()` exports cleanly with zero `.env` variables loaded.
*   **Shared API Client (`packages/api-client/`, CWD: repo root — must build `dist/` before mobile checks on a fresh clone):**
    *   `uv run --directory apps/api python scripts/export_openapi.py && pnpm --filter @elumia/api-client run generate && pnpm --filter @elumia/api-client run build && pnpm --filter @elumia/api-client run typecheck`.
*   **Mobile & Web Client (`apps/mobile/`, workspace package name `mobile`, CWD: repo root):**
    *   `pnpm run typecheck:mobile` (strict TypeScript typecheck).
    *   `pnpm run lint:mobile` (ESLint flat config check).
    *   `pnpm --filter mobile run test` (`jest-expo` + React Native Testing Library unit/component suite).
*   **Targeted Manual Checks (Web + Mailpit & Android Development Build on Windows):**
    *   **Web (`pnpm --filter mobile run web` + Mailpit on `http://127.0.0.1:54324`):** Verify CUJs 1–6 (signup, mandatory email confirmation, `/callback` auto-auth + cross-device fallback, atomic `PUT /v1/me/profile` onboarding + Sign-out, reload persistence, profile edit, same-device `/reset-password` with recovery sign-out, and local sign-out).
    *   **Android Development Build:** Verify signup, email verification redirect (`elumia://callback`), login, `expo-secure-store` measured session payload byte size and restart persistence, onboarding and profile edit, same-device password reset (`elumia://reset-password`), and single-device sign-out (`scope: 'local'`).

--------------------------------------------------------------------------------

*Drafted with EGM*
