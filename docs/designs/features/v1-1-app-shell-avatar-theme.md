# ProjectElumia V1.1 Vertical Slice: Post-Login App Shell, Automatic DiceBear Avatar, and Theme Personalization

*   **Author:** Alessandro Petrini
*   **Status:** Approved
*   **Date:** 2026-12-13

--------------------------------------------------------------------------------

## Overview

This document specifies the **V1.1** vertical slice of **ProjectElumia** ([US-0002](../../requirements/user-stories/US-0002-app-shell-avatar-theme.md), anchored to [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) Section 3.4): the unified post-login tabbed application shell (`Home` and `Profile`), the personalized authenticated `Home` screen, automatic illustrated avatar generation via DiceBear `9.x` PNG URLs with strict backend whitelist validation and deterministic offline initials fallback, and cross-device synced appearance personalization (`theme_mode` and curated WCAG AA `accent_color` presets) with zero-flash local device caching.

Building directly on the delivered V1 authentication, onboarding, and RLS foundation ([US-0001](../../requirements/user-stories/US-0001-auth-onboarding-profile.md), [v1-auth-onboarding-profile.md](v1-auth-onboarding-profile.md), [ADR-0001](../../architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md), and [ADR-0002](../../architecture/adr/ADR-0002-session-persistence-web-client-contract.md)), this slice completes the core authenticated application shell across iOS, Android, and Web (`apps/mobile/`), FastAPI (`apps/api/`), `@elumia/api-client` (`packages/api-client/`), and Supabase PostgreSQL (`supabase/`) with **zero new runtime or development dependencies** and **zero new architectural infrastructure**.

## The Problem

Following `US-0001` (merged in PR #14), authenticated users who finish onboarding or restore a session are routed by `RootNavigationGuard` (`apps/mobile/src/app/_layout.tsx`) directly into a standalone `/(app)/profile` form wrapped in a headerless `<Stack>`. Before introducing product domain modules, four gaps remain in the post-login platform experience:

1.  **Missing authenticated navigation shell and landing workspace:** Users land directly on an account settings form rather than an extensible tabbed shell (`Home` + `Profile`) with a dedicated post-login landing screen across mobile and desktop Web viewports.
2.  **Unpersonalized visual identity without premature storage coupling:** Profiles currently lack an avatar (`avatar_url`). Introducing binary uploads, native image pickers, MIME validation, and Supabase Storage buckets prematurely would add heavy complexity, whereas accepting arbitrary client-supplied image URLs would open SSRF, tracking-pixel, XSS (`svg`/`javascript:`/`data:`), and broken-image risks.
3.  **Static light-only hardcoded UI:** All mobile/Web screens and shared components (`ScreenContainer`, `FormField`, `ErrorBanner`) currently use hardcoded light hex styles (`#F8FAFC` / `#FFFFFF` / `#0F172A`), ignoring OS dark mode (`userInterfaceStyle: "automatic"` is already enabled in `apps/mobile/app.json`) and offering no synced user appearance preferences.
4.  **Cold-start appearance flash vs. cross-device sync:** Storing theme preferences only in PostgreSQL causes a light-theme flash while `GET /v1/me` is in flight on cold startup, whereas storing them only in local storage loses personalization across a user's native and Web devices.

This design resolves all four gaps within the existing `ADR-0001` and `ADR-0002` boundaries: `(app)/_layout.tsx` becomes a responsive cross-platform `<Tabs>` navigator (`home` + `profile`), FastAPI automatically assigns and strictly validates/reconstructs whitelisted DiceBear `9.x` PNG URLs stored in `app.profiles.avatar_url` (paired with a deterministic `expo-image` local initials fallback), and `theme_mode` + WCAG AA `accent_color` presets persist in `app.profiles` while hydrating synchronously on frame 0 from existing platform storage (`expo-secure-store` synchronous API on native, `window.localStorage` on Web).

## Goals

*   **Unified cross-platform tab shell (`AC-1`):** Route authenticated, onboarded users (`status === "Completed"`) to `/(app)/home` by default inside a unified bottom `<Tabs>` layout (`Home` and `Profile`) across iOS, Android, and Web (cleanly centered and width-contained on desktop Web viewports), while keeping unauthenticated and `NeedsProfile` users strictly blocked from `/(app)/*`.
*   **Personalized authenticated `Home` screen (`AC-2`):** Render a greeting header with the user's generated avatar and `display_name`, an account and preferences summary card (`locale`, `timezone`, `unit_system`, `theme_mode`, `accent_color`) with a direct navigation action to `/(app)/profile`, and a clean "Workspace ready" status card reserving space for future approved domain modules without inventing unapproved domain entities.
*   **Frictionless onboarding + deterministic avatar backfill (`AC-3`):** Keep `/(onboarding)/profile-setup` fast and unchanged in user input steps; on initial `PUT /v1/me/profile` `INSERT`, automatically assign a canonical DiceBear `9.x` PNG `avatar_url` (default style `bottts-neutral`, cryptographically random PII-free 16-char hex seed), `theme_mode = "system"`, and `accent_color = "indigo"`. Backfill any pre-existing `app.profiles` rows deterministically in SQL using a salted SHA-256 hex digest of `id`.
*   **Curated avatar restyling, regeneration, strict allowlist, and offline fallback (`AC-4`):** Allow users on `Profile` to preview and save any of 6 license-clean (`CC0 1.0` / commercial-free, attribution-free) DiceBear `9.x` styles (`bottts-neutral`, `lorelei`, `pixel-art`, `thumbs`, `shapes`, `identicon`) and regenerate a fresh opaque seed. Enforce strict URL parsing + canonical reconstruction in FastAPI (`422 validation_error` on any disallowed scheme, host, version, style, format, or query parameter) plus a defense-in-depth PostgreSQL `CHECK` constraint, and render a zero-layout-shift deterministic initials fallback whenever offline or if remote image loading fails.
*   **Synced WCAG AA theme & accent personalization with zero-flash local cache (`AC-5`):** Support `theme_mode` (`"system" | "light" | "dark"`) and 6 curated WCAG 2.1 AA-verified accent presets (`"indigo"`, `"emerald"`, `"ocean"`, `"amber"`, `"rose"`, `"violet"`). Update active surfaces, text, controls, status bar, and tab highlights immediately on selection, persist changes via `PUT /v1/me/profile`, and cache `{ themeMode, accentColor }` synchronously in existing platform storage for flash-free cold restarts (clearing the local appearance cache on sign-out to preserve shared-device hygiene).
*   **RLS isolation, OpenAPI contract fidelity, and V1 non-regression (`AC-6`):** Protect all new `app.profiles` columns under `FORCE ROW LEVEL SECURITY` via `elumia_api` (`SET LOCAL ROLE authenticated`), regenerate `@elumia/api-client` from FastAPI's OpenAPI 3.1 export with zero manual DTOs, and preserve 100% compatibility with `US-0001` auth, verification, onboarding, recovery, and local sign-out flows.

## Non-Goals

*   **Product domain modules or fake domain data:** No unapproved domain entities, metrics, feeds, or extra tabs on `Home` or in PostgreSQL.
*   **Manual avatar uploads and Supabase Storage:** Device image pickers (`expo-image-picker`), binary uploads, MIME/size inspection, and Supabase Storage buckets/policies remain deferred per [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) Section 4.
*   **Free-form custom hex colors or CSS/theme editors:** Only the 3 `theme_mode` values and 6 WCAG AA-verified `accent_color` presets are supported.
*   **Server-side avatar proxying or caching:** FastAPI never performs outbound HTTP requests to `api.dicebear.com` (avoiding backend latency coupling, egress costs, and SSRF surface); clients load static PNGs directly with local initials fallback.
*   **New runtime or dev dependencies:** Zero packages are added to `apps/api/pyproject.toml`, `packages/api-client/package.json`, or `apps/mobile/package.json`.
*   **Pre-CI E2E harnesses:** Playwright Web E2E, `pgTAP`, and Detox/Maestro remain deferred until CI introduction.

## Architectural Decision Assessment (No `ADR-0003` Required)

Per [AGENT_WORKFLOW.md](../../delivery/AGENT_WORKFLOW.md) Phase 2, we evaluated whether `US-0002` requires a new Architectural Decision Record (`ADR-0003`) or fits wholly within [ADR-0001](../../architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md) and [ADR-0002](../../architecture/adr/ADR-0002-session-persistence-web-client-contract.md):

*   **`ADR-0001` coverage (Backend & Data Plane):** `US-0002` adds three scalar columns (`avatar_url`, `theme_mode`, `accent_color`) to `app.profiles` via `supabase/migrations/*.sql`, retains `elumia_api` (`NOINHERIT NOBYPASSRLS`) with `SET LOCAL ROLE authenticated` and `FORCE ROW LEVEL SECURITY`, introduces no new tables, roles, background workers, or outbound backend HTTP calls, and keeps `api.main:app` importable with zero `.env` configuration.
*   **`ADR-0002` coverage (Client, Storage & Contract Plane):** `US-0002` retains Expo Web `"single"` SPA mode, `@hey-api/openapi-ts` compiled `dist/` codegen, and the approved platform storage primitives (`expo-secure-store` on native and `window.localStorage` on Web). Storing the compact (~55-byte) local appearance cache under a dedicated storage key (`elumia.appearance.v1`) completely avoids inflating the Supabase Auth session JSON blob monitored against Android's 2048-byte `SecureStore` ceiling.
*   **External media policy (DiceBear `9.x` PNG):** Because FastAPI strictly constructs/reconstructs canonical HTTPS PNG URLs against a static compile-time host/path/style allowlist without server-side fetching, and clients render raster PNGs (`image/png`, never active SVG documents) with mandatory offline fallback and PII-free opaque seeds, this is a feature-level input-validation and Web CSP rule (`img-src 'self' data: https://api.dicebear.com`) rather than a new architectural boundary. A future `ADR-0003` will be authored when Supabase Storage buckets, Storage RLS policies, and binary media upload pipelines are introduced (Roadmap Item 2).

## Open Questions

None. All product scope, DiceBear `9.x` PNG strategy, tab topology, and appearance preset choices were finalized in [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) Section 3.4 and [US-0002](../../requirements/user-stories/US-0002-app-shell-avatar-theme.md).

## Critical User Journeys (CUJs)

### CUJ 1: Fast First-Time Onboarding into the Personalized `Home` Tab

*   **Given:** A newly verified user in `onboarding_state = "needs_profile"` on `/(onboarding)/profile-setup`.
*   **When:** The user enters `display_name` (with pre-filled optional `locale`, `timezone`, and `unit_system`) and taps "Complete setup" with zero extra onboarding steps.
*   **Then:** `PUT /v1/me/profile` atomically inserts the `app.profiles` row with a server-generated canonical DiceBear `9.x` PNG `avatar_url` (`style = "bottts-neutral"`, random 16-char hex `seed`), `theme_mode = "system"`, and `accent_color = "indigo"`. `AuthProvider` transitions to `Completed`, syncs the profile appearance to the local cache, and `RootNavigationGuard` routes the user to `/(app)/home`, rendering the bottom tab bar (`Home` active, `Profile` inactive), the personalized welcome header, the preferences summary card, and the "Workspace ready" status card.

### CUJ 2: Returning Session Bootstrap & Zero-Flash Cold Restart

*   **Given:** An onboarded user who previously saved `theme_mode = "dark"` and `accent_color = "emerald"`, closes the app completely, and cold-starts the app on native mobile or Web.
*   **When:** `RootLayout` mounts before `supabase.auth.getSession()` and `GET /v1/me` resolve.
*   **Then:** `ThemeProvider` synchronously reads `elumia.appearance.v1` (`SecureStore.getItem` on native / `window.localStorage.getItem` on Web) during initial state setup, rendering the `Bootstrapping` loading view immediately in dark mode with emerald accent tokens (zero white flash). Once `GET /v1/me` resolves `200 OK`, `ThemeProvider` reconciles with the authoritative `me.profile` values and `RootNavigationGuard` lands the user on `/(app)/home`.

### CUJ 3: Navigating the Unified Shell & Shortcut from `Home` to `Profile`

*   **Given:** An authenticated, onboarded user viewing `/(app)/home` on iOS, Android, or desktop/mobile Web.
*   **When:** The user taps either the "Customize profile & appearance" action inside the `Home` summary card or the `Profile` tab in the bottom tab bar (and later taps the `Home` tab).
*   **Then:** Expo Router switches cleanly between `/(app)/home` and `/(app)/profile` inside the `(app)` tab shell without remounting `AuthProvider` or triggering root guard redirects; on desktop Web (`width >= 640px`), both screen content and the bottom tab bar remain cleanly centered and width-constrained.

### CUJ 4: Restyling / Regenerating the DiceBear Avatar & Offline Initials Fallback

*   **Given:** An authenticated user on `/(app)/profile`.
*   **When:** (a) The user selects a new DiceBear style (e.g., `lorelei` or `pixel-art`) or taps "Regenerate avatar" (minting a fresh 16-char alphanumeric seed), previews the updated avatar live, and taps "Save changes"; or (b) the device is offline / `api.dicebear.com` fails to load.
*   **Then:** In (a), `PUT /v1/me/profile` validates and canonically reconstructs `avatar_url`, persists it in `app.profiles`, and updates `AuthProvider` so both `Profile` and `Home` immediately reflect the new avatar across restarts. In (b), `UserAvatar` catches `expo-image` `onError` (or missing connectivity) and renders a deterministic circular initials badge (e.g., `"AL"` for `"Ada Lovelace"`) in the active soft-accent palette with identical dimensions and zero layout shift.

### CUJ 5: Live Theme & Accent Personalization, Cross-Device Sync, and Shared-Device Sign-Out

*   **Given:** User A is signed in on Device 1 and Device 2.
*   **When:** User A selects `theme_mode = "dark"` and `accent_color = "rose"` on Device 1's `Profile` tab, observes the live UI update across surfaces, buttons, and tab indicators, saves via `PUT /v1/me/profile`, later opens Device 2 (`GET /v1/me`), and eventually signs out on Device 1.
*   **Then:** Device 1 updates its UI immediately on selection, persists `theme_mode = "dark"` and `accent_color = "rose"` to PostgreSQL and `elumia.appearance.v1` on save; Device 2 applies and caches `"dark"` + `"rose"` upon `GET /v1/me`; and when User A signs out on Device 1 (`signOut({ scope: 'local' })`), `elumia.appearance.v1` is cleared and in-memory appearance resets to `{ themeMode: "system", accentColor: "indigo" }`.

--------------------------------------------------------------------------------

## Technical Plan (Architecture)

### System Architecture & Data Flow

```mermaid
flowchart LR
    subgraph Client["apps/mobile (iOS, Android, Web SPA)"]
        Theme["ThemeProvider + Local Cache\nSecureStore.getItem/setItem (native)\nlocalStorage (web)\nkey: elumia.appearance.v1"]
        Tabs["Expo Router (app)/_layout.tsx\nUnified Tabs: home + profile"]
        Avatar["UserAvatar (expo-image)\nmemory-disk cache + deterministic\nUnicode initials fallback"]
        ApiClient["@elumia/api-client\nGenerated OpenAPI 3.1 types & fetch"]
    end

    subgraph External["External Static Media (Client Read-Only)"]
        DiceBear["https://api.dicebear.com/9.x/<style>/png\n(HTTPS raster PNG only, PII-free seed)"]
    end

    subgraph Backend["apps/api (FastAPI + psycopg_pool)"]
        Validator["Pydantic Strict Allowlist + URL Reconstructor\n6 CC0/free styles, theme_mode, accent_color\nextra='forbid', explicit-null -> 422"]
        MeRouter["GET /v1/me\nPUT /v1/me/profile\n(auto-seed default avatar on INSERT)"]
    end

    subgraph Database["supabase/ (PostgreSQL 17)"]
        Profiles["app.profiles\navatar_url + theme_mode + accent_color\nCHECK constraints + SHA-256 backfill\nFORCE ROW LEVEL SECURITY (elumia_api)"]
    end

    Theme --> Tabs
    Tabs --> Avatar
    Avatar -.->|"Direct client HTTPS GET\n(fallback to initials on error)"| DiceBear
    Tabs --> ApiClient
    ApiClient -->|"Bearer ES256 JWT"| Validator
    Validator --> MeRouter
    MeRouter -->|"SET LOCAL ROLE authenticated"| Profiles
    MeRouter -->|"MeResponse syncs appearance"| Theme
```

### Database & Migration Layer (`supabase/`)

A new additive, passwordless SQL migration `supabase/migrations/20261213000001_add_profile_avatar_and_theme.sql` extends `app.profiles` while preserving all `ADR-0001` invariants:

1.  **New Columns & Defaults:**
    *   `avatar_url TEXT`: added nullable inside the migration transaction, populated for all existing rows via deterministic backfill, then locked down with `ALTER COLUMN avatar_url SET NOT NULL`. Intentionally has **no static table `DEFAULT`** so every new row must receive a per-user seeded URL from FastAPI rather than sharing a single static seed across users.
    *   `theme_mode TEXT NOT NULL DEFAULT 'system'`: existing rows automatically receive `'system'`.
    *   `accent_color TEXT NOT NULL DEFAULT 'indigo'`: existing rows automatically receive `'indigo'`.
2.  **Deterministic, PII-Free Backfill for Pre-Existing Profiles (Preserving Historical `updated_at`):**
    *   Because `app.profiles` has a `BEFORE UPDATE` trigger `set_app_profiles_updated_at`, the migration temporarily disables that user trigger around the backfill `UPDATE` and immediately re-enables it inside the same DDL transaction so historical `updated_at` timestamps on pre-existing rows remain untouched.
    *   Pre-existing rows are backfilled deterministically without exposing the raw `auth.users(id)` UUID, email, or `display_name` to `api.dicebear.com`:
        ```sql
        ALTER TABLE app.profiles DISABLE TRIGGER set_app_profiles_updated_at;

        UPDATE app.profiles
        SET avatar_url = 'https://api.dicebear.com/9.x/bottts-neutral/png?seed='
            || pg_catalog.substr(
                pg_catalog.encode(
                    pg_catalog.sha256(
                        pg_catalog.convert_to('elumia-avatar-v1:' || id::text, 'UTF8')
                    ),
                    'hex'
                ),
                1,
                16
            )
            || '&size=128'
        WHERE avatar_url IS NULL;

        ALTER TABLE app.profiles ENABLE TRIGGER set_app_profiles_updated_at;
        ```
    *   Uses PostgreSQL 17 core `pg_catalog.sha256` / `convert_to` / `encode` / `substr` functions (requiring zero PostgreSQL extensions) to produce a reproducible 16-character lowercase hex seed (`[0-9a-f]{16}`).
3.  **Defense-in-Depth Named `CHECK` Constraints:**
    *   `profiles_avatar_url_dicebear_check`:
        ```sql
        CHECK (
            char_length(avatar_url) <= 200
            AND avatar_url ~ '^https://api\.dicebear\.com/9\.x/(bottts-neutral|lorelei|pixel-art|thumbs|shapes|identicon)/png\?seed=[A-Za-z0-9_-]{1,64}&size=128$'
        )
        ```
    *   `profiles_theme_mode_check`: `CHECK (theme_mode IN ('system', 'light', 'dark'))`
    *   `profiles_accent_color_check`: `CHECK (accent_color IN ('indigo', 'emerald', 'ocean', 'amber', 'rose', 'violet'))`
4.  **RLS and Privilege Continuity:**
    *   Table-level `GRANT SELECT, INSERT, UPDATE ON TABLE app.profiles TO authenticated` (from `20261202000001_create_app_profiles_and_rls.sql`) automatically covers the new columns for `authenticated`, while `elumia_api` retains `NOINHERIT NOBYPASSRLS` and zero direct table grants.
    *   `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` with `profiles_select_own`, `profiles_insert_own`, and `profiles_update_own` (`id = (SELECT auth.uid())`) remain active across the entire row.

### Backend API Layer (`apps/api/`)

#### Curated DiceBear `9.x` Style Whitelist & Licensing

To eliminate legal attribution gaps in the UI while offering diverse visual personalities, all 6 whitelisted styles are verified DiceBear `9.x` styles carrying **CC0 1.0 Public Domain** or **attribution-free commercial permissions**:

| Style Slug (`DiceBearStyle`) | UI Label | Visual Character | Upstream License |
| :--- | :--- | :--- | :--- |
| `bottts-neutral` *(Default)* | Friendly Robot | Expressive geometric robot face | Free for personal & commercial use (Pablo Stanley remix) |
| `lorelei` | Portrait | Hand-drawn illustrated character portrait | `CC0 1.0` Public Domain |
| `pixel-art` | Pixel Art | Crisp retro 8-bit character sprite | `CC0 1.0` Public Domain |
| `thumbs` | Playful | Stylized playful character badge | `CC0 1.0` Public Domain |
| `shapes` | Abstract Shapes | Modern layered geometric composition | `CC0 1.0` Public Domain |
| `identicon` | Geometric Grid | Symmetric deterministic visual hash | `CC0 1.0` Public Domain |

*(Styles licensed under `CC BY 4.0` requiring mandatory creator attribution text in the app UI, such as `adventurer` or `fun-emoji`, are intentionally excluded from V1.1.)*

#### Input Contract Decision: Canonical `avatar_url` Validation & Server-Side Reconstruction

We intentionally keep a single `avatar_url` field across PostgreSQL (`app.profiles.avatar_url`), `ProfileResponse.avatar_url`, and `ProfileUpsertRequest.avatar_url` rather than splitting write requests into `{ avatar_style, avatar_seed }`:

1.  **Read/write DTO symmetry & forward compatibility:** `ProfileResponse` and `ProfileUpsertRequest` speak the same canonical field (`avatar_url`), avoiding dual-field conflicts when Supabase Storage avatar URLs are added in Roadmap Item 2.
2.  **Taint-free server-side reconstruction:** FastAPI **never** persists raw client URL strings directly. `validate_and_normalize_dicebear_url(raw_url)` in `apps/api/src/api/schemas/profile.py`:
    *   Trims outer whitespace and rejects strings exceeding `200` characters, containing `"#"` (including a trailing empty `#`), or containing ASCII control/whitespace characters.
    *   Parses with `urllib.parse.urlsplit`: requires `scheme == "https"`, `netloc == "api.dicebear.com"` (`username is None`, `password is None`, `port is None`), and `fragment == ""`.
    *   Matches `parsed.path` strictly against `^/9\.x/([a-z0-9-]+)/png$` and verifies `<style>` is a member of `APPROVED_DICEBEAR_STYLES` (rejecting `/svg`, `/8.x/`, path traversal `..`, or unapproved styles with `422`).
    *   Parses `parsed.query` via `urllib.parse.parse_qs(..., keep_blank_values=True, strict_parsing=True)`: allows **only** keys `{"seed"}` or `{"seed", "size"}`; requires `len(qs["seed"]) == 1` matching `^[A-Za-z0-9_-]{1,64}$`; if `"size"` is present, requires `qs["size"] == ["128"]`.
    *   **Reconstructs** the canonical string from the validated allowlist constant and validated seed:
        ```python
        f"https://api.dicebear.com/9.x/{validated_style}/png?seed={validated_seed}&size=128"
        ```
3.  **Automatic Onboarding Assignment & Partial Update Semantics (`routers/me.py`):**
    *   When `payload.avatar_url` is `None` (omitted, as during `/(onboarding)/profile-setup` or non-avatar edits):
        *   The `INSERT` value parameter receives `build_dicebear_avatar_url("bottts-neutral", secrets.token_hex(8))` (minting a fresh 16-char lowercase hex seed).
        *   The `ON CONFLICT (id) DO UPDATE` parameter receives `None`, so `avatar_url = COALESCE(%s, app.profiles.avatar_url)` preserves the user's existing avatar untouched!
    *   When `payload.avatar_url` is provided (validated and canonicalized by Pydantic), both the `INSERT` and `DO UPDATE` parameters receive the canonical URL, updating `app.profiles.avatar_url` in a single atomic SQL round-trip:
        ```sql
        INSERT INTO app.profiles (
            id, display_name, locale, timezone, unit_system,
            avatar_url, theme_mode, accent_color
        )
        VALUES (
            %s, %s,
            COALESCE(%s, 'en'),
            COALESCE(%s, 'UTC'),
            COALESCE(%s, 'metric'),
            %s,
            COALESCE(%s, 'system'),
            COALESCE(%s, 'indigo')
        )
        ON CONFLICT (id) DO UPDATE SET
            display_name = EXCLUDED.display_name,
            locale = COALESCE(%s, app.profiles.locale),
            timezone = COALESCE(%s, app.profiles.timezone),
            unit_system = COALESCE(%s, app.profiles.unit_system),
            avatar_url = COALESCE(%s, app.profiles.avatar_url),
            theme_mode = COALESCE(%s, app.profiles.theme_mode),
            accent_color = COALESCE(%s, app.profiles.accent_color)
        RETURNING
            display_name, locale, timezone, unit_system,
            avatar_url, theme_mode, accent_color,
            created_at, updated_at
        ```

#### Updated API Request and Response Schemas

| Model | Field | Type / Constraints | Notes |
| :--- | :--- | :--- | :--- |
| **`ProfileResponse`** | `display_name` | `string` (1..80) | Trimmed non-empty display name |
| | `locale` | `string` (2..35) | BCP-47-like tag, defaults to `"en"` |
| | `timezone` | `string` (1..64) | Valid IANA timezone, defaults to `"UTC"` |
| | `unit_system` | `"metric" \| "imperial"` | Defaults to `"metric"` |
| | `avatar_url` | `string` (<= 200) | Canonical DiceBear `9.x` PNG URL (`?seed=<seed>&size=128`) |
| | `theme_mode` | `"system" \| "light" \| "dark"` | Defaults to `"system"` |
| | `accent_color` | `"indigo" \| "emerald" \| "ocean" \| "amber" \| "rose" \| "violet"` | Defaults to `"indigo"` |
| | `created_at`, `updated_at` | `string` | ISO-8601 UTC timestamps |
| **`MeResponse`** | `user_id` | `UUID` (string) | Verified JWT `sub` |
| | `profile` | `ProfileResponse \| null` | `null` before first `PUT /v1/me/profile` |
| | `onboarding_state` | `"needs_profile" \| "completed"` | Derived from `profile is not None` |
| **`ProfileUpsertRequest`** (`extra="forbid"`) | `display_name` | `string` (required, trimmed 1..80) | Rejects blank/whitespace-only (`422`) |
| | `locale` | `string` (optional; explicit `null` -> `422`) | Regex `^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$` |
| | `timezone` | `string` (optional; explicit `null` -> `422`) | Validated against `zoneinfo.available_timezones()` |
| | `unit_system` | `"metric" \| "imperial"` (optional; explicit `null` -> `422`) | Enum validation |
| | `avatar_url` | `string` (optional, <= 200; explicit `null` -> `422`) | Strict DiceBear `9.x` PNG host/path/style/seed allowlist + canonical reconstruction |
| | `theme_mode` | `"system" \| "light" \| "dark"` (optional; explicit `null` -> `422`) | Enum validation |
| | `accent_color` | `"indigo" \| "emerald" \| "ocean" \| "amber" \| "rose" \| "violet"` (optional; explicit `null` -> `422`) | Enum validation |

*(Error taxonomy remains unchanged: `401 unauthorized`, `422 validation_error`, `503 auth_service_unavailable`, `500 internal_error`.)*

### Shared API Contract (`packages/api-client/`)

*   Re-export `packages/api-client/openapi.json` deterministically via `uv run --directory apps/api python scripts/export_openapi.py`.
*   Regenerate `packages/api-client/src/generated/**` via `pnpm --filter @elumia/api-client run generate` (`@hey-api/openapi-ts`), emitting updated `ProfileResponse` and `ProfileUpsertRequest` fields (`avatar_url`, `theme_mode`, `accent_color` — consistent with `UnitSystem`, Pydantic `Literal[...]` unions inline directly on `ProfileResponse['theme_mode']` and `ProfileResponse['accent_color']`), and compiling `dist/` via `pnpm --filter @elumia/api-client run build`.

### Cross-Platform Client Architecture (`apps/mobile/`)

#### 1. WCAG 2.1 AA Verified Theme Tokens (`src/features/theme/tokens.ts`)

`tokens.ts` exports `type ThemeMode = ProfileResponse['theme_mode']` and `type AccentColor = ProfileResponse['accent_color']` (aligned directly with `@elumia/api-client` so contract drift fails `tsc --noEmit`). Base surface palettes and all 6 accent color presets have been mathematically verified against WCAG 2.1 relative luminance contrast (`>= 4.5:1` for all normal text, primary/danger button labels, active tab labels/icons, and soft badges/avatar fallbacks on both Light and Dark surfaces):

*   **Base Neutral Surfaces:**
    *   **Light (`resolvedScheme = "light"`):** `background: "#F8FAFC"`, `surface: "#FFFFFF"`, `surfaceMuted: "#F1F5F9"`, `border: "#CBD5E1"`, `borderSubtle: "#E2E8F0"`, `textPrimary: "#0F172A"` (`17.85:1` on surface), `textSecondary: "#475569"` (`7.58:1` on surface; `6.92:1` on `surfaceMuted`), `textMuted: "#64748B"` (`4.76:1` on surface; `4.57:1` on `background`), `danger: "#DC2626"`, `onDanger: "#FFFFFF"` (`4.83:1` on `danger`), `dangerBg: "#FEF2F2"`, `dangerBorder: "#FECACA"`, `dangerText: "#991B1B"`, `successBg: "#F0FDF4"`, `successBorder: "#BBF7D0"`, `successText: "#166534"`.
    *   **Dark (`resolvedScheme = "dark"`):** `background: "#0B1120"`, `surface: "#111827"`, `surfaceMuted: "#1E293B"`, `border: "#334155"`, `borderSubtle: "#1E293B"`, `textPrimary: "#F8FAFC"` (`16.96:1` on surface), `textSecondary: "#CBD5E1"` (`11.95:1` on surface; `9.58:1` on `surfaceMuted`), `textMuted: "#94A3B8"` (`6.26:1` on surface), `danger: "#F87171"`, `onDanger: "#0B1120"` (`8.25:1` on `danger` — used on `ErrorBanner` retry button labels), `dangerBg: "#450A0A"`, `dangerBorder: "#7F1D1D"`, `dangerText: "#FECACA"`, `successBg: "#052E16"`, `successBorder: "#14532D"`, `successText: "#BBF7D0"`.
    *   *Contrast Usage Rule:* Non-disabled captions inside `surfaceMuted` containers (e.g., `Profile` signed-in email box or `Home` summary rows) use `textSecondary` (`>= 6.92:1`), reserving `textMuted` on `surfaceMuted` strictly for WCAG-exempt disabled inputs (`FormField`).

*   **Curated Accent Color Presets (`AccentColor`):**

| Preset | Light `primary` / `onPrimary` (Ratio) | Light `accentText` on `#FFFFFF` (Ratio) | Light `softBg` / `softText` (Ratio) | Dark `primary` / `onPrimary` (Ratio) | Dark `accentText` on `#111827` (Ratio) | Dark `softBg` / `softText` (Ratio) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`indigo`** *(Default)* | `#4338CA` / `#FFFFFF` (`7.90:1`) | `#4338CA` (`7.90:1`) | `#EEF2FF` / `#312E81` (`10.22:1`) | `#818CF8` / `#0B1120` (`6.31:1`) | `#A5B4FC` (`8.90:1`) | `#1E1B4B` / `#E0E7FF` (`12.98:1`) |
| **`emerald`** | `#047857` / `#FFFFFF` (`5.48:1`) | `#047857` (`5.48:1`) | `#ECFDF5` / `#064E3B` (`9.23:1`) | `#34D399` / `#052E16` (`7.75:1`) | `#6EE7B7` (`11.64:1`) | `#064E3B` / `#D1FAE5` (`8.57:1`) |
| **`ocean`** | `#0369A1` / `#FFFFFF` (`5.93:1`) | `#0369A1` (`5.93:1`) | `#F0F9FF` / `#0C4A6E` (`8.87:1`) | `#38BDF8` / `#082F49` (`6.48:1`) | `#7DD3FC` (`10.64:1`) | `#0C4A6E` / `#E0F2FE` (`8.24:1`) |
| **`amber`** | `#B45309` / `#FFFFFF` (`5.02:1`) | `#92400E` (`7.09:1`) | `#FFFBEB` / `#78350F` (`8.75:1`) | `#FBBF24` / `#1C1917` (`10.48:1`) | `#FCD34D` (`12.30:1`) | `#451A03` / `#FEF3C7` (`13.45:1`) |
| **`rose`** | `#BE123C` / `#FFFFFF` (`6.29:1`) | `#BE123C` (`6.29:1`) | `#FFF1F2` / `#881337` (`8.71:1`) | `#FB7185` / `#1F0812` (`7.08:1`) | `#FDA4AF` (`9.38:1`) | `#4C0519` / `#FFE4E6` (`13.02:1`) |
| **`violet`** | `#6D28D9` / `#FFFFFF` (`7.10:1`) | `#6D28D9` (`7.10:1`) | `#F5F3FF` / `#4C1D95` (`9.99:1`) | `#A78BFA` / `#170D2E` (`6.81:1`) | `#C4B5FD` (`9.61:1`) | `#2E1065` / `#EDE9FE` (`12.83:1`) |

#### 2. `ThemeProvider` & Synchronous Zero-Flash Local Cache (`src/features/theme/`)

*   **Synchronous Cross-Platform Persistence (`appearance-storage.ts`):**
    *   Uses storage key `elumia.appearance.v1` (`{"themeMode":"...","accentColor":"..."}`, ~50 bytes).
    *   **Read on cold start (`readCachedAppearance()`):** Calls `window.localStorage.getItem('elumia.appearance.v1')` on Web and synchronous `SecureStore.getItem('elumia.appearance.v1')` (verified in installed `expo-secure-store ~58.0.4`) on iOS/Android inside a `try/catch` block, validating parsed JSON against the allowed `ThemeMode` and `AccentColor` sets and falling back to `{ themeMode: 'system', accentColor: 'indigo' }` on missing/corrupt data or storage error. Because this runs synchronously inside `useState(() => readCachedAppearance())`, **frame 0 of cold startup renders with the user's saved theme with zero flash and zero splash-screen delay**.
    *   **Write (`writeCachedAppearance(...)`):** Persists validated `{ themeMode, accentColor }` via `window.localStorage.setItem` on Web and `SecureStore.setItem` on native (best-effort `try/catch` so non-critical cache write errors never block profile usage).
    *   **Clear on sign-out (`clearCachedAppearance()`):** Invokes `window.localStorage.removeItem` on Web and `await SecureStore.deleteItemAsync('elumia.appearance.v1')` on native when transitioning to `Unauthenticated` after an active session ends (local sign-out or `401`).
*   **`ThemeProvider.tsx` & `AuthProvider` Sync Bridge:**
    *   `ThemeContext` initializes with a non-null `DEFAULT_THEME_CONTEXT_VALUE` (`system` / `indigo` light palette + no-op handlers) so isolated unit/component tests rendering themed components outside `<ThemeProvider>` never crash.
    *   Resolves `resolvedScheme: 'light' | 'dark'` by combining `themeMode` with React Native's `useColorScheme()` (`themeMode === 'system' ? (systemScheme === 'dark' ? 'dark' : 'light') : themeMode`).
    *   Exposes `{ themeMode, accentColor, resolvedScheme, colors, previewAppearance, commitAppearance, resetAppearance }` via `useTheme()`.
    *   **Live preview vs. committed state:** Selecting a `theme_mode` or `accent_color` option on `Profile` calls `previewAppearance({ themeMode, accentColor })` so `Home` (including the active theme/accent rows in `home-preferences-card`), `Profile`, the tab bar, `<StatusBar style={resolvedScheme === 'dark' ? 'light' : 'dark'} />` (`expo-status-bar`), and shared components update immediately across tabs (`AC-2`, `AC-5`). Saving via `PUT /v1/me/profile` (or receiving a completed profile from `GET /v1/me`) triggers `commitAppearance(...)` via `AppearanceProfileSync` inside `RootLayout`, updating committed state and writing `elumia.appearance.v1`. Whenever `AuthProvider` `status === 'Unauthenticated'` (whether after explicit sign-out, a `401` response, or cold startup with no valid stored session — while preserving the cached theme untouched during `'Bootstrapping'` and `'NetworkError'`), `AppearanceProfileSync` calls `resetAppearance()`, clearing `elumia.appearance.v1` and restoring `{ themeMode: 'system', accentColor: 'indigo' }`.
*   **Full-App Theme Adoption:**
    *   Shared components (`ScreenContainer.tsx`, `FormField.tsx`, `ErrorBanner.tsx`), root screens (`src/app/_layout.tsx`, `src/app/index.tsx`), `(auth)/*.tsx`, and `(onboarding)/profile-setup.tsx` consume `useTheme()` tokens so dark mode and accent buttons maintain WCAG AA contrast everywhere without dark-text-on-dark-card artifacts.

#### 3. DiceBear Client Helpers & `UserAvatar` Component (`src/features/profile/avatar.ts`, `src/components/UserAvatar.tsx`)

*   **`avatar.ts` Pure Utilities:**
    *   Exports `DICEBEAR_STYLES` (ordered metadata array of `{ id: DiceBearStyle, label: string }`), `DEFAULT_DICEBEAR_STYLE = 'bottts-neutral'`, `buildDiceBearAvatarUrl(style, seed)`, `parseDiceBearAvatarUrl(url)` (extracting `{ style, seed }` from a canonical URL so `ProfileScreen` highlights the current style and keeps the current seed when switching styles, or falls back gracefully), `generateClientAvatarSeed()` (16-char alphanumeric seed via `crypto.getRandomValues` when available with `Math.random` hex fallback — zero PII), and `extractDisplayInitials(displayName)` (trims and splits on `/\s+/`; Unicode code-point-safe via `Array.from(...)`: `>= 2` words takes first code point of first and last word uppercased, e.g. `"Ada Augusta Lovelace"` -> `"AL"`; `1` word takes first code point uppercased, e.g. `"Ada"` -> `"A"`; blank -> `"?"`).
*   **`UserAvatar.tsx` (`expo-image`):**
    *   Props: `{ avatarUrl: string | null | undefined; displayName: string; size?: number; testID?: string }` (`size` defaults to `48`).
    *   Fixed circular container (`width: size`, `height: size`, `borderRadius: size / 2`, `backgroundColor: colors.accentSoftBg`, `borderColor: colors.borderSubtle`) prevents any layout shift across loading, loaded, and fallback states.
    *   React Compiler-compliant state without `useEffect` reset hazards: tracks `loadedUri: string | null` and `failedUri: string | null`.
        *   `const hasValidUri = Boolean(avatarUrl && avatarUrl.trim().length > 0);`
        *   `const isFailed = !hasValidUri || failedUri === avatarUrl;`
        *   `const isLoaded = hasValidUri && !isFailed && loadedUri === avatarUrl;`
    *   When `!isFailed`, mounts `<Image testID={testID ? `${testID}-image` : undefined} source={{ uri: avatarUrl! }} contentFit="cover" cachePolicy="memory-disk" onLoad={() => setLoadedUri(avatarUrl!)} onError={() => setFailedUri(avatarUrl!)} style={[StyleSheet.absoluteFill, { opacity: isLoaded ? 1 : 0 }]} />`.
    *   Whenever `!isLoaded` (while loading, offline, or after `onError`), renders the centered deterministic initials `<Text>` (`colors.accentSoftText`) inside the circle (`testID={testID ? (isFailed ? `${testID}-fallback` : `${testID}-initials`) : undefined}`). As soon as `onLoad` fires (`isLoaded === true`), the initials `<Text>` unmounts so transparent DiceBear PNG backgrounds never show letters bleeding through.

#### 4. Expo Router Unified Tab Shell & Screens (`src/app/`)

*   **Route Naming Without `/` Collision:**
    *   `src/app/index.tsx` already occupies `/` as the transient bootstrap entry screen. Naming the Home tab **`src/app/(app)/home.tsx`** (`/home`) alongside **`src/app/(app)/profile.tsx`** (`/profile`) avoids an Expo Router duplicate-route collision on `/` while giving every authenticated tab an explicit semantic path.
*   **Root Guard Update (`src/app/_layout.tsx`):**
    *   When `status === 'Completed'` and `!inAppGroup`, `router.replace('/(app)/home')` routes newly signed-in, newly onboarded, and restored sessions directly to the `Home` tab (`AC-1`). Unauthenticated (`/(auth)/login`), recovery (`/(auth)/reset-password`), and `NeedsProfile` (`/(onboarding)/profile-setup`) guards remain strictly enforced.
*   **Unified Tab Layout (`src/app/(app)/_layout.tsx`):**
    *   Imports `{ Tabs }` from `'expo-router/js-tabs'` (the non-deprecated JS bottom-tabs export in `expo-router@58.0.33`), declares module-level `export const unstable_settings = { initialRouteName: 'home' };` (`expo-router@58.0.33` omits `initialRouteName` from `<Tabs>` JSX props), and wraps `<Tabs>` inside `<View style={{ flex: 1, backgroundColor: colors.background }}>` with `sceneStyle: { backgroundColor: colors.background }` so wide Web viewports never expose an unthemed white strip outside the centered tab bar in Dark Mode:
        *   `headerShown: false`
        *   `tabBarActiveTintColor: colors.accentText`
        *   `tabBarInactiveTintColor: colors.textMuted`
        *   Responsive `tabBarStyle`: uses `colors.surface` background and `colors.borderSubtle` border; on desktop/tablet Web viewports (`Platform.OS === 'web' && windowWidth >= 640`), constrains `maxWidth: 520`, `width: '100%'`, `alignSelf: 'center'`, `marginBottom: 12`, `borderRadius: 14`, and `borderWidth: 1` so the bottom tab bar aligns cleanly beneath the centered content card (`AC-1`).
        *   `<Tabs.Screen name="home" />`: title `"Home"`, `tabBarButtonTestID: "tab-home"`, `tabBarIcon: ({ color }) => <SymbolView name={{ ios: 'house.fill', android: 'home', web: 'home' }} tintColor={color} size={22} />` (`expo-symbols`).
        *   `<Tabs.Screen name="profile" />`: title `"Profile"`, `tabBarButtonTestID: "tab-profile"`, `tabBarIcon: ({ color }) => <SymbolView name={{ ios: 'person.crop.circle.fill', android: 'person', web: 'person' }} tintColor={color} size={22} />`.
*   **Authenticated `Home` Screen (`src/app/(app)/home.tsx` — `AC-2`):**
    *   **Welcome Header:** Displays `<UserAvatar size={56} testID="home-avatar" />`, personalized greeting (`Welcome back, <display_name>`), and signed-in email caption when available.
    *   **Account & Preferences Summary Card (`testID="home-preferences-card"`):** Displays human-readable active values for `Locale`, `Timezone`, `Units` (`Metric` / `Imperial`) from `me.profile`, plus active `Theme` (`System` / `Light` / `Dark`) and `Accent` (with a themed color swatch dot + preset label) from `useTheme()`, and a shortcut button `"Customize profile & appearance"` (`testID="home-open-profile-button"`, calling `useRouter().navigate('/(app)/profile')`).
    *   **"Workspace ready" Status Card (`testID="home-workspace-ready-card"`):** Clean informational card confirming that authentication, isolated profile preferences, and synced appearance are active and ready to host future product modules (zero fake domain items or dead buttons).
*   **Enhanced `Profile` Screen (`src/app/(app)/profile.tsx` — `AC-4`, `AC-5`):**
    *   **Avatar Studio Section:** Large `<UserAvatar size={80} testID="profile-avatar-preview" />`, a `"Regenerate"` button (`testID="profile-avatar-regenerate"`, minting a new opaque seed via `generateClientAvatarSeed()` while keeping the selected style), and a 6-chip radio group (`testID="profile-avatar-style-<slug>"`) switching styles while preserving the active seed until regenerated.
    *   **Appearance Section:**
        *   `Theme mode` 3-segment radio selector (`system`, `light`, `dark`, `testID="profile-theme-mode-<mode>"`).
        *   `Accent color` 6-swatch radio selector (`indigo`, `emerald`, `ocean`, `amber`, `rose`, `violet`, `testID="profile-accent-<color>"`) rendering each preset's accessible swatch dot and label.
        *   Selecting either control immediately invokes `previewAppearance(...)` for instant app-wide visual feedback (`AC-5`).
    *   **Account & Regional Fields + Save / Sign Out:** Retains existing `display_name`, `locale`, `timezone`, `unit_system` fields, omits unchanged optional fields on `PUT /v1/me/profile` (sending `avatar_url`, `theme_mode`, and `accent_color` whenever changed from `savedProfile`), preserves in-place `ErrorBanner` retry behavior on `422`/`503`/network failures, and retains single-device `Sign out`.

--------------------------------------------------------------------------------

## Non-Functional Requirements

*   **Security & Privacy:**
    *   **Strict URL allowlisting & server-side reconstruction:** FastAPI rejects any non-`https` scheme, non-`api.dicebear.com` authority, non-`/9.x/<approved-style>/png` path, non-empty fragment, unexpected query parameters, or malformed seed with HTTP `422` (`validation_error`), and reconstructs the stored URL string from validated tokens. PostgreSQL enforces the identical regex via `profiles_avatar_url_dicebear_check`.
    *   **Raster PNG only (zero remote SVG script surface):** Restricting DiceBear URLs strictly to `/png` prevents remote SVG script/foreignObject injection nuances across Web browsers.
    *   **Zero PII leakage to third-party media host:** Both SQL backfill seeds (salted SHA-256 hex digest) and FastAPI/client generated seeds (random 16-char hex/alphanumeric tokens) are opaque identifiers; user email addresses, `display_name` values, and raw `auth.users(id)` UUIDs must never be embedded into DiceBear URLs.
    *   **Web CSP readiness:** Pre-production Web hosting Content-Security-Policy headers (documented in [ADR-0002](../../architecture/adr/ADR-0002-session-persistence-web-client-contract.md)) must set `img-src 'self' data: https://api.dicebear.com` (keeping `script-src` and `connect-src` closed to `api.dicebear.com`).
    *   **RLS & least privilege:** All new columns remain isolated per user under `elumia_api` (`NOINHERIT NOBYPASSRLS`) and `FORCE ROW LEVEL SECURITY`.
*   **Accessibility (WCAG 2.1 AA):**
    *   Every accent preset (`indigo`, `emerald`, `ocean`, `amber`, `rose`, `violet`) achieves `>= 5.02:1` normal-text contrast on primary buttons, accent labels, active tab states, and initials badges across both Light and Dark modes.
    *   All radio groups (`unit_system`, avatar styles, `theme_mode`, `accent_color`) expose `accessibilityRole="radio"` and `accessibilityState={{ selected }}`.
*   **Performance & Offline Resilience:**
    *   Synchronous `SecureStore.getItem` / `localStorage.getItem` hydration adds `< 1 ms` on cold startup with zero extra async waterfall before first paint.
    *   `expo-image` `cachePolicy="memory-disk"` caches downloaded 128x128 PNG avatars locally so tab transitions and subsequent offline launches reuse cached bitmaps; uncached offline loads degrade instantaneously to deterministic initials with zero layout shift.
*   **Rollout & Rollback:**
    *   Additive single SQL migration under `supabase/migrations/`; verified from scratch via `pnpm exec supabase db reset`.

--------------------------------------------------------------------------------

## Risks & Mitigations

| Risk | Impact | Mitigation |
| :--- | :--- | :--- |
| **`api.dicebear.com` outage, rate limiting, or offline device** | Remote avatar PNG fails to download on native or Web. | FastAPI never calls DiceBear (zero API outage coupling); `expo-image` caches previously loaded PNGs on disk (`memory-disk`), and `UserAvatar` renders a zero-layout-shift deterministic initials fallback on `onError` or offline startup. |
| **Third-party IP/Referrer metadata on DiceBear image requests** | Browser/OS image fetches to `api.dicebear.com` expose client IP and potentially Web `Referer`. | Seeds are strictly opaque random/hashed tokens (zero PII); auth tokens are scrubbed from Web URLs (`scrubWebAuthUrlParams`) and live only in `Authorization` headers to FastAPI, never in page URLs. |
| **Expo Router duplicate `/` route collision** | Adding `(app)/index.tsx` alongside existing `src/app/index.tsx` causes both files to resolve to `/` and conflict in Expo Router. | Name the authenticated Home tab route `src/app/(app)/home.tsx` (`/home`), retain `src/app/index.tsx` (`/`) as the root bootstrap placeholder, and set `RootNavigationGuard` + `export const unstable_settings = { initialRouteName: 'home' }` in `(app)/_layout.tsx` to target `/(app)/home`. |
| **Transparent DiceBear PNG showing fallback initials underneath** | Leaving fallback initials mounted behind a transparent PNG causes letters to bleed through the illustration. | `UserAvatar` unmounts the initials `<Text>` as soon as `expo-image` fires `onLoad` for the current `avatarUrl`, displaying the PNG cleanly over `colors.accentSoftBg`. |
| **Light-theme flash on cold native startup** | Async storage reads resolve after frame 0, briefly flashing light mode for dark-mode users. | Use `expo-secure-store`'s synchronous `SecureStore.getItem('elumia.appearance.v1')` on native and `window.localStorage.getItem` on Web inside lazy `useState` initialization. |
| **Hardcoded light colors on `(auth)` / `(onboarding)` screens** | Switching `ScreenContainer` to dark surface while child screens hardcode `#0F172A` text makes labels unreadable in dark mode. | Migrate shared components and existing `(auth)` / `(onboarding)` / root layout stylesheets to `useTheme()` semantic color tokens in Wave 4a. |

--------------------------------------------------------------------------------

## Alternatives Considered

### Alternative A: Sending `{ avatar_style, avatar_seed }` on `PUT /v1/me/profile` Instead of `avatar_url`

*   **Pros:** Clients never construct DiceBear URLs directly during write requests.
*   **Cons:** Creates asymmetric read/write schemas (`avatar_url` on `GET`, `avatar_style` + `avatar_seed` on `PUT`), still requires URL building/parsing on the client for instant pre-save preview on `ProfileScreen`, and introduces throwaway API fields that conflict with future Supabase Storage `avatar_url` writes (Roadmap Item 2).
*   **Reason for Rejection:** Accepting optional `avatar_url` on `PUT /v1/me/profile`, parsing `(style, seed)` strictly against the allowlist, and **reconstructing** the canonical URL server-side achieves identical security while keeping `app.profiles`, `ProfileResponse`, and `ProfileUpsertRequest` symmetric and future-compatible.

### Alternative B: Storing Separate `avatar_style` and `avatar_seed` Columns in `app.profiles`

*   **Pros:** Avoids URL parsing when reading style/seed metadata.
*   **Cons:** Couples `app.profiles` permanently to a third-party provider's parameter model, contradicting [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) Section 3.4 (`app.profiles.avatar_url`) and complicating future migration to user-uploaded Supabase Storage avatars.
*   **Reason for Rejection:** A single canonical `avatar_url` column enforced by a PostgreSQL regex `CHECK` constraint satisfies all V1.1 requirements cleanly.

### Alternative C: Using DiceBear SVG Endpoints (`/9.x/<style>/svg`) Instead of PNG (`/png`)

*   **Pros:** Resolution-independent vector scaling.
*   **Cons:** Remote SVGs carry stricter Web security/CSP considerations, differ in rendering quirks across mobile and browser engines compared to raster bitmaps, and conflict with the approved `US-0002` PNG decision.
*   **Reason for Rejection:** `128x128` (`size=128`) raster PNGs render identically across iOS, Android, and Web via `expo-image` with negligible payload size (~3–10 KB).

### Alternative D: Adding `@react-native-async-storage/async-storage` for Local Appearance Caching

*   **Pros:** Dedicated non-encrypted key-value store on native platforms.
*   **Cons:** Requires adding a new native dependency (rebuilding native development clients) and exposes only an asynchronous read API, reintroducing a cold-start theme flash unless splash-screen gating is added.
*   **Reason for Rejection:** Already-installed `expo-secure-store` provides synchronous `getItem`/`setItem` for the tiny ~50-byte JSON cache under a separate key (`elumia.appearance.v1`) on native alongside `window.localStorage` on Web, achieving zero dependencies and zero cold-start flash.

--------------------------------------------------------------------------------

## Detailed Implementation Plan

Work is organized into five dependency-ordered sequential implementation waves (`Waves 1–5`, mapping to atomic tasks `TASK-0010` through `TASK-0015`) with zero parallel file overlaps and zero new package installations.

### Proposed Dependency Additions

**None.** All required libraries (`psycopg`, `pydantic`, `@hey-api/openapi-ts`, `expo-router`, `expo-image`, `expo-symbols`, `expo-secure-store`, `expo-status-bar`, `jest-expo`, `@testing-library/react-native`) are already installed in the workspace.

### Wave-by-Wave File Plan

#### Wave 1 — PostgreSQL `app.profiles` Avatar & Appearance Migration (`area:supabase` -> `TASK-0010`)

1.  **`supabase/migrations/20261213000001_add_profile_avatar_and_theme.sql`** (Create)
    *   **Type / Scope:** Additive SQL Database Migration (Passwordless; requires explicit human approval per `AGENTS.md` Gate 4)
    *   **Proposed Changes:**
        *   Add `avatar_url TEXT`, `theme_mode TEXT NOT NULL DEFAULT 'system'`, and `accent_color TEXT NOT NULL DEFAULT 'indigo'` to `app.profiles`.
        *   Temporarily disable `set_app_profiles_updated_at`, backfill `avatar_url` for any pre-existing rows deterministically using `https://api.dicebear.com/9.x/bottts-neutral/png?seed=<16-char-salted-sha256-hex>&size=128`, and re-enable `set_app_profiles_updated_at` so historical `updated_at` values are preserved.
        *   Enforce `ALTER TABLE app.profiles ALTER COLUMN avatar_url SET NOT NULL`.
        *   Add named constraints `profiles_avatar_url_dicebear_check`, `profiles_theme_mode_check`, and `profiles_accent_color_check`.
        *   Verify `FORCE ROW LEVEL SECURITY` and `authenticated` table privileges remain intact via `pnpm exec supabase db reset` (`apps/api` `pytest` RLS tests run in Wave 2 once `_UPSERT_PROFILE_SQL` supplies `avatar_url`).

#### Wave 2 — FastAPI Avatar Allowlist, Appearance Contract & Pytest Suite (`area:api` -> `TASK-0011`)

2.  **`apps/api/src/api/schemas/profile.py`** (Modify)
    *   **Type / Scope:** Pydantic v2 Request/Response Schemas & DiceBear `9.x` Allowlist Validator
    *   **Proposed Changes:**
        *   Define `ThemeMode`, `AccentColor`, `DiceBearStyle`, `APPROVED_DICEBEAR_STYLES` (`bottts-neutral`, `lorelei`, `pixel-art`, `thumbs`, `shapes`, `identicon`), `DEFAULT_AVATAR_STYLE = "bottts-neutral"`, `generate_avatar_seed()` (`secrets.token_hex(8)`), `build_dicebear_avatar_url(style, seed)`, and `validate_and_normalize_dicebear_url(raw_url)` (`urllib.parse.urlsplit` + `parse_qs` + canonical string reconstruction).
        *   Extend `ProfileResponse` with `avatar_url: str`, `theme_mode: ThemeMode`, and `accent_color: AccentColor`.
        *   Extend `ProfileUpsertRequest` (`extra="forbid"`) with optional `avatar_url`, `theme_mode`, and `accent_color`, adding all three to `_OPTIONAL_NON_NULL_FIELDS` so explicit `null` is rejected with `422`.
3.  **`apps/api/src/api/routers/me.py`** (Modify)
    *   **Type / Scope:** FastAPI `/v1/me` & `PUT /v1/me/profile` Endpoints
    *   **Proposed Changes:**
        *   Extend `_SELECT_PROFILE_SQL`, `_UPSERT_PROFILE_SQL`, and `_row_to_profile` with `avatar_url`, `theme_mode`, and `accent_color`.
        *   In `upsert_my_profile`, compute `insert_avatar_url = payload.avatar_url or build_dicebear_avatar_url(DEFAULT_AVATAR_STYLE, generate_avatar_seed())` for `INSERT` while passing `payload.avatar_url` to `ON CONFLICT DO UPDATE` `COALESCE(%s, app.profiles.avatar_url)`, and `COALESCE` `theme_mode` (`'system'`) and `accent_color` (`'indigo'`).
4.  **`apps/api/tests/test_me_endpoints.py`** & **`apps/api/tests/test_rls_integration.py`** (Modify)
    *   **Type / Scope:** Pytest Unit & PostgreSQL RLS Integration Suites
    *   **Proposed Changes:**
        *   Update `_StoredProfile` / `_FakeCursor` in `test_me_endpoints.py`; test default onboarding avatar/theme assignment, explicit style/seed URL canonicalization, partial updates preserving omitted `avatar_url`/`theme_mode`/`accent_color`, and `422 validation_error` rejection for `http://`, arbitrary external domains, `/svg`, `/8.x/`, unapproved styles, extra query params, malformed seeds, invalid `theme_mode`/`accent_color`, and explicit `null`.
        *   Extend `test_rls_integration.py` against live local PostgreSQL to verify: (a) persisted defaults and updates for `avatar_url`, `theme_mode`, and `accent_color`; (b) PostgreSQL `CHECK` constraint enforcement rejecting direct invalid URL/theme/accent writes; (c) deterministic SHA-256 backfill SQL expression compliance with `profiles_avatar_url_dicebear_check`; and (d) cross-user `FORCE ROW LEVEL SECURITY` isolation across all new columns.

#### Wave 3 — OpenAPI 3.1 Export & `@elumia/api-client` Codegen (`area:api-client` -> `TASK-0012`)

5.  **`packages/api-client/openapi.json`** & **`packages/api-client/src/generated/**`** (Modify — generated)
    *   **Type / Scope:** OpenAPI Contract Artifact & Generated TypeScript SDK
    *   **Proposed Changes:** Run `export_openapi.py`, `pnpm --filter @elumia/api-client run generate`, `pnpm --filter @elumia/api-client run build`, and `pnpm --filter @elumia/api-client run typecheck` (scoped to `@elumia/api-client`; `apps/mobile` `MeResponse` test fixtures are updated in Wave 4a).

#### Wave 4a — Mobile Theme Engine, Local Cache, `UserAvatar`, and Global Theming (`area:mobile` -> `TASK-0013`)

6.  **`apps/mobile/src/features/theme/tokens.ts`**, **`apps/mobile/src/features/theme/appearance-storage.ts`**, & **`apps/mobile/src/features/theme/ThemeProvider.tsx`** (Create)
    *   **Type / Scope:** WCAG AA Theme Palettes, Synchronous Platform Cache & Theme Context
    *   **Proposed Changes:** Implement verified Light/Dark + 6-accent palettes (including `onDanger`), synchronous `elumia.appearance.v1` `SecureStore.getItem`/`setItem` + `localStorage` adapter with `clearCachedAppearance()` on `Unauthenticated`, and React Compiler-compliant `ThemeProvider` (`useTheme()` backed by non-null `DEFAULT_THEME_CONTEXT_VALUE`).
7.  **`apps/mobile/src/features/profile/avatar.ts`** & **`apps/mobile/src/components/UserAvatar.tsx`** (Create)
    *   **Type / Scope:** DiceBear `9.x` Client Helpers & Resilient Avatar Component
    *   **Proposed Changes:** Implement style metadata, URL builder/parser, opaque seed generator, Unicode-safe initials extractor, and `expo-image`-backed `UserAvatar` with deterministic offline/error initials fallback and zero layout shift.
8.  **Shared Components, Root Layout Theming & Existing Auth/Onboarding Screens** (Modify — exact file list)
    *   `apps/mobile/src/components/ScreenContainer.tsx`
    *   `apps/mobile/src/components/FormField.tsx`
    *   `apps/mobile/src/components/ErrorBanner.tsx`
    *   `apps/mobile/src/app/_layout.tsx` (wrap with `ThemeProvider`, mount `<StatusBar />` and `AppearanceProfileSync`, and migrate styles to `useTheme()`, keeping `router.replace('/(app)/profile')` until `home.tsx` is created in Wave 4b so `typedRoutes` `tsc --noEmit` stays green)
    *   `apps/mobile/src/app/index.tsx`
    *   `apps/mobile/src/app/(onboarding)/profile-setup.tsx`
    *   `apps/mobile/src/app/(auth)/login.tsx`, `signup.tsx`, `verify-email.tsx`, `forgot-password.tsx`, `reset-password.tsx`, `callback.tsx`
9.  **Jest Mocks, Fixture Alignment & Foundation Unit Tests** (Modify / Create)
    *   **Modify:** `apps/mobile/jest.setup.ts` (add synchronous `getItem`/`setItem` to `expo-secure-store` mock, add `navigate` + `Tabs` to `'expo-router'` mock and mock `'expo-router/js-tabs'`, and mock `expo-image`, `expo-symbols`, and `expo-status-bar`), `apps/mobile/src/features/auth/__tests__/AuthProvider.test.tsx` and `apps/mobile/src/features/profile/__tests__/profile-flow.test.tsx` (populate new `avatar_url`, `theme_mode`, `accent_color` fields on `MeResponse` fixtures so workspace `tsc --noEmit` and existing tests, including `auth-screens.test.tsx`, stay 100% green).
    *   **Create:** `apps/mobile/src/features/theme/__tests__/ThemeProvider.test.tsx` (WCAG AA contrast assertion across all 6 presets + `onDanger` in light & dark modes, synchronous cold-start cache hydration, live preview, profile sync, and `Unauthenticated` reset) and `apps/mobile/src/features/profile/__tests__/avatar.test.tsx` (URL builder/parser, multi-word initials extraction, and `UserAvatar` image load vs. `onError` fallback rendering).

#### Wave 4b — Unified `(app)` Tab Shell, `Home` Screen, Enhanced `Profile` Screen & UI Tests (`area:mobile` -> `TASK-0014`)

10. **`apps/mobile/src/app/_layout.tsx`** & **`apps/mobile/src/app/(app)/_layout.tsx`** (Modify)
    *   **Type / Scope:** Default `Completed` Landing Guard & Authenticated Bottom Tab Navigator
    *   **Proposed Changes:** Update `RootNavigationGuard` in `src/app/_layout.tsx` to route `Completed` users to `'/(app)/home'`. In `src/app/(app)/_layout.tsx`, export `unstable_settings = { initialRouteName: 'home' }`, import `{ Tabs }` from `'expo-router/js-tabs'` wrapped in a themed `colors.background` container (`sceneStyle: { backgroundColor: colors.background }`), expose `home` (`Home`) and `profile` (`Profile`) tabs with `expo-symbols` `SymbolView` (`tintColor={color}`), and apply centered desktop Web containment (`maxWidth: 520` when `Platform.OS === 'web' && width >= 640`).
11. **`apps/mobile/src/app/(app)/home.tsx`** (Create)
    *   **Type / Scope:** Authenticated `Home` Landing Screen
    *   **Proposed Changes:** Implement personalized greeting header (`UserAvatar` + `display_name`), preferences summary card (`locale`, `timezone`, `unit_system`, active `theme_mode`, active `accent_color`) with `"Customize profile & appearance"` shortcut (`useRouter().navigate('/(app)/profile')`), and `"Workspace ready"` status card.
12. **`apps/mobile/src/app/(app)/profile.tsx`** (Modify)
    *   **Type / Scope:** Account Profile, Avatar Studio & Appearance Personalization Screen
    *   **Proposed Changes:** Add Avatar Studio (`UserAvatar` preview, 6 DiceBear style chips, `"Regenerate"` seed button) and Appearance controls (`theme_mode` 3-option radio group + `accent_color` 6-swatch radio group wired to live `previewAppearance`), persist modified fields via `PUT /v1/me/profile`, and adopt `useTheme()` styling throughout.
13. **`apps/mobile/src/features/profile/__tests__/home-shell.test.tsx`** & **`apps/mobile/src/features/profile/__tests__/profile-flow.test.tsx`** (Create / Modify)
    *   **Type / Scope:** Frontend Component & Navigation Tests (`jest-expo` + RNTL)
    *   **Proposed Changes:** Test `RootNavigationGuard` landing `Completed` users on `'/(app)/home'` while blocking `Unauthenticated` / `NeedsProfile` users, `HomeScreen` greeting/summary/shortcut/workspace-ready rendering, and `ProfileScreen` avatar style switch, seed regeneration, immediate theme/accent UI update, `PUT /v1/me/profile` payload construction, and `422`/`503` error resilience.

#### Wave 5 — EGM `README.md` Contracts & Documentation Index Sync (`area:docs` -> `TASK-0015`)

14. **Documentation & EGM Contract Alignment** (Modify — exact file list)
    *   `README.md`, `apps/README.md`, `supabase/README.md`, `apps/api/README.md`, `apps/api/src/api/README.md`, `apps/api/tests/README.md`, `packages/api-client/README.md`, `apps/mobile/README.md`, `docs/INDEX.md`
    *   **Proposed Changes:** Update verified `Interface`, `Invariants`, `Side Effects`, and `Verification` sections to reflect `app.profiles` V1.1 columns/constraints, DiceBear `9.x` allowlist, unified `(app)` `Tabs` (`home` + `profile`), `UserAvatar`, and `ThemeProvider` local cache.

### Wave Execution Sequence (For `github-task-planner`)

| Wave / Task | Scope | Area Label | Dependencies |
| :--- | :--- | :--- | :--- |
| **`TASK-0010` (Wave 1)** | Additive `app.profiles` SQL migration (`avatar_url`, `theme_mode`, `accent_color`, SHA-256 backfill, `CHECK` constraints) | `area:supabase` | Human Gate (Design + Schema Approval) |
| **`TASK-0011` (Wave 2)** | FastAPI DiceBear `9.x` allowlist/reconstructor, `/v1/me` & `PUT /v1/me/profile` appearance fields, pytest unit + RLS suite | `area:api` | `TASK-0010` |
| **`TASK-0012` (Wave 3)** | OpenAPI 3.1 export + `@elumia/api-client` codegen & `dist/` build | `area:api-client` | `TASK-0011` |
| **`TASK-0013` (Wave 4a)** | Mobile `ThemeProvider` + sync cache, `UserAvatar` + helpers, global theming across shared/auth/onboarding screens & unit tests | `area:mobile` | `TASK-0012` |
| **`TASK-0014` (Wave 4b)** | Mobile `(app)/_layout.tsx` `Tabs`, `(app)/home.tsx`, enhanced `(app)/profile.tsx` Avatar/Theme UI & RNTL tests | `area:mobile` | `TASK-0013` |
| **`TASK-0015` (Wave 5)** | EGM `README.md` contracts & `docs/INDEX.md` synchronization | `area:docs` | `TASK-0014` |

### Verification Plan

*   **Database (`supabase/`, CWD: repo root):**
    *   `pnpm exec supabase start` (if not already running) and `pnpm exec supabase db reset` — verifies clean application of both `20261202000001_create_app_profiles_and_rls.sql` and `20261213000001_add_profile_avatar_and_theme.sql` plus `seed.sql`.
*   **Backend API (`apps/api/`, CWD: `apps/api/`):**
    *   `uv run ruff check` and `uv run ruff format --check`
    *   `uv run pytest -rs` — verifies all JWKS, `/v1/me`, DiceBear `9.x` allowlist (`422`), PostgreSQL `CHECK` constraint, backfill parity, and `FORCE ROW LEVEL SECURITY` tests (reporting any skipped integration tests truthfully if local Supabase is stopped).
*   **Shared API Client (`packages/api-client/`, CWD: repo root):**
    *   `uv run --directory apps/api python scripts/export_openapi.py --check`
    *   `pnpm --filter @elumia/api-client run build` and `pnpm --filter @elumia/api-client run typecheck`
*   **Mobile & Web Client (`apps/mobile/`, CWD: repo root):**
    *   `pnpm run lint:mobile` (`npx expo lint` — runs first after adding new route files such as `(app)/home.tsx` so Expo regenerates `.expo/types/router.d.ts` for `typedRoutes`)
    *   `pnpm run typecheck:mobile` (`npx tsc --noEmit`)
    *   `pnpm --filter mobile run test` (`npx jest` — `jest-expo` + React Native Testing Library suite, including automated WCAG 2.1 AA `>= 4.5:1` contrast assertions for all 6 accent presets and `onDanger` in light and dark modes)
*   **Targeted Manual Verification (Web SPA + Android Development Build):**
    *   Verify post-login and post-onboarding default landing on `Home`, centered desktop Web bottom tab bar, shortcut navigation to `Profile`, DiceBear PNG rendering + style switch + seed regeneration, simulated offline initials fallback, live `light`/`dark`/`system` + accent switching, and zero-flash reload persistence.

## Additional Resources

*   Product vision & story: [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) (Section 3.4), [US-0002](../../requirements/user-stories/US-0002-app-shell-avatar-theme.md)
*   Prior slice & ADRs: [v1-auth-onboarding-profile.md](v1-auth-onboarding-profile.md), [ADR-0001](../../architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md), [ADR-0002](../../architecture/adr/ADR-0002-session-persistence-web-client-contract.md)
*   Governance & delivery: [AGENTS.md](../../../AGENTS.md), [apps/mobile/AGENTS.md](../../../apps/mobile/AGENTS.md), [AGENT_WORKFLOW.md](../../delivery/AGENT_WORKFLOW.md), [DEFINITION_OF_READY.md](../../delivery/DEFINITION_OF_READY.md), [DEFINITION_OF_DONE.md](../../delivery/DEFINITION_OF_DONE.md)
*   Task orchestration skills: [github-task-planner](../../../.agents/skills/github-task-planner/SKILL.md), [github-task-runner](../../../.agents/skills/github-task-runner/SKILL.md)

## Future Improvements

*   **Supabase Storage Custom Avatar Uploads (`ADR-0003` candidate):** Introduce an `avatars` Supabase Storage bucket with per-user folder RLS policies, MIME/size checks, and native/Web image picking while preserving DiceBear presets as built-in generated avatar options.
*   **Approved Product Domain Modules:** Populate the `(app)` shell with dedicated domain tabs/cards once defined and approved in a future revision of `PRODUCT_BRIEF.md`.
*   **CI Playwright E2E & Visual Contrast Regression:** Add automated browser E2E checks covering Web tab navigation, theme persistence across reloads, and OpenAPI drift checks once CI workflows are introduced.

--------------------------------------------------------------------------------

*Drafted with EGM*
