# ADR-0002: Cross-Platform Session Persistence, Expo Web SPA Mode, PKCE Auth Flows, and Generated OpenAPI Client Contract

- **ID:** `ADR-0002`
- **Status:** `Accepted` <!-- Proposed | Accepted | Deprecated | Superseded by ADR-XXXX -->
- **Date:** `2026-12-11`
- **Author / Proposer:** `Architecture / Design Author (with Alessandro Petrini)`
- **Human Decision-Maker:** `Alessandro Petrini`
- **Related Documents:** [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md), [v1-auth-onboarding-profile.md](../../designs/features/v1-auth-onboarding-profile.md), [US-0001](../../requirements/user-stories/US-0001-auth-onboarding-profile.md), [ADR-0001](ADR-0001-auth-jwks-psycopg-rls.md)

## Context and Problem Statement

`apps/mobile/` targets iOS, Android, and Web from a single Expo SDK 58 / React 19 / Expo Router codebase while consuming authenticated endpoints from `apps/api/` (`GET /v1/me`, `PUT /v1/me/profile`). Delivering a reliable cross-platform authentication and profile experience requires resolving four client and contract design choices up front:

1. **Expo Web rendering mode:** The starter `apps/mobile/app.json` defaults to `"web": { "output": "server" }` (SSR), where `window.localStorage` is unavailable during server rendering and authenticated session hydration requires cookie/server middleware plumbing unneeded for an authenticated client app.
2. **Cross-platform session persistence, deep-link callbacks, and token refresh:** Native platforms and Web browsers provide different storage primitives, URL callback mechanisms (`/callback` and `/reset-password` vs. custom URI scheme `elumia://`), and token-refresh lifecycles (`AppState` transitions and `PASSWORD_RECOVERY` vs. `SIGNED_IN` event differences during PKCE code exchange).
3. **Sign-out and password-recovery scope:** Ambiguity around single-device vs. global sign-out and cross-device PKCE password reset links leads to inconsistent UX or unexpected logouts on a user's secondary devices.
4. **API contract synchronization (`packages/api-client/`):** Hand-maintaining TypeScript interfaces in `apps/mobile/` risks silent drift from FastAPI's Pydantic v2 schemas, whereas importing raw uncompiled TypeScript across `pnpm` workspace packages on Windows often triggers Expo Metro and `jest-expo` resolution issues.

## Constraints and Decision Drivers

- **Alignment with initial stack:** Must follow [AGENTS.md](../../../AGENTS.md) and [apps/mobile/AGENTS.md](../../../apps/mobile/AGENTS.md) on Expo SDK 58 (`~58.1.0`), React `19.3.0` (including React Compiler rules prohibiting ref reads/writes during render), React Native `0.88.1`, Expo Router `~58.0.33`, TypeScript `~6.0.3`, `pnpm` workspaces, and FastAPI OpenAPI 3.1.
- **Initial scope exclusions:** Introduces **no Redis, no dedicated asynchronous workers, and no microservices**, and avoids unnecessary custom wrapper layers or speculative storage encryption/chunking complexity.
- **Additional drivers:**
  - Deterministic builds of `apps/mobile/` without requiring Python/`uv` at mobile bundle time.
  - Smooth workspace resolution on Windows across Metro, `tsc --noEmit`, `expo lint`, and `jest-expo`.
  - Preservation of active user sessions and form inputs during transient offline or `503` outages.

## Considered Options

### Option A: Expo Web `"single"` SPA + `elumia://` PKCE + Direct `expo-secure-store` / `localStorage` + Same-Device PKCE Recovery & Local Sign-Out + `@hey-api/openapi-ts` Compiled to `dist/` (Selected)

- **Description:**
  - **Expo Web SPA & URI scheme:** Configure `apps/mobile/app.json` with `"web": { "output": "single" }` and `"scheme": "elumia"` (keeping `name`/`slug` as `"mobile"` in V1) and remove the temporary `create-expo-app` demo starter files.
  - **Supabase PKCE & platform storage:** Configure `@supabase/supabase-js` with `flowType: 'pkce'`, `persistSession: true`, `autoRefreshToken: true`, and `detectSessionInUrl: Platform.OS === 'web'`. Use a thin `expo-secure-store` adapter directly on iOS/Android (deferring chunking unless Android Development Build verification measures payloads exceeding 2048 bytes) paired with `AppState` `startAutoRefresh()` / `stopAutoRefresh()`, and `window.localStorage` on Web with `history.replaceState` URL parameter scrubbing after callback exchange.
  - **Deep-link, recovery, sign-out, and error semantics:** Parse `elumia://callback` and `elumia://reset-password` via `expo-linking` and call `exchangeCodeForSession(code)` (showing a confirmed manual sign-in prompt if `/callback` lacks a local `code_verifier`, and a same-device retry message if `/reset-password` lacks `code_verifier`). Enter `PasswordRecovery` explicitly on `/reset-password` before code exchange, and execute `supabase.auth.signOut({ scope: 'local' })` on password-reset completion/cancellation, explicit user sign-out (including from onboarding), and FastAPI `401` responses — without adding a custom `401` retry-refresh HTTP interceptor that would race `supabase-js` refresh-token rotation. Scope global `NetworkError` strictly to `Bootstrapping` (`GET /v1/me` network/`503` error) while surfacing mutation network/`503` failures in-place via `ErrorBanner`.
  - **OpenAPI codegen & `dist/` compilation:** Export FastAPI's OpenAPI 3.1 schema via `apps/api/scripts/export_openapi.py` to `packages/api-client/openapi.json`, generate TypeScript types and fetch operations with `@hey-api/openapi-ts` (`@hey-api/client-fetch`) into committed `packages/api-client/src/generated/` (no custom wrapper class), and compile `@elumia/api-client` to gitignored `dist/` (ESM + `.d.ts`) via `tsc`.
- **Pros:** Eliminates SSR/hydration complexity for an authenticated app; avoids speculative `SecureStore` encryption/chunking overhead and refresh-token rotation race conditions; guarantees 1:1 FastAPI-to-TypeScript contract fidelity without requiring Python during mobile builds; works cleanly with Metro and `jest-expo` on Windows via standard compiled ESM + `.d.ts` exports.
- **Cons:** Stores Web tokens in `window.localStorage` (requiring strict XSS hygiene and pre-production CSP headers); restricts V1 password recovery to the browser/device that requested the reset link; requires running `pnpm --filter @elumia/api-client run build` on a fresh clone before mobile typecheck/lint/test because `dist/` is gitignored.

### Option B: Keep Expo Web SSR (`web.output: "server"`) With Cookie / Server Session Plumbing

- **Description:** Retain `web.output: "server"` in `apps/mobile/app.json` and manage authenticated Web sessions across server-rendered requests and client hydration.
- **Pros:** Enables SSR pages and Expo server routes in the same deployment artifact.
- **Cons:** Adds SSR storage guards (`window` undefined on server), cookie synchronization, and server-hosting requirements for an authenticated V1 app that has no public SEO content or Expo API routes.

### Option C: Preemptive Chunked/AES-Encrypted `SecureStore` Adapter + Custom `401` Refresh-Retry Interceptor

- **Description:** Build a multi-key chunking or AES-encrypted `AsyncStorage` + `SecureStore` hybrid adapter up front, and intercept FastAPI `401` responses in the API client to trigger `refreshSession()` and replay failed requests.
- **Pros:** Proactively handles oversized OAuth/metadata session blobs and attempts automatic recovery from clock-skew `401` responses.
- **Cons:** Introduces extra native dependencies, key-cleanup failure modes, and concurrent refresh-token rotation races (`refresh_token_reuse_interval`) before measuring whether V1 email/password session JSON even approaches Android's 2048-byte `SecureStore` limit.

### Option D: Hand-Written TypeScript DTOs in `apps/mobile/` or Raw Uncompiled `.ts` Exports From `packages/api-client/`

- **Description:** Either maintain manual TypeScript interfaces and `fetch` helpers inside `apps/mobile/src/lib/`, or export raw `.ts` files directly from `packages/api-client/package.json` without a `tsc` `dist/` build step.
- **Pros:** Fewer scripts in `packages/api-client/`.
- **Cons:** Manual DTOs violate single-source-of-truth contract guarantees and drift silently from FastAPI schemas; raw `.ts` workspace exports require custom Metro and `jest-expo` `transformIgnorePatterns` / tsconfig overrides that are brittle across Expo SDK upgrades on Windows.

## Decision

Adopt **Option A**.

`apps/mobile/` runs as a client-only SPA on Web (`web.output: "single"`) and uses URI scheme `elumia` on iOS and Android, authenticating with Supabase Auth via PKCE (`expo-secure-store` on native, `window.localStorage` on Web), scoping sign-out and recovery cleanup to `scope: 'local'`, and scoping V1 password recovery to same-device PKCE. `packages/api-client/` (`@elumia/api-client`) is generated deterministically from FastAPI's OpenAPI 3.1 export using `@hey-api/openapi-ts` (`@hey-api/client-fetch`), commits `openapi.json` and `src/generated/` to Git, compiles ESM + `.d.ts` output to `dist/` via `tsc`, and is consumed directly by `apps/mobile/` via native client interceptors.

*(Approved and transitioned to `Accepted` by Alessandro Petrini on `2026-12-12` per [AGENTS.md](../../../AGENTS.md).)*

## Consequences

- **Positive:**
  - Unified, deterministic 6-state auth/onboarding state machine (`Bootstrapping`, `Unauthenticated`, `PasswordRecovery`, `NetworkError`, `NeedsProfile`, `Completed`) across iOS, Android, and Web compliant with React 19 and React Compiler rules.
  - Zero manual API type definitions in `apps/mobile/`; schema mismatches surface immediately at `tsc --noEmit` build time.
  - Clean separation between bootstrap connectivity failures (preserving stored sessions) and in-form mutation failures (preserving user edits).
- **Negative / Trade-offs:**
  - On a fresh clone, contributors and CI must execute `pnpm --filter @elumia/api-client run build` before running `apps/mobile` typecheck, lint, or Jest tests because `dist/` is excluded by root `.gitignore`.
  - Cross-device password recovery links fail gracefully with an instructional prompt rather than completing reset on a second device in V1.
  - Web `localStorage` tokens remain readable to same-origin scripts if an XSS vulnerability exists.
- **Risks and Mitigations:**
  - **Android `expo-secure-store` 2048-byte ceiling:** Measure actual Supabase v2 session JSON byte size during Android Development Build verification; if truncation or write errors occur, upgrade `session-storage.ts` to a chunked key adapter with deterministic chunk cleanup.
  - **Web XSS token exposure & callback URL leakage:** Prohibit unsanitized HTML rendering (`dangerouslySetInnerHTML`), scrub callback query/hash parameters immediately via `history.replaceState`, keep Supabase refresh-token rotation enabled, and enforce strict Content-Security-Policy (CSP) headers on Web hosting before production launch.
  - **OpenAPI generated client drift:** Commit both `openapi.json` and `src/generated/` and add an automated CI drift gate (`export_openapi.py` + `generate` + `git diff --exit-code`) when CI workflows are introduced.

## Repository Impact

- **Code / Packages affected:** `apps/api/scripts/export_openapi.py`, `packages/api-client/` (`package.json`, `tsconfig.json`, `openapi-ts.config.ts`, `openapi.json`, `src/generated/`, `src/index.ts`), `apps/mobile/` (`app.json`, `package.json`, `.env.example`, `eslint.config.js`, `jest.config.js`, `jest.setup.ts`, `src/lib/`, `src/features/`, `src/components/`, `src/app/`, and removal of temporary demo starter files/assets), `pnpm-lock.yaml`.
- **Data Schema / Auth / Storage:** Aligns with `supabase/config.jsonc` `site_url` (`http://localhost:8081`) and exact `additional_redirect_urls` (`/callback` and `/reset-password` on `localhost:8081`, `127.0.0.1:8081`, and `elumia://`).
- **Security:** Uses only `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` on the client (never `service_role`), isolates native tokens in OS secure storage (`expo-secure-store`), scrubs Web auth URL parameters, and clears local credentials on `401` or recovery exit via `signOut({ scope: 'local' })`.
- **Documentation to update:** [docs/INDEX.md](../../INDEX.md), [README.md](../../../README.md), `packages/api-client/README.md`, `apps/mobile/README.md`, and [apps/mobile/AGENTS.md](../../../apps/mobile/AGENTS.md) (updating the unit-test runner note in Wave 5 once `jest-expo` is installed).

## Re-evaluation Triggers

- Android Development Build testing observes Supabase session payloads exceeding 2048 bytes (or future OAuth provider metadata inflates session JSON past 2048 bytes), triggering activation of chunked `expo-secure-store` persistence.
- Product requirements introduce public SEO-indexed Web routes or mandate a Backend-for-Frontend (`HttpOnly` cookie) Web session architecture, requiring revisiting `web.output: "single"` and `window.localStorage`.
- User feedback or support metrics require cross-device password recovery via `token_hash` / OTP email templates or in-app multi-device session revocation (`scope: 'global'`).
