# US-0003: Elumia Design System Alignment & Space Theme Contract Evolution

> **Note (Partially Superseded):** The Observatory palettes, fonts, components, and dock are replaced by First Light ([US-0029](US-0029-first-light-foundations.md) to [US-0036](US-0036-first-light-cleanup.md)). The ten theme IDs, their defaults, and the saved appearance are unchanged.

- **ID:** `US-0003`
- **Tracking Issue:** `#24`
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Priority:** `High`
- **Impacted Areas:** `supabase, api, api-client, mobile, docs`
- **Origin / Product Vision:** [docs/product/PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) — Section 3.4 (*Post-Login Application Shell, Generated Avatar, and Theme Personalization*, evolved per approved [DESIGN_SYSTEM.md](../../designs/DESIGN_SYSTEM.md))
- **Related Designs / ADRs:** [DESIGN_SYSTEM.md](../../designs/DESIGN_SYSTEM.md) (`Approved`), [v1-1-app-shell-avatar-theme.md](../../designs/features/v1-1-app-shell-avatar-theme.md) (`Approved`), [ADR-0001](../../architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md) (`Accepted`), [ADR-0002](../../architecture/adr/ADR-0002-session-persistence-web-client-contract.md) (`Accepted`)

## Statement

**As an** authenticated or signing-in ProjectElumia user on iOS, Android, or Web
**I want** the application interface, brand mark, typography, and cross-device synced appearance settings to follow the approved Elumia Observatory Design System with 5 Dark Space Themes (`umbra` default) and 5 Light Space Themes (`aphelion` default)
**So that** Elumia delivers a cohesive, high-precision visual identity across all existing screens and devices without color-named theme presets or cold-start theme flashes

## Context

`US-0002` delivered the V1.1 post-login shell (`Home` and `Profile`), DiceBear avatar personalization, and synced appearance preferences modeled as `theme_mode` (`system | light | dark`) plus 6 color-named `accent_color` presets (`indigo`, `emerald`, `ocean`, `amber`, `rose`, `violet`).

Following approval of the canonical [Frontend Design System & Space Theme Specification](../../designs/DESIGN_SYSTEM.md), ProjectElumia replaces color-named accent presets with 10 complete astronomical themes—5 Dark Observatory palettes (`umbra` default, `betelgeuse`, `cassiopeia`, `europa`, `kepler`) and 5 Daylight Ephemeris palettes (`aphelion` default, `solstice`, `lyra`, `aurora`, `ares`)—alongside the signature `brandAmber` accent, the 4-point diffraction star SVG logo + `Elumia` wordmark, `IBM Plex Sans` + `JetBrains Mono` (`tabular-nums`) typography, and the approved Core UI component patterns across all existing screens.

To keep `theme_mode = "system"` seamless across OS light/dark transitions and synced across devices, the profile contract evolves from `{ theme_mode, accent_color }` to `{ theme_mode, dark_theme, light_theme }` across PostgreSQL (`app.profiles`), FastAPI (`/v1/me` and `PUT /v1/me/profile`), `@elumia/api-client`, and `apps/mobile/` (`elumia.appearance.v2`).

## Acceptance Criteria

Every criterion must be objectively verifiable through automated tests or inspection:

1. **AC-1 (Database Space Theme Schema Evolution & RLS):** Given `app.profiles` in PostgreSQL, when the new migration is applied, then:
   - `app.profiles` exposes `dark_theme TEXT NOT NULL DEFAULT 'umbra'` with `CHECK (dark_theme IN ('umbra', 'betelgeuse', 'cassiopeia', 'europa', 'kepler'))` and `light_theme TEXT NOT NULL DEFAULT 'aphelion'` with `CHECK (light_theme IN ('aphelion', 'solstice', 'lyra', 'aurora', 'ares'))`;
   - obsolete `accent_color` column and `profiles_accent_color_check` constraint are removed, while `theme_mode` (`'system' | 'light' | 'dark'`), `elumia_api` (`NOINHERIT NOBYPASSRLS`), and `FORCE ROW LEVEL SECURITY` remain intact with zero cross-user read/write exposure.
2. **AC-2 (FastAPI & OpenAPI Contract Fidelity):** Given `GET /v1/me` and `PUT /v1/me/profile`, when verified by `pytest` and OpenAPI codegen, then:
   - `ProfileResponse` and `ProfileUpsertRequest` expose `dark_theme` and `light_theme` (instead of `accent_color`), defaulting on `INSERT` to `theme_mode = "system"`, `dark_theme = "umbra"`, `light_theme = "aphelion"`;
   - explicit `null` or values outside the 5 Dark / 5 Light allowlists are rejected with HTTP `422` (`error.code = "validation_error"`), and `extra="forbid"` rejects unknown fields (including legacy `accent_color`);
   - `@elumia/api-client` is regenerated from FastAPI's OpenAPI 3.1 export and built into `dist/` with zero manual DTO duplication.
3. **AC-3 (Mobile Space Theme Engine, Local Fonts & Zero-Flash Cache):** Given `apps/mobile/` on iOS, Android, or Web, when the app initializes or changes appearance, then:
   - all 10 palettes in `apps/mobile/src/features/theme/tokens.ts` match [DESIGN_SYSTEM.md](../../designs/DESIGN_SYSTEM.md) hex and derived opacity tokens verbatim (`umbra` default dark, `aphelion` default light, signature `brandAmber`);
   - `IBM Plex Sans` (`400/500/600`) and `JetBrains Mono` (`400/500/600`) load from local `.ttf` files in `apps/mobile/assets/fonts/` via `expo-font` (holding splash screen until ready);
   - `ThemeProvider` and `appearance-storage.ts` (`elumia.appearance.v2`) synchronously hydrate and persist `{ themeMode, darkTheme, lightTheme }`, automatically resolving `darkTheme` when `resolvedScheme === 'dark'` and `lightTheme` when `resolvedScheme === 'light'`, and clearing the cache on sign-out.
4. **AC-4 (Elumia Brand Mark & Approved Core UI Components):** Given `apps/mobile/src/components/`, when rendered across light and dark space themes, then:
   - `ElumiaLogo` renders the 4-point diffraction star SVG (`viewBox="0 0 64 64"`, `react-native-svg`) in active `brandAmber` with the `Elumia` wordmark in `JetBrains Mono 600`;
   - Core UI primitives conform to [DESIGN_SYSTEM.md](../../designs/DESIGN_SYSTEM.md): `Button` (Group A Instrument Wireframe + Group C Terminal Command), `TelemetryTag` (Style A Bracketed Syntax), `ObservatoryCard` (Hybrid B+A with technical header bar, `recessed` body, `1px hairline` border, and `brandAmber` `+` corner marks), `SegmentedControl` (Style A Engineering Grid), `FormField` (Style B Terminal Underline with `brandAmber` `>` prompt + optional Style A boxed variant), and `ScreenContainer` (dot-matrix `20×20` canvas on `void`).
5. **AC-5 (Screen Alignment, Precision Dock & Space Theme Selector):** Given all existing screens in `apps/mobile/src/app/`, when verified by RNTL/Jest tests, then:
   - `(app)/_layout.tsx` implements the Style A Precision Dock (`56px` height, `1px` segmented cells on `surface`, `2px` `brandAmber` top-edge active indicator + `brandAmberTint` active cell) strictly for the 2 approved tabs (`Home`, `Profile`) without inventing domain tabs;
   - `(app)/home.tsx` renders `ElumiaLogo`, personalized greeting with `UserAvatar`, `ObservatoryCard` account/theme summary (`theme_mode`, `dark_theme`, `light_theme`), Group A primary button, and workspace status card with `TelemetryTag`;
   - `(app)/profile.tsx` provides live-preview Space Theme selection (`theme_mode` segmented control + 5 Dark Observatory themes + 5 Daylight Ephemeris themes) alongside DiceBear Avatar Studio and saves cleanly via `PUT /v1/me/profile`;
   - `(auth)/*`, `(onboarding)/profile-setup`, and bootstrap loading views are visually aligned to the Design System with zero `US-0001`/`US-0002` functional regressions.
6. **AC-6 (EGM Contracts & Verification):** Given all modified workspaces, when verification runs, then `uv run pytest`, `uv run ruff check`, `pnpm --filter @elumia/api-client run build`, `npx tsc --noEmit`, `npx expo lint`, and `npx jest` pass, and all affected EGM `README.md` contracts and [docs/INDEX.md](../../INDEX.md) accurately reflect the implemented state.

## Out of Scope

- Future data-visualization components without approved domain data (Constellation Workout Map, Orbital Goal Rings, Astronomical Telemetry Charts from `DESIGN_SYSTEM.md` Sections 5.6–5.8).
- Additional navigation tabs, domain entities, or fake product data on `Home` or in PostgreSQL.
- Manual avatar binary uploads, Supabase Storage buckets, or external font CDN/npm packages (`@expo-google-fonts/*` are excluded in favor of local `.ttf` files loaded via `expo-font`).
- EAS configuration (`eas.json`) or manual edits to generated `ios/` / `android/` directories.
- Redis, dedicated asynchronous workers, and microservices (excluded per [AGENTS.md](../../../AGENTS.md)).

## Dependencies and Constraints

- **Story / ADR dependencies:**
  - Builds on `US-0001` (PR #14), `US-0002` (PR #22), [DESIGN_SYSTEM.md](../../designs/DESIGN_SYSTEM.md) (PR #23, `Approved`), [ADR-0001](../../architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md) (`Accepted`), and [ADR-0002](../../architecture/adr/ADR-0002-session-persistence-web-client-contract.md) (`Accepted`).
  - Explicit human approvals granted on `2026-12-13` for: (1) full-stack `app.profiles` schema evolution (`dark_theme` + `light_theme` replacing `accent_color`), (2) `react-native-svg` installation via `npx expo install react-native-svg`, and (3) local `.ttf` fonts in `apps/mobile/assets/fonts/` via `expo-font`.
- **Technical and security constraints:**
  - Must comply with [AGENTS.md](../../../AGENTS.md) and [apps/mobile/AGENTS.md](../../../apps/mobile/AGENTS.md) (consult Expo SDK 58 docs before wiring `react-native-svg` / `expo-font`; never introduce ad-hoc hex colors or color-named themes outside `DESIGN_SYSTEM.md`).
  - Preserve `FORCE ROW LEVEL SECURITY`, `elumia_api` (`NOINHERIT NOBYPASSRLS`), `extra="forbid"`, and strict DiceBear `9.x` URL allowlisting.

## Derived Tasks

- [x] `#25` — [TASK-0016: Replace `accent_color` with `dark_theme` and `light_theme` in `app.profiles`](../../delivery/tasks/archive/US-0003/TASK-0016-supabase-space-theme-columns-migration.md)
- [x] `#26` — [TASK-0017: Update FastAPI Profile Contract (`dark_theme`, `light_theme`) and Pytest/RLS Tests](../../delivery/tasks/archive/US-0003/TASK-0017-api-space-theme-contract-tests.md)
- [x] `#27` — [TASK-0018: Export Updated OpenAPI 3.1 Schema and Regenerate `@elumia/api-client`](../../delivery/tasks/archive/US-0003/TASK-0018-api-client-space-theme-codegen-build.md)
- [x] `#28` — [TASK-0019: Mobile Space Theme Engine, Local Fonts, `react-native-svg`, and Core UI Primitives](../../delivery/tasks/archive/US-0003/TASK-0019-mobile-design-system-foundation-components.md)
- [x] `#29` — [TASK-0020: Align `(app)` Precision Dock, `Home`, `Profile` Space Theme Selector, and Auth/Onboarding Screens](../../delivery/tasks/archive/US-0003/TASK-0020-mobile-screens-precision-dock-alignment.md)
- [x] `#30` — [TASK-0021: Sync EGM `README.md` Contracts and `docs/INDEX.md` for `US-0003`](../../delivery/tasks/archive/US-0003/TASK-0021-egm-readme-contracts-docs-sync-us-0003.md)

## Definition of Ready Checklist

Before transitioning to `Ready`, verify every item in [DEFINITION_OF_READY.md](../../delivery/DEFINITION_OF_READY.md):

- [x] Requirement approved by the user (grounded in [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) Section 3.4 and [DESIGN_SYSTEM.md](../../designs/DESIGN_SYSTEM.md)) with no blocking ambiguities.
- [x] Testable acceptance criteria and explicit *Out of Scope* defined.
- [x] Dependencies, API/data contracts, and security controls clarified (schema evolution and `react-native-svg` approved on `2026-12-13`).
