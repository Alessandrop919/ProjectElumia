# ProjectElumia — Product Brief (`PRODUCT_BRIEF.md`)

- **Document:** `docs/product/PRODUCT_BRIEF.md`
- **Status:** `Approved`
- **Date:** `2026-12-13`
- **Owner:** `Alessandro Petrini`

---

## 1. Product Vision and Phased Platform Strategy

**ProjectElumia** is a cross-platform consumer application targeting **iOS, Android, and Web** from a unified monorepo (`apps/mobile/` built with React Native, Expo, and TypeScript; `apps/api/` built with Python and FastAPI; `packages/api-client/` providing generated TypeScript API contracts; and `supabase/` providing PostgreSQL 17, Supabase Auth, and future Supabase Storage).

To prevent security debt, broken trust boundaries, and schema coupling before domain features are introduced, ProjectElumia follows a phased platform-first strategy:

1. **V1 Foundation Slice (Delivered — `US-0001`):** Deliver a complete, production-structured vertical slice covering user authentication, mandatory email verification, cross-platform session persistence, password recovery, atomic first-time onboarding, and account profile preferences, backed by defense-in-depth JWT verification and PostgreSQL Row Level Security (RLS).
2. **V1.1 Post-Login Shell, Generated Avatar & Theme Personalization (Current Approved Scope — `US-0002`):** Establish the authenticated cross-platform navigation shell (`Home` and `Profile` tabs), a personalized authenticated `Home` screen, automatic illustrated avatar generation via DiceBear (with strict backend whitelist validation and local initials fallback), and synced app appearance personalization (`theme_mode` and curated WCAG AA `accent_color` presets).
3. **Future Domain Slices (Pending Explicit Human Definition):** Introduce domain-specific product modules in dedicated database tables linked to `auth.users(id)` without overloading the core account identity and preferences model (`app.profiles`). No domain module, entity, or workflow may be implemented until explicitly defined and approved in a revision of this brief.

## 2. Target Users

- **Authenticated Individual End Users (V1):** People accessing ProjectElumia on native mobile devices (iOS and Android) or desktop/mobile Web browsers who need:
  - straightforward email-and-password registration with verified email ownership;
  - resilient sign-in sessions that survive app restarts and temporary network interruptions without unexpected logouts;
  - self-service password recovery when credentials are forgotten;
  - an unambiguous first-time account setup step and editable personal preferences (`display_name`, `locale`, `timezone`, and `unit_system`);
  - strict isolation of their personal account record from all other users and safe single-device sign-out.

## 3. Approved V1 Product Scope

### 3.1 Authentication and Session Lifecycle

- **Email/password registration and mandatory email confirmation:** Users register with an unused email address and a password of at least 8 characters (confirmed client-side). Email verification is mandatory in both local development (via Mailpit) and production; unverified login attempts are rejected, and users can request a resent verification email.
- **Cross-platform verification callback handling:** Opening the confirmation link routes to `/callback` on Web or `elumia://callback` on native mobile. On the same device/browser, PKCE code exchange authenticates the user directly; if opened on another device lacking the local PKCE `code_verifier`, the account is still confirmed server-side and the UI guides the user to sign in manually.
- **Sign-in, persistence, and automatic token refresh:** Valid credentials establish a persistent session stored in `expo-secure-store` on iOS/Android and `window.localStorage` on Web (client-only SPA mode). Expired access tokens refresh automatically while the refresh token remains valid.
- **Resilience to transient outages vs. revoked credentials:** Invalid or revoked sessions (`401`) clear local session state and return the user to sign-in. Temporary network failures or upstream auth verification outages (`503`) during app bootstrap preserve the stored session with a retryable error state; transient failures during profile form submissions preserve user input with an in-place retryable error banner.
- **Same-device password recovery:** Verified users who forget their password can request a recovery link (`/reset-password` on Web or `elumia://reset-password` on mobile), set a new confirmed password of at least 8 characters on the same device/browser, and have the temporary recovery session cleared locally (`scope: 'local'`) before signing in with the new password. Cross-device attempts without the local PKCE `code_verifier` display clear instructions to request a link from the same device.
- **Single-device sign-out:** Signing out terminates only the active device/browser session (`scope: 'local'`), leaving other signed-in devices unaffected.

### 3.2 First-Time Onboarding and Account Profile Management

- **Deterministic onboarding state projection:** Authenticated bootstrap queries `GET /v1/me`, which returns `200 OK` with `{ user_id, profile, onboarding_state }` (`"needs_profile"` when no `app.profiles` row exists, `"completed"` once created) without creating incomplete placeholder rows at signup or emitting expected-path `404` errors.
- **Mandatory onboarding gate:** Any authenticated user in `"needs_profile"` state is routed exclusively to the onboarding profile-setup screen (`/(onboarding)/profile-setup`) until profile setup succeeds, with an explicit "Sign out" option available to switch accounts.
- **Atomic lazy profile creation and editing:** Submitting `PUT /v1/me/profile` atomically creates (during onboarding) or updates (from the main profile screen) the user's `app.profiles` record with:
  - `display_name` (required, trimmed length `1..80`);
  - `locale` (optional on write, pre-filled from device defaults with `"en"` fallback, BCP-47-like tag `2..35` chars);
  - `timezone` (optional on write, pre-filled from device defaults with `"UTC"` fallback, validated IANA timezone identifier `1..64` chars);
  - `unit_system` (optional on write, `"metric"` or `"imperial"`, defaulting to `"metric"`).

### 3.3 Security, Data Isolation, and Contract Integrity

- **Dual-plane trust boundary:** Clients communicate directly with Supabase Auth for credential operations (**Identity Plane**) and exclusively with FastAPI for application reads and writes (**Application Plane**). Application tables live in a dedicated PostgreSQL `app` schema excluded from PostgREST exposure.
- **Independent asymmetric JWT verification and database RLS:** FastAPI validates Supabase `ES256` JWTs via cached JWKS before acquiring a database connection and executes queries inside transactions using a dedicated `NOBYPASSRLS` role (`elumia_api`) with `SET LOCAL ROLE authenticated` and `FORCE ROW LEVEL SECURITY` on `app.profiles`.
- **Single API contract source of truth:** FastAPI's OpenAPI 3.1 schema generates the shared TypeScript client and types in `packages/api-client/` (`@elumia/api-client`).
- **Schema deletion readiness:** `app.profiles.id` references `auth.users(id) ON DELETE CASCADE` and stores no duplicate email column.

### 3.4 Post-Login Application Shell, Generated Avatar, and Theme Personalization (`V1.1` / `US-0002`)

- **Unified cross-platform tab shell:** Authenticated, onboarded users on iOS, Android, and Web navigate through a unified bottom tab bar (`Home` and `Profile` tabs, cleanly centered/contained on desktop Web). `Home` is the default post-login and post-onboarding landing screen.
- **Authenticated `Home` screen:** Displays a personalized welcome header (generated avatar and `display_name`), an account and preferences summary card (`locale`, `timezone`, `unit_system`, active theme mode, and accent color) with a shortcut to `Profile`, and a clean "Workspace ready" status card reserving space for future approved domain modules without introducing unapproved domain entities.
- **Automatic illustrated avatar generation (DiceBear):** First-time onboarding remains fast and unchanged; upon profile creation (`PUT /v1/me/profile`), the backend automatically assigns a DiceBear `9.x` PNG avatar URL stored in `app.profiles.avatar_url` (with deterministic backfill for existing profiles). From `Profile`, users can switch among a curated whitelist of approved DiceBear styles and trigger "Regenerate" (new seed). FastAPI strictly validates/constructs `avatar_url` against the approved DiceBear whitelist (rejecting arbitrary external URLs), and the client renders a deterministic local initials fallback if offline or if image loading fails.
- **Synced app theme and accent color personalization:** Users can configure `theme_mode` (`"system"`, `"light"`, or `"dark"`, defaulting to `"system"`) and `accent_color` from a curated palette of 5–6 WCAG AA accessible presets (`"indigo"` default, `"emerald"`, `"ocean"`, `"amber"`, `"rose"`, `"violet"`). Preferences persist in `app.profiles` (synced across devices via `GET /v1/me` and `PUT /v1/me/profile`) and are cached locally on the device using existing platform storage to avoid visual theme flashes on cold startup.

## 4. Explicit V1 Exclusions (Out of Scope)

- **Future product domain modules:** Any domain-specific entities, screens, or endpoints beyond account authentication, onboarding, and profile preferences.
- **Manual avatar uploads and file storage:** User-uploaded image files, image pickers, MIME/size validation, and Supabase Storage buckets/policies (deferred; `V1.1` provides automatic DiceBear avatar URLs only).
- **Extended authentication features:** OAuth/social login (Apple, Google, etc.), multi-factor authentication (MFA), in-app email address changes, cross-device/OTP password recovery templates, and multi-device session management (`scope: 'global'`).
- **In-app account deletion execution:** Deferred prior to public store/web release (V1 implements `ON DELETE CASCADE` database readiness only).
- **Offline synchronization and excluded infrastructure:** Offline write queues/sync, Redis, dedicated asynchronous workers, and microservices (excluded per [AGENTS.md](../../AGENTS.md)).
- **Pre-CI E2E harnesses:** Playwright Web E2E, `pgTAP` SQL test runners, and native Detox/Maestro suites are deferred until CI workflows are introduced.

## 5. Planned Future Roadmap (Subject to Human Approval)

1. **Product Domain Modules:** Define and approve core domain capabilities and data models in a future update to this brief.
2. **Avatar Upload & Supabase Storage:** Add `avatar_url` and an `avatars` Storage bucket enforced by Storage RLS policies.
3. **Pre-Release In-App Account Deletion:** Introduce an isolated server-side deletion endpoint revoking active sessions and deleting `auth.users` with cascading cleanup.
4. **OAuth, MFA, Cross-Device Recovery & Session Controls:** Expand identity options and global session revocation.
5. **CI Verification & E2E Automation:** Add Playwright + Mailpit Web E2E, `pgTAP`, and automated OpenAPI client drift gates in CI.

## 6. Success Criteria (V1)

- All six Critical User Journeys (CUJs 1–6) defined in [v1-auth-onboarding-profile.md](../designs/features/v1-auth-onboarding-profile.md) pass verification across `pytest` (unit and PostgreSQL RLS integration suites), `jest-expo` + React Native Testing Library, and targeted manual checks on Web (with Mailpit) and an Android Development Build.
- Zero cross-user profile read/write exposure verified at both the FastAPI JWT boundary (`401`) and the PostgreSQL `FORCE ROW LEVEL SECURITY` layer (`elumia_api`).
- Zero manual DTO duplication between FastAPI Pydantic schemas and `apps/mobile/`.

## 7. Governance Traceability

- **User Stories:**
  - [US-0001: User Authentication, First-Time Onboarding, and Account Profile](../requirements/user-stories/US-0001-auth-onboarding-profile.md)
  - [US-0002: Post-Login App Shell, Automatic DiceBear Avatar, and Theme Personalization](../requirements/user-stories/US-0002-app-shell-avatar-theme.md)
- **Feature Technical Designs:**
  - [ProjectElumia V1 Vertical Slice: Authentication, Onboarding, and Account Profile](../designs/features/v1-auth-onboarding-profile.md) (`Approved`)
  - [ProjectElumia V1.1 Vertical Slice: Post-Login App Shell, Automatic DiceBear Avatar, and Theme Personalization](../designs/features/v1-1-app-shell-avatar-theme.md) (`Approved`)
- **Architectural Decision Records:**
  - [ADR-0001: Dual-Plane Auth Boundary, Async ES256 JWKS Verification, and Transaction-Scoped PostgreSQL RLS via psycopg](../architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md)
  - [ADR-0002: Cross-Platform Session Persistence, Expo Web SPA Mode, PKCE Auth Flows, and Generated OpenAPI Client Contract](../architecture/adr/ADR-0002-session-persistence-web-client-contract.md)
