# ADR-0001: Dual-Plane Auth Boundary, Async ES256 JWKS Verification, and Transaction-Scoped PostgreSQL RLS via psycopg

- **ID:** `ADR-0001`
- **Status:** `Accepted` <!-- Proposed | Accepted | Deprecated | Superseded by ADR-XXXX -->
- **Date:** `2026-12-11`
- **Author / Proposer:** `Architecture / Design Author (with Alessandro Petrini)`
- **Human Decision-Maker:** `Alessandro Petrini`
- **Related Documents:** [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md), [v1-auth-onboarding-profile.md](../../designs/features/v1-auth-onboarding-profile.md), [US-0001](../../requirements/user-stories/US-0001-auth-onboarding-profile.md), [ADR-0002](ADR-0002-session-persistence-web-client-contract.md)

## Context and Problem Statement

ProjectElumia's scaffolded monorepo currently exposes only an unauthenticated `GET /health` endpoint in `apps/api/`, an unmigrated `supabase/` configuration, and a starter `apps/mobile/` client. To deliver the V1 vertical slice (`US-0001`), the architecture must define four tightly coupled backend and database boundaries that are costly to change once application tables exist:

1. **Authentication vs. application API plane:** Whether `apps/mobile/` talks directly to Supabase Auth for credential operations or proxies sign-up/login/refresh through FastAPI, and how clients are prevented from bypassing FastAPI validation via Supabase PostgREST.
2. **JWT verification model in FastAPI:** How FastAPI validates Supabase-issued tokens asynchronously without sharing symmetric HS256 secrets, blocking the event loop, saturating upstream JWKS endpoints on unknown-`kid` floods, or logging out users during transient Auth outages.
3. **Database migration ownership and data-access stack:** Whether database DDL, roles, triggers, and Row Level Security (RLS) policies are managed solely by `supabase/migrations/*.sql` with direct `psycopg` queries or paired with SQLAlchemy and Alembic in `apps/api/`.
4. **PostgreSQL RLS enforcement from a backend connection pool:** Connecting FastAPI with `postgres` or `service_role` (`BYPASSRLS`) silently disables PostgreSQL RLS, turning any omitted `WHERE` clause into a cross-user data leak; conversely, sharing pooled connections across users requires strict transaction-scoped role and claim isolation.

## Constraints and Decision Drivers

- **Alignment with initial stack:** Must operate entirely within React Native/Expo/TypeScript (`apps/mobile/`), Python 3.13/FastAPI (`apps/api/`), and Supabase PostgreSQL 17 + Supabase Auth (`supabase/`).
- **Initial scope exclusions:** This proposal introduces **no Redis, no dedicated asynchronous workers, and no microservices**, keeping JWKS caching and connection pooling strictly in-process inside `apps/api/`.
- **Additional drivers:**
  - Defense-in-depth authorization per [AGENTS.md](../../../AGENTS.md) (independent FastAPI validation + fail-closed PostgreSQL RLS under least privilege, zero `service_role` exposure, zero committed secrets or passwords).
  - Local-to-cloud parity between local Supabase CLI (`pnpm exec supabase db reset`, local ES256 signing keys, Mailpit) and Supabase Cloud / Supavisor transaction pooling.
  - Zero environment variables or live database required when importing `api.main:app` for unit health checks or deterministic OpenAPI schema export (`export_openapi.py`).

## Considered Options

### Option A: Dual-Plane Boundary + Bounded Async `ES256` JWKS + `supabase/migrations/` + Direct `psycopg_pool` With Fail-Closed `elumia_api` (`NOINHERIT NOBYPASSRLS`) on Isolated `app` Schema (Selected)

- **Description:**
  - **Dual plane:** `apps/mobile/` interacts directly with Supabase Auth (**Identity Plane**) for signup, email verification, login, token refresh, password reset, and local sign-out, and exclusively with FastAPI (**Application Plane**) for application data (`GET /v1/me`, `PUT /v1/me/profile`). Application tables reside in schema `app` (`app.profiles`), which is excluded from `api.schemas` (`["public", "graphql_public"]`) in `supabase/config.jsonc` so PostgREST cannot access them.
  - **Bounded async JWKS verification:** FastAPI validates Bearer tokens before checking out a DB connection using an async `httpx.AsyncClient(timeout=5.0)` and `jwt.PyJWKSet` (`pyjwt[crypto]`), protected by an in-process singleflight `asyncio.Lock`, a 10-minute TTL (`600`s), and a 60-second unknown-`kid` refetch cooldown. Only `ES256` tokens matching `iss`, `aud == "authenticated"`, `role == "authenticated"`, valid `exp`/`nbf` (30s leeway), and UUID `sub` are accepted (`401` on invalid token; `503` on upstream JWKS network/5xx failure).
  - **Single migration engine & direct `psycopg_pool`:** `supabase/migrations/*.sql` owns all DDL, roles, grants, triggers, and RLS policies (no Alembic, no SQLAlchemy ORM in V1). FastAPI initializes `Settings`, `JWKSClient`, and `psycopg_pool.AsyncConnectionPool` (`min_size=1`, `max_size=10`, `timeout=5.0`, `prepare_threshold=None`, `statement_timeout=5000`) lazily inside `lifespan` (while reading lightweight `CorsSettings` at app construction).
  - **Fail-closed RLS role:** A passwordless migration creates role `elumia_api` (`LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS`), grants `authenticated` to `elumia_api`, grants `USAGE ON SCHEMA app` and `SELECT, INSERT, UPDATE ON app.profiles` only to `authenticated`, and enforces `ENABLE` + `FORCE ROW LEVEL SECURITY` (`id = (SELECT auth.uid())`). Local development sets `elumia_api`'s password in `supabase/seed.sql`; staging/production provision it via external managed secrets. Every authenticated request runs inside `async with conn.transaction():`, sets transaction-local `request.jwt.claims` and `request.jwt.claim.sub` via parameterized `set_config(..., true)`, and executes `SET LOCAL ROLE authenticated`.
- **Pros:** Proves full defense-in-depth from Expo through FastAPI to PostgreSQL RLS; fails closed with `permission denied` if any endpoint forgets `SET LOCAL ROLE authenticated`; blocks direct PostgREST bypass; eliminates dual-migration drift; stays Supavisor-compatible (`prepare_threshold=None`); preserves active client sessions (`503`) during transient JWKS outages.
- **Cons:** Requires writing explicit parameterized SQL queries and maintaining the transaction-scoped RLS dependency in `apps/api/`; custom role `elumia_api` routing through Supabase Cloud Supavisor must be verified on staging before production launch.

### Option B: Proxy Auth Flows Through FastAPI and Connect With `service_role` / `postgres` (`BYPASSRLS`)

- **Description:** Route signup, login, and token refresh endpoints through FastAPI and execute SQL queries using a privileged `BYPASSRLS` connection filtered only by application-layer `WHERE id = :user_id` clauses.
- **Pros:** Single backend origin for all client HTTP traffic; no per-transaction `SET LOCAL ROLE` or `set_config` setup.
- **Cons:** Re-implements credential and refresh-token lifecycle logic already handled by Supabase Auth, adds an extra hop to every auth operation, complicates native deep-link PKCE and future OAuth flows, and silently disables PostgreSQL RLS so any application bug becomes a cross-tenant data breach.

### Option C: Direct Client CRUD via Supabase PostgREST on `public.profiles` With an `auth.users` Trigger

- **Description:** Expose `public.profiles` through PostgREST directly to `apps/mobile/` and auto-insert a profile row via a PostgreSQL trigger on `auth.users` at signup.
- **Pros:** Minimal backend Python code for initial profile reads and writes.
- **Cons:** Bypasses FastAPI Pydantic validation (`zoneinfo` IANA validation, `extra="forbid"`) and future domain orchestration, fails to validate the Expo <-> FastAPI <-> PostgreSQL vertical slice, and forces nullable or placeholder `display_name` values that obscure true onboarding completion state.

### Option D: SQLAlchemy Async ORM + Alembic Alongside `supabase/migrations/`

- **Description:** Introduce SQLAlchemy 2.x async ORM models and manage application table DDL through Alembic in `apps/api/` while keeping Supabase Auth/Storage schemas in `supabase/`.
- **Pros:** Provides Python ORM model abstractions and `--autogenerate` schema diffs for table columns.
- **Cons:** Splits database history across two competing migration engines (`alembic_version` vs. `supabase_migrations.schema_migrations`), breaks single-command `pnpm exec supabase db reset` reproducibility, and still requires raw SQL blocks in Alembic for RLS policies, role grants, and cross-schema foreign keys to `auth.users(id)`.

## Decision

Adopt **Option A**.

`apps/mobile/` communicates directly with Supabase Auth for identity lifecycle operations and exclusively with FastAPI (`/v1/*`) for application state. All database DDL, roles, triggers, and RLS policies live solely in `supabase/migrations/*.sql` under the PostgREST-isolated `app` schema (`app.profiles`), with lazy atomic row creation via `PUT /v1/me/profile` (`GET /v1/me` returning `200 OK` with `onboarding_state = "needs_profile" | "completed"`). FastAPI verifies `ES256` JWTs asynchronously via a bounded in-process `httpx` + `PyJWKSet` cache (mapping invalid tokens to `401` before DB checkout and upstream JWKS fetch failures to `503`) and executes parameterized SQL over `psycopg_pool.AsyncConnectionPool` as `elumia_api` (`NOINHERIT NOBYPASSRLS`) inside non-autocommit transactions with `SET LOCAL ROLE authenticated` and transaction-local JWT claims.

*(Approved and transitioned to `Accepted` by Alessandro Petrini on `2026-12-12` per [AGENTS.md](../../../AGENTS.md).)*

## Consequences

- **Positive:**
  - Enforces true defense-in-depth: FastAPI blocks unauthenticated/malformed requests at the HTTP edge, PostgREST cannot touch `app.*`, and PostgreSQL `FORCE ROW LEVEL SECURITY` + `NOINHERIT` guarantees per-user row isolation even if an application query omits a filter.
  - Keeps local setup deterministic (`pnpm exec supabase db reset` + gitignored local `supabase/signing_keys.json` + Mailpit) and avoids ORM/Alembic boilerplate for V1's two-endpoint slice.
  - Importing `api.main:app` works with zero `.env` configuration, enabling offline unit tests and deterministic OpenAPI export.
- **Negative / Trade-offs:**
  - Developers write explicit parameterized SQL in `apps/api/` rather than ORM queries in V1.
  - Stateless `ES256` access tokens remain valid until `exp` after local sign-out or password change (`jwt_expiry = 3600`s locally; to be reduced, e.g., to `900`s, prior to production launch).
  - Rate limiting on FastAPI endpoints is not handled in-process (no Redis in V1) and must be enforced at the reverse proxy / API gateway layer before production release.
- **Risks and Mitigations:**
  - **Supavisor custom-role routing in Supabase Cloud:** Mitigated by keeping migrations passwordless, setting `prepare_threshold=None` on `psycopg_pool`, provisioning `elumia_api` credentials via managed secrets, and verifying `elumia_api.<project_ref>` connectivity on a staging Supabase Cloud project prior to production rollout.
  - **JWKS endpoint latency or unknown-`kid` bursts:** Mitigated by 5-second HTTP timeout, singleflight `asyncio.Lock`, 10-minute cache TTL, 60-second unknown-`kid` refetch cooldown, and `503` error mapping.
  - **Pooled connection context leakage across requests:** Mitigated by wrapping every checkout in `async with conn.transaction():` and using `SET LOCAL ROLE` + `set_config(..., true)`, verified by multi-user pooled integration tests in `test_rls_integration.py`.

## Repository Impact

- **Code / Packages affected:** `supabase/config.jsonc`, `supabase/.gitignore`, `supabase/migrations/`, `supabase/seed.sql`, `apps/api/pyproject.toml`, `apps/api/uv.lock`, `apps/api/.env.example`, `apps/api/src/api/` (`config.py`, `main.py`, `auth/`, `db/`, `schemas/`, `routers/`), `apps/api/tests/`.
- **Data Schema / Auth / Storage:** Creates schema `app`, table `app.profiles` (`id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE`), trigger `app.set_updated_at()`, role `elumia_api` (`NOINHERIT NOBYPASSRLS`), and `SELECT`/`INSERT`/`UPDATE` RLS policies for `authenticated`; enables mandatory email confirmation (`minimum_password_length = 8`), exact redirect URLs, `db.seed.enabled = true`, and local ES256 `signing_keys_path`. No Supabase Storage changes in V1.
- **Security:** Enforces `ES256`-only JWKS verification, `extra="forbid"` on write payloads, `Authorization` header scrubbing in error logs, wildcard-free `CORS_ORIGINS` and Auth redirect allow-lists, and `.gitignore` exclusion of `supabase/signing_keys.json` and `.env*`.
- **Documentation to update:** [docs/INDEX.md](../../INDEX.md), [README.md](../../../README.md), `supabase/README.md`, `apps/api/README.md`, `apps/api/src/api/README.md`, and `apps/api/tests/README.md` (Wave 5).

## Re-evaluation Triggers

- Domain module query complexity grows beyond concise parameterized SQL in `psycopg`, warranting evaluation of a lightweight typed query layer (while retaining `supabase/migrations/` as the sole DDL authority).
- Horizontal scaling of `apps/api/` across many replicas introduces upstream JWKS traffic or rate-limiting requirements that justify evaluating shared edge/infrastructure primitives via a new ADR.
- Pre-public-release account deletion requires an isolated administrative execution path distinct from `elumia_api` to delete `auth.users` records and revoke global sessions.
