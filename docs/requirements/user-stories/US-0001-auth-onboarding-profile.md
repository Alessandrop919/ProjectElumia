# US-0001: User Authentication, First-Time Onboarding, and Account Profile

> **Note (Partially Superseded):** The look and layout of the account `Profile` screen described here are replaced by [US-0034](US-0034-first-light-profile-integrations.md). Data, rules, routes, and endpoints are unchanged.
>
> **Note (Partially Superseded):** The look and layout of the sign-in, sign-up, verification, recovery, callback, onboarding, and startup screens are replaced by [US-0035](US-0035-first-light-access-onboarding.md). Data, rules, routes, and endpoints are unchanged.

- **ID:** `US-0001`
- **Tracking Issue:** `#3`
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Priority:** `High`
- **Impacted Areas:** `mobile, api, supabase, api-client`
- **Origin / Product Vision:** [docs/product/PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) — Section 3 (*Approved V1 Product Scope: 3.1 Authentication and Session Lifecycle, 3.2 First-Time Onboarding and Account Profile Management, 3.3 Security, Data Isolation, and Contract Integrity*)
- **Related Designs / ADRs:** [v1-auth-onboarding-profile.md](../../designs/features/v1-auth-onboarding-profile.md), [ADR-0001](../../architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md), [ADR-0002](../../architecture/adr/ADR-0002-session-persistence-web-client-contract.md)

## Statement

**As a** new or returning ProjectElumia user on iOS, Android, or Web
**I want** to register and verify my email address, sign in with persistent cross-restart sessions, recover a forgotten password, complete a one-time onboarding profile setup, view and edit my account profile preferences, and sign out safely on my current device
**So that** my personal account identity and preferences (`display_name`, `locale`, `timezone`, and `unit_system`) are securely isolated and preserved across sessions as the foundation for all future application features

## Context

Grounded in [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) (Section 3), ProjectElumia requires an end-to-end verified identity, onboarding, and data-isolation foundation before any domain-specific modules are built. Currently, the monorepo holds only starter scaffolding (`apps/mobile/` demo starter, `apps/api/` with `GET /health`, empty `packages/api-client/`, and unmigrated `supabase/`).

This story delivers the V1 vertical slice across iOS, Android, and Web: credential lifecycle flows via Supabase Auth (mandatory email confirmation, PKCE callbacks, session persistence and refresh, same-device password reset, and single-device local sign-out), backend authorization and atomic profile persistence via FastAPI (`GET /v1/me`, `PUT /v1/me/profile`) backed by PostgreSQL Row Level Security (`app.profiles`), and a generated OpenAPI TypeScript client (`@elumia/api-client`).

## Acceptance Criteria

Every criterion must be objectively verifiable through automated tests or inspection:

1. **AC-1 (CUJ 1 — Sign Up, Mandatory Email Verification, and First-Time Onboarding):** Given an unauthenticated user on iOS, Android, or Web with an unused email address and a confirmed password of at least 8 characters, when the user registers, attempts to sign in prior to email verification (or requests a resent confirmation email on `verify-email`), opens the verification link (`/callback` on Web or `elumia://callback` on native mobile), and submits a non-empty `display_name` (trimmed length `1..80`) with optional pre-filled preferences (`locale`, `timezone`, `unit_system`) on `/(onboarding)/profile-setup`, then:
   - unverified sign-in attempts are rejected prior to confirmation;
   - opening the verification link on the same device exchanges the PKCE code and authenticates directly into `GET /v1/me` (whereas opening the link on another device without the local `code_verifier` confirms the email server-side and renders a fallback prompting manual sign-in on `/(auth)/login`);
   - initial bootstrap returns `200 OK` from `GET /v1/me` with `onboarding_state = "needs_profile"` and `profile = null` (with zero placeholder rows created at signup and no expected-path `404`);
   - submitting `PUT /v1/me/profile` atomically creates the `app.profiles` row, returns `200 OK` with `onboarding_state = "completed"`, and routes the user to `/(app)/profile`.
2. **AC-2 (CUJ 2 — Incomplete Onboarding Enforcement and Account Switch):** Given a verified, authenticated user who closes or reloads the application before completing `PUT /v1/me/profile`, when the stored session is restored (or when the user taps "Sign out" on `/(onboarding)/profile-setup`), then `GET /v1/me` returns `onboarding_state = "needs_profile"`, the router blocks access to `/(app)/*` until `PUT /v1/me/profile` succeeds, and tapping "Sign out" invokes `signOut({ scope: 'local' })` and navigates to `/(auth)/login`.
3. **AC-3 (CUJ 3 — Cross-Platform Session Restoration, Refresh, and Outage Resilience):** Given a signed-in user who closes and reopens or backgrounds and foregrounds the app, when (a) the access token is expired while the refresh token remains valid, (b) the refresh token is revoked or FastAPI returns `401 Unauthorized`, or (c) connectivity fails or FastAPI returns `503 Service Unavailable` (`error.code = "auth_service_unavailable"`), then:
   - in (a), the session refreshes automatically without prompting for credentials;
   - in (b), the client clears local storage via `signOut({ scope: 'local' })` and redirects to `/(auth)/login`;
   - in (c), a failure during `Bootstrapping` (`GET /v1/me`) preserves the stored local session and displays a retryable error screen, whereas a failure during a form submission (`PUT /v1/me/profile`) keeps the active form mounted with an in-place retryable error banner without discarding user input.
4. **AC-4 (CUJ 4 — Account Profile Viewing, Strict Validation, and Editing):** Given an authenticated, onboarded user on `/(app)/profile`, when the user submits `PUT /v1/me/profile` and subsequently reloads or restarts the application, then:
   - valid updates to `display_name`, `locale`, `timezone`, or `unit_system` persist across restarts and advance `updated_at`, while omitted optional fields preserve their existing stored column values;
   - invalid payloads — including blank/whitespace-only `display_name`, `display_name` exceeding 80 trimmed characters, malformed `locale`, unrecognized IANA `timezone`, `unit_system` outside `"metric" | "imperial"`, explicit `null` for present optional fields, or undeclared extra fields (`extra="forbid"`) — are rejected with HTTP `422` (`error.code = "validation_error"`).
5. **AC-5 (CUJ 5 — Same-Device PKCE Password Recovery and Reset):** Given a verified user who requests a password reset email and opens the link (`/reset-password` on Web or `elumia://reset-password` on native mobile), when opened on the same device/browser and submitted with a new confirmed password of at least 8 characters (or cancelled), then:
   - the client enters `PasswordRecovery` mode prior to exchanging the PKCE code so route guards keep the user on `/reset-password`;
   - after updating the password (or cancelling), the client invokes `signOut({ scope: 'local' })` to clear the recovery session and navigates to `/(auth)/login`, after which the old password fails and the new password succeeds;
   - if the link is opened on a different device/browser lacking the local PKCE `code_verifier`, `/reset-password` displays an actionable error instructing the user to request a new reset link from the same device.
6. **AC-6 (CUJ 6 — Single-Device Sign-Out and Cross-User Authorization / RLS Isolation):** Given User A authenticated on Device 1 and Device 2 and User B authenticated under a separate account, when User A signs out on Device 1 and any caller sends a missing, expired, `HS256`-signed, non-`authenticated`-role, unknown-`kid`, or tampered Bearer token to FastAPI — or User B attempts to access `app.profiles` via PostgREST or FastAPI — then:
   - Device 1 clears its local session (`scope: 'local'`) while Device 2 remains authenticated;
   - invalid or missing tokens are rejected with HTTP `401` (`error.code = "unauthorized"`) before checking out a database connection;
   - `app.profiles` is inaccessible through Supabase PostgREST (`/rest/v1/*`);
   - PostgreSQL `FORCE ROW LEVEL SECURITY` executed under the dedicated `NOBYPASSRLS` role `elumia_api` (`SET LOCAL ROLE authenticated`) prevents User B from reading or modifying User A's profile row and fails closed (`permission denied`) if `SET LOCAL ROLE authenticated` is omitted.

## Out of Scope

- Future product domain modules, entities, screens, or endpoints beyond account authentication, onboarding, and profile preferences.
- Avatar image upload, `avatar_url`, image pickers, MIME/size validation, and Supabase Storage buckets or Storage RLS policies.
- OAuth/social sign-in providers (Apple, Google, etc.), MFA, email address change flows, cross-device/OTP password recovery templates, and multi-device global session revocation (`scope: 'global'`).
- In-app account deletion execution (deferred prior to public release; V1 establishes `ON DELETE CASCADE` schema readiness on `app.profiles.id -> auth.users(id)` only).
- Preemptive `expo-secure-store` chunking or custom AES wrappers prior to measuring actual session payload byte size on an Android Development Build.
- Automated Playwright Web E2E, `pgTAP` SQL test suites, and native Detox/Maestro E2E suites prior to CI introduction.
- Offline synchronization, Redis, dedicated asynchronous workers, and microservices (excluded from initial scope per [AGENTS.md](../../../AGENTS.md)).

## Dependencies and Constraints

- **Story / ADR dependencies:**
  - [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) (`Approved`), [v1-auth-onboarding-profile.md](../../designs/features/v1-auth-onboarding-profile.md) (`Approved`), [ADR-0001](../../architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md) (`Accepted`), and [ADR-0002](../../architecture/adr/ADR-0002-session-persistence-web-client-contract.md) (`Accepted`).
  - Schema, RLS, Supabase Auth config changes, and dependency additions across `apps/api`, `packages/api-client`, and `apps/mobile` approved by the user on `2026-12-12`.
- **Technical and security constraints:**
  - Must comply with [AGENTS.md](../../../AGENTS.md) and [apps/mobile/AGENTS.md](../../../apps/mobile/AGENTS.md) (`pnpm` at workspace root, `npx expo install` for Expo SDK 58 packages in `apps/mobile/`, `uv` in `apps/api/`).
  - FastAPI must verify `ES256` JWTs asynchronously via cached JWKS (`httpx` + `PyJWKSet`) and connect to PostgreSQL exclusively as `elumia_api` (`NOINHERIT NOBYPASSRLS`) with transaction-local `SET LOCAL ROLE authenticated` and parameterized `set_config` calls.
  - Zero exposure or Git tracking of `service_role` keys, database passwords, `.env` files, or `supabase/signing_keys.json`; `Authorization` headers and callback URL parameters must be scrubbed from server logs (including sanitized `500` `error.code = "internal_error"` responses) and Web browser history.
  - `apps/mobile/` must consume generated models and operations from `@elumia/api-client` (`packages/api-client/` compiled to `dist/`) without manual DTO duplication.

## Derived Tasks

- [x] [TASK-0001](../../delivery/tasks/archive/US-0001/TASK-0001-supabase-auth-profiles-rls.md) (`#4`) — Supabase Auth Hardening, `app.profiles` Schema, `elumia_api` Role, RLS Policies, and Local Seed
- [x] [TASK-0002](../../delivery/tasks/archive/US-0001/TASK-0002-api-settings-jwks-db-rls.md) (`#5`) — FastAPI Settings, Bounded Async ES256 JWKS Verifier, and `psycopg_pool` RLS Transaction Dependency
- [x] [TASK-0003](../../delivery/tasks/archive/US-0001/TASK-0003-api-me-endpoints-openapi-tests.md) (`#6`) — FastAPI `/v1/me` and `PUT /v1/me/profile` Endpoints, App Lifespan/CORS/Error Wiring, OpenAPI Export, and RLS Integration Tests
- [x] [TASK-0004](../../delivery/tasks/archive/US-0001/TASK-0004-api-client-openapi-codegen-build.md) (`#7`) — Shared `@elumia/api-client` Package, OpenAPI 3.1 Schema Export, `@hey-api/openapi-ts` Codegen, and `dist/` Build
- [x] [TASK-0005](../../delivery/tasks/archive/US-0001/TASK-0005-mobile-reset-infra-auth-provider.md) (`#8`) — Mobile Starter Reset, Expo/Jest Config, Supabase & API Client Infrastructure, and `AuthProvider` State Machine
- [x] [TASK-0006](../../delivery/tasks/archive/US-0001/TASK-0006-mobile-auth-onboarding-profile-ui.md) (`#9`) — Expo Router Auth, Onboarding, and Profile Screens, Route Guard Wiring, and Profile Flow Component Tests
- [x] [TASK-0007](../../delivery/tasks/archive/US-0001/TASK-0007-egm-readme-contracts-docs-sync.md) (`#10`) — EGM `README.md` Contracts, Mobile Test Governance Note, and `docs/INDEX.md` Final Alignment
- [x] [TASK-0008](../../delivery/tasks/archive/US-0001/TASK-0008-api-jwks-optional-nbf-supabase-jwt.md) (`#12`) — API JWKS Optional `nbf` Claim Fix for Real Supabase ES256 JWTs
- [x] [TASK-0009](../../delivery/tasks/archive/US-0001/TASK-0009-mobile-auth-callback-hang-and-feedback.md) (`#13`) — Mobile `/callback` Hang Fix and Consistent Auth Feedback

## Definition of Ready Checklist

Before transitioning to `Ready`, verify every item in [DEFINITION_OF_READY.md](../../delivery/DEFINITION_OF_READY.md):

- [x] Requirement approved by the user in `docs/product/PRODUCT_BRIEF.md` with no blocking ambiguities.
- [x] Testable acceptance criteria and explicit *Out of Scope* defined.
- [x] Dependencies, API/data contracts, and security controls clarified (`ADR-0001` and `ADR-0002` in `Accepted` status; schema, security, and dependency additions approved by the user).
