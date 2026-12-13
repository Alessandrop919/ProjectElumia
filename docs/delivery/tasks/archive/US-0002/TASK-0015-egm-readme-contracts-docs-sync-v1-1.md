# TASK-0015: Update EGM `README.md` Contracts and `docs/INDEX.md` for V1.1 (`US-0002`)

- **ID:** `TASK-0015`
- **Tracking Issue:** `#21`
- **Parent User Story:** [US-0002](../../../../requirements/user-stories/US-0002-app-shell-avatar-theme.md) (`#15`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `docs`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** [TASK-0014](TASK-0014-mobile-app-tabs-home-profile-personalization.md) (`#20`)

## Technical Objective

Implement Wave 5 of [v1-1-app-shell-avatar-theme.md](../../../../designs/features/v1-1-app-shell-avatar-theme.md): synchronize all affected root, intermediate (*Hay*), and leaf (*Peanuts*) EGM `README.md` contracts plus [docs/INDEX.md](../../../../INDEX.md) with the verified V1.1 implementation (`app.profiles` avatar/theme columns and `CHECK` constraints, FastAPI DiceBear `9.x` allowlist & reconstruction, regenerated `@elumia/api-client`, unified `(app)` `Tabs` shell with `Home` + `Profile`, `UserAvatar` offline fallback, and `ThemeProvider` zero-flash local cache).

## File Scope

- **Files to read before starting:**
  - [AGENTS.md](../../../../../AGENTS.md) and [apps/mobile/AGENTS.md](../../../../../apps/mobile/AGENTS.md)
  - [v1-1-app-shell-avatar-theme.md](../../../../designs/features/v1-1-app-shell-avatar-theme.md) (Wave 5 + Verification Plan)
  - [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md)
  - `README.md`, `apps/README.md`, `supabase/README.md`, `apps/api/README.md`, `apps/api/src/api/README.md`, `apps/api/tests/README.md`, `packages/api-client/README.md`, `apps/mobile/README.md`, `docs/INDEX.md`
  - Verified implementation files modified in `TASK-0010` through `TASK-0014`
- **Files to create / modify:**
  - `README.md` (modify)
  - `apps/README.md` (modify)
  - `supabase/README.md` (modify)
  - `apps/api/README.md` (modify)
  - `apps/api/src/api/README.md` (modify)
  - `apps/api/tests/README.md` (modify)
  - `packages/api-client/README.md` (modify)
  - `apps/mobile/README.md` (modify)
  - `docs/INDEX.md` (modify)
- **Files NOT to touch:**
  - Application source code, tests, manifests, or SQL migrations (`supabase/migrations/**`, `apps/api/src/**`, `apps/api/tests/**`, `packages/api-client/src/**`, `apps/mobile/src/**`), `docs/product/**`, `docs/requirements/**`, `docs/designs/**`, `docs/architecture/**`.

## Execution Plan

1. **Update Database & Backend EGM Contracts (`supabase/README.md`, `apps/api/README.md`, `apps/api/src/api/README.md`, `apps/api/tests/README.md`):**
   - Document `20261213000001_add_profile_avatar_and_theme.sql` (`avatar_url`, `theme_mode`, `accent_color`, deterministic SHA-256 backfill preserving `updated_at`, named `CHECK` constraints) in `supabase/README.md`.
   - Document `ThemeMode`, `AccentColor`, `DiceBearStyle` 6-style whitelist, `validate_and_normalize_dicebear_url` server-side URL reconstruction, automatic onboarding avatar seeding, and new unit + PostgreSQL `CHECK`/backfill/RLS integration coverage across `apps/api/**/README.md`.
2. **Update Shared Client & Mobile EGM Contracts (`packages/api-client/README.md`, `apps/mobile/README.md`, `apps/README.md`, `README.md`):**
   - Update `packages/api-client/README.md` for the V1.1 `ProfileResponse` / `ProfileUpsertRequest` fields.
   - Update `apps/mobile/README.md` for `src/features/theme/` (`tokens.ts`, `appearance-storage.ts`, `ThemeProvider.tsx`), `src/features/profile/avatar.ts`, `src/components/UserAvatar.tsx`, `(app)/_layout.tsx` (`expo-router/js-tabs` `Tabs`), `(app)/home.tsx`, enhanced `(app)/profile.tsx`, and the new Jest test suites (`ThemeProvider.test.tsx`, `avatar.test.tsx`, `home-shell.test.tsx`).
   - Update root `README.md` and `apps/README.md` blueprints to reflect delivered V1.1 scope (removing `avatar_url` from deferred V1 exclusions while keeping binary avatar uploads & Supabase Storage explicitly deferred).
3. **Synchronize `docs/INDEX.md` & run cross-workspace verification checks:**
   - Ensure `docs/INDEX.md` responsibility summaries and task status entries accurately reflect the V1.1 artifacts, and verify zero broken Markdown links or regressions across backend, API client, and mobile checks.

## Verification and Test Plan

- **Commands to run (from repository root):**
  - `uv run --directory apps/api ruff check`
  - `uv run --directory apps/api pytest -rs`
  - `uv run --directory apps/api python scripts/export_openapi.py --check`
  - `pnpm --filter @elumia/api-client run typecheck`
  - `pnpm run lint:mobile`
  - `pnpm run typecheck:mobile`
  - `pnpm --filter mobile run test`
- **Expected verification outcomes:**
  - Every EGM `README.md` contract accurately reflects actual verified code (`Interface`, `Invariants`, `Side Effects`, `Verification`) in **English** with zero unimplemented/speculative claims and zero broken relative links.
  - All backend, API client, and mobile test/lint/typecheck gates remain green.

## Security and Data Impact

- **Data / Auth / Storage:** `none` (documentation and EGM contract alignment only; documents Web CSP `img-src 'self' data: https://api.dicebear.com` pre-production requirement and DiceBear allowlist invariants).
- **Dependencies introduced:** `none`.

## Risks and Rollback

- **Known risks:** Stale V1 statements (e.g., claiming `avatar_url` is not present on `app.profiles` or that `(app)/_layout.tsx` renders `<Stack>` routing directly to `/(app)/profile`) left behind in root or package `README.md` files; audit every touched `README.md` line-by-line against actual code.
- **Rollback strategy:** `git checkout -- README.md apps/README.md supabase/README.md apps/api/README.md apps/api/src/api/README.md apps/api/tests/README.md packages/api-client/README.md apps/mobile/README.md docs/INDEX.md`.

## Operational Checklist (DoR / DoD)

- `[x]` Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start.
- `[x]` Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion (pending final Human Gate: commit / push / PR).
- `[x]` Independent review completed: `APPROVED` (2026-12-13, isolated Standard-tier `flash` reviewer; 0 blocking findings; all 9 EGM/index docs verified against actual code, 0 broken relative Markdown links, and all 7 cross-workspace checks passing).
- `[x]` Explicit human approval obtained where required by [AGENTS.md](../../../../../AGENTS.md) (`2026-12-13`).
