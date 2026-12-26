# US-0002: Post-Login App Shell, Automatic DiceBear Avatar, and Theme Personalization

> **Note (Partially Superseded):** The `accent_color` preset model and `elumia.appearance.v1` cache delivered in this story were superseded by [US-0003](US-0003-design-system-alignment-space-themes.md) and [DESIGN_SYSTEM.md](../../designs/DESIGN_SYSTEM.md), which replaced `accent_color` with `dark_theme` (`umbra` default) and `light_theme` (`aphelion` default), 10 Space Themes, signature `brandAmber`, and `elumia.appearance.v2`. The `(app)` two-tab shell (`Home` + `Profile`) and DiceBear `9.x` avatar pipeline remain active.

> **Note (Partially Superseded):** The look and layout of the account `Profile` screen described here are replaced by [US-0034](US-0034-first-light-profile-integrations.md). Data, rules, routes, and endpoints are unchanged.

- **ID:** `US-0002`
- **Tracking Issue:** `#15`
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Priority:** `High`
- **Impacted Areas:** `mobile, api, supabase, api-client`
- **Origin / Product Vision:** [docs/product/PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) — Section 3.4 (*Post-Login Application Shell, Generated Avatar, and Theme Personalization*)
- **Related Designs / ADRs:** [ADR-0001](../../architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md), [ADR-0002](../../architecture/adr/ADR-0002-session-persistence-web-client-contract.md), [v1-1-app-shell-avatar-theme.md](../../designs/features/v1-1-app-shell-avatar-theme.md) (`Approved`)

## Statement

**As an** authenticated, onboarded ProjectElumia user on iOS, Android, or Web
**I want** to land in a unified tabbed application shell (`Home` and `Profile`) with a personalized `Home` screen, an automatically generated illustrated avatar (DiceBear) that I can restyle or regenerate, and synced app appearance preferences (theme mode and accessible accent color presets)
**So that** the application feels immediately complete, personal, and consistent across devices as the foundation ready to host future domain modules

## Context

Grounded in [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) (Section 3.4), `US-0001` delivered the V1 authentication, onboarding, and account profile foundation, routing onboarded users directly to a standalone `/(app)/profile` screen inside a minimal stack.

Before introducing product domain modules or binary file storage, this story establishes the core post-login experience across iOS, Android, and Web:
- a unified bottom tab bar (`Home` and `Profile`, cleanly contained on desktop Web) with `Home` as the default authenticated landing screen;
- an authenticated `Home` screen featuring a personalized greeting, an account/preferences summary card with quick access to `Profile`, and a clean "Workspace ready" status section for future modules;
- automatic DiceBear `9.x` avatar generation on first profile creation (with deterministic backfill for existing profiles), style selection and regeneration in `Profile`, strict backend whitelist validation, and a local initials fallback when offline;
- synced `theme_mode` (`system`, `light`, `dark`) and curated WCAG AA `accent_color` presets stored in `app.profiles` and cached locally on the device to prevent cold-start theme flashes.

## Acceptance Criteria

Every criterion must be objectively verifiable through automated tests or inspection:

1. **AC-1 (Unified Cross-Platform Tab Shell and Default Post-Login Landing):** Given an authenticated user in `onboarding_state = "completed"` on iOS, Android, or Web, when the user completes onboarding, signs in, or restores an existing session, then:
   - the router lands the user on the `Home` tab inside `/(app)` by default (instead of directly on `Profile`);
   - a unified bottom tab bar exposes `Home` and `Profile` tabs across iOS, Android, and Web (centered/contained cleanly on desktop Web viewports) and highlights the active tab using the user's selected theme and accent color;
   - unauthenticated users and users in `onboarding_state = "needs_profile"` remain blocked from accessing `/(app)/*`.
2. **AC-2 (Authenticated `Home` Screen Content):** Given an authenticated, onboarded user on the `Home` tab, when the screen renders, then:
   - it displays a personalized greeting showing the user's generated avatar and `display_name`;
   - it displays a profile/preferences summary card showing active `locale`, `timezone`, `unit_system`, `theme_mode`, and `accent_color`, with a shortcut action navigating directly to the `Profile` tab;
   - it displays a clean "Workspace ready" status section reserving space for future approved domain modules without introducing unapproved domain entities or fake workflows.
3. **AC-3 (Fast Onboarding with Automatic DiceBear Avatar Assignment and Backfill):** Given a new user completing `/(onboarding)/profile-setup`, when the user submits `display_name` (and optional base preferences) without any additional onboarding steps, then:
   - `PUT /v1/me/profile` atomically creates the `app.profiles` row with a valid DiceBear `9.x` PNG `avatar_url` automatically assigned (using the default approved style and a generated seed), plus default `theme_mode = "system"` and `accent_color = "indigo"`;
   - existing `app.profiles` rows created prior to this migration receive a deterministic DiceBear `9.x` PNG `avatar_url` backfill and default appearance values so no completed profile has a missing avatar or theme.
4. **AC-4 (Avatar Style Selection, Regeneration, Backend Whitelist, and Offline Fallback):** Given an authenticated user on the `Profile` tab, when the user selects another style from the curated DiceBear whitelist or taps "Regenerate" (generating a new seed) and saves via `PUT /v1/me/profile`, then:
   - the updated DiceBear `9.x` PNG `avatar_url` persists in `app.profiles`, refreshes across both `Profile` and `Home`, and survives app restarts;
   - FastAPI strictly validates/constructs `avatar_url` against the approved DiceBear `9.x` host, path, and style whitelist and rejects arbitrary external URLs, unapproved styles, or disallowed schemes with HTTP `422` (`error.code = "validation_error"`);
   - if the device is offline or DiceBear fails to load, the avatar component renders a deterministic local initials fallback without broken image placeholders or layout shift.
5. **AC-5 (Theme Mode and Curated Accent Color Personalization with Sync and Local Cache):** Given an authenticated user on the `Profile` tab, when the user changes `theme_mode` (`"system" | "light" | "dark"`) or `accent_color` (from the curated 5–6 WCAG AA preset list: `"indigo"`, `"emerald"`, `"ocean"`, `"amber"`, `"rose"`, `"violet"`), then:
   - the active UI updates immediately (surfaces, text contrast, primary actions, and tab highlights) across `Home`, `Profile`, and shared components;
   - saving via `PUT /v1/me/profile` persists `theme_mode` and `accent_color` in `app.profiles` so other devices receive the same appearance on `GET /v1/me`;
   - the selected appearance is cached locally on the device using existing platform storage (zero new dependencies) so cold app restarts render the saved theme without flashing the default theme;
   - invalid `theme_mode` or `accent_color` values sent to `PUT /v1/me/profile` are rejected with HTTP `422` (`error.code = "validation_error"`).
6. **AC-6 (RLS Isolation, OpenAPI Contract Integrity, and `US-0001` Non-Regression):** Given the updated `app.profiles` schema and FastAPI `/v1/me` & `/v1/me/profile` contracts, when verified by automated tests, then:
   - all new columns (`avatar_url`, `theme_mode`, `accent_color`) remain protected by `FORCE ROW LEVEL SECURITY` under `elumia_api` (`SET LOCAL ROLE authenticated`) with zero cross-user read/write exposure;
   - FastAPI exports the updated OpenAPI 3.1 contract and `@elumia/api-client` regenerates typed models consumed by `apps/mobile/` with zero manual DTO duplication;
   - all existing `US-0001` authentication, verification, onboarding, password recovery, and single-device sign-out flows continue to pass without regression.

## Out of Scope

- Product domain modules, domain entities, or domain-specific workflows on `Home` or additional tabs.
- Manual avatar image uploads, device photo pickers (`expo-image-picker`), MIME/size binary validation, and Supabase Storage buckets or Storage RLS policies.
- Arbitrary free-form hex color pickers or custom user-defined theme stylesheets.
- In-app account deletion execution, OAuth/social sign-in, MFA, or global multi-device session revocation.
- Automated Playwright Web E2E, `pgTAP` SQL suites, or Detox/Maestro suites prior to CI introduction.
- Offline write queues, Redis, dedicated asynchronous workers, and microservices (excluded per [AGENTS.md](../../../AGENTS.md)).

## Dependencies and Constraints

- **Story / ADR dependencies:**
  - Depends on `US-0001` (merged in PR #14), [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) (`Approved`), [ADR-0001](../../architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md) (`Accepted`), and [ADR-0002](../../architecture/adr/ADR-0002-session-persistence-web-client-contract.md) (`Accepted`).
  - Requires an approved feature technical design ([v1-1-app-shell-avatar-theme.md](../../designs/features/v1-1-app-shell-avatar-theme.md), `Approved`) and explicit human approval for the PostgreSQL `app.profiles` schema migration before implementation starts (granted on `2026-12-13`).
- **Technical and security constraints:**
  - Must comply with [AGENTS.md](../../../AGENTS.md) and [apps/mobile/AGENTS.md](../../../apps/mobile/AGENTS.md) (`pnpm` at workspace root, `npx expo install` for Expo SDK 58 packages if any are ever needed, `uv` in `apps/api/`).
  - Zero new production dependencies should be added unless explicitly justified and approved (existing `expo-router`, `expo-image`, `expo-symbols`, `expo-secure-store`, and Web `localStorage` cover navigation, avatar rendering, icons, and local theme caching).
  - FastAPI must enforce strict server-side validation/allowlisting for DiceBear `9.x` URLs (never accepting arbitrary third-party image URLs from client payloads) and preserve `extra="forbid"` strict Pydantic validation.
  - All curated accent color presets must meet WCAG AA contrast requirements on both light and dark surfaces.

## Derived Tasks

- [x] `#16` — [TASK-0010: Additive `app.profiles` Migration for `avatar_url`, `theme_mode`, and `accent_color`](../../delivery/tasks/archive/US-0002/TASK-0010-supabase-profiles-avatar-theme-migration.md)
- [x] `#17` — [TASK-0011: FastAPI DiceBear `9.x` Allowlist, Appearance Profile Contract, and Pytest/RLS Tests](../../delivery/tasks/archive/US-0002/TASK-0011-api-dicebear-avatar-theme-endpoints-tests.md)
- [x] `#18` — [TASK-0012: Export Updated OpenAPI 3.1 Schema and Regenerate `@elumia/api-client`](../../delivery/tasks/archive/US-0002/TASK-0012-api-client-v1-1-openapi-codegen-build.md)
- [x] `#19` — [TASK-0013: Mobile `ThemeProvider`, Synchronous Appearance Cache, `UserAvatar`, and Global Screen Theming](../../delivery/tasks/archive/US-0002/TASK-0013-mobile-theme-provider-avatar-global-theming.md)
- [x] `#20` — [TASK-0014: Unified `(app)` Tab Shell (`Home` + `Profile`), `Home` Screen, Avatar/Theme Controls, and RNTL Tests](../../delivery/tasks/archive/US-0002/TASK-0014-mobile-app-tabs-home-profile-personalization.md)
- [x] `#21` — [TASK-0015: Update EGM `README.md` Contracts and `docs/INDEX.md` for V1.1 (`US-0002`)](../../delivery/tasks/archive/US-0002/TASK-0015-egm-readme-contracts-docs-sync-v1-1.md)

## Definition of Ready Checklist

Before transitioning to `Ready`, verify every item in [DEFINITION_OF_READY.md](../../delivery/DEFINITION_OF_READY.md):

- [x] Requirement approved by the user in `docs/product/PRODUCT_BRIEF.md` with no blocking ambiguities.
- [x] Testable acceptance criteria and explicit *Out of Scope* defined.
- [x] Dependencies, API/data contracts, and security controls clarified ([v1-1-app-shell-avatar-theme.md](../../designs/features/v1-1-app-shell-avatar-theme.md) `Approved` and PostgreSQL `app.profiles` migration approved on `2026-12-13`).
