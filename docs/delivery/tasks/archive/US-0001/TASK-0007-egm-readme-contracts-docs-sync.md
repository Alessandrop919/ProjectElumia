# TASK-0007: EGM `README.md` Contracts, Mobile Test Governance Note, and `docs/INDEX.md` Final Alignment

- **ID:** `TASK-0007`
- **Tracking Issue:** `#10`
- **Parent User Story:** [US-0001](../../../../requirements/user-stories/US-0001-auth-onboarding-profile.md) (`#3`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `docs`
- **Assigned Role:** `Architecture / Design Author`
- **Dependencies:** [TASK-0006](TASK-0006-mobile-auth-onboarding-profile-ui.md) (`#9`), [ADR-0001](../../../../architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md) & [ADR-0002](../../../../architecture/adr/ADR-0002-session-persistence-web-client-contract.md) (`Accepted`)

## Technical Objective

Implement Wave 5 of [v1-auth-onboarding-profile.md](../../../../designs/features/v1-auth-onboarding-profile.md): author new verified EGM (*Peanuts*) `README.md` contracts for `supabase/` and `packages/api-client/`, update existing root and area `README.md` contracts (`README.md`, `apps/README.md`, `apps/api/README.md`, `apps/api/src/README.md`, `apps/api/src/api/README.md`, `apps/api/tests/README.md`, `apps/mobile/README.md`) to reflect actual verified V1 code (`Interface`, `Invariants`, `Side Effects`, `Verification`), update the unit-test runner guidance in `apps/mobile/AGENTS.md` now that `jest-expo` is configured, and register the new `README.md` contracts and removal of the temporary mobile starter exclusion in `docs/INDEX.md`.

## File Scope

- **Files to read before starting:**
  - [AGENTS.md](../../../../../AGENTS.md) and [apps/mobile/AGENTS.md](../../../../../apps/mobile/AGENTS.md)
  - [docs/INDEX.md](../../../../INDEX.md)
  - [v1-auth-onboarding-profile.md](../../../../designs/features/v1-auth-onboarding-profile.md) (Wave 5 item 25 & Verification Plan)
  - `README.md`, `apps/README.md`, `apps/api/README.md`, `apps/api/src/README.md`, `apps/api/src/api/README.md`, `apps/api/tests/README.md`, `apps/mobile/README.md`
  - Implemented source files across `supabase/`, `apps/api/`, `packages/api-client/`, and `apps/mobile/` to ensure 100% doc-to-code truthfulness (zero hallucinated symbols or outdated starter descriptions).
- **Files to create / modify:**
  - **Create:**
    - `supabase/README.md`
    - `packages/api-client/README.md`
  - **Modify:**
    - `README.md`
    - `apps/README.md`
    - `apps/api/README.md`
    - `apps/api/src/README.md`
    - `apps/api/src/api/README.md`
    - `apps/api/tests/README.md`
    - `apps/mobile/README.md`
    - `apps/mobile/AGENTS.md`
    - `docs/INDEX.md`
- **Files NOT to touch:**
  - Application runtime code, SQL migrations, tests, manifests, or approved specifications in `docs/product/`, `docs/requirements/`, `docs/designs/`, and `docs/architecture/`.

## Execution Plan

1. **Create `supabase/README.md` and `packages/api-client/README.md`:**
   - Author concise English EGM *Peanuts* contracts (`Overview`, `Interface`, `Invariants`, `Side Effects`, `Verification`) grounded strictly in the implemented files (`supabase/config.jsonc`, `supabase/migrations/20261202000001_create_app_profiles_and_rls.sql`, `supabase/seed.sql`, `packages/api-client/package.json`, `openapi.json`, `src/index.ts`, `dist/` build prerequisite).
2. **Update Existing EGM `README.md` Contracts:**
   - Update `README.md` (Root *Hay* Blueprint): reflect `PRODUCT_BRIEF.md` V1 foundation status, `@elumia/api-client`, `supabase` `app.profiles` + RLS migration, `apps/api` `/v1/me` + JWKS + `psycopg_pool`, `apps/mobile` V1 screens + `jest-expo` verification, and remove the obsolete "product vision has not been defined yet / mobile unit test runner not configured yet" notes (retaining `supabase/tests/` `pgTAP` deferral truthfully).
   - Update `apps/README.md`, `apps/api/README.md`, `apps/api/src/README.md`, `apps/api/src/api/README.md`, `apps/api/tests/README.md`, and `apps/mobile/README.md` so every `Interface`, `Invariants`, `Side Effects`, and `Verification` section accurately matches the implemented V1 symbols, dependencies, side effects, and test commands.
3. **Update `apps/mobile/AGENTS.md`:**
   - Update the `## Commands` section to include `pnpm --filter mobile run test` / `npx jest` alongside `npx tsc --noEmit` and `npx expo lint`, replacing the outdated statement that no unit test runner is configured while preserving the ban on unapproved `expo-doctor` / `eas-cli` auto-downloads.
4. **Update `docs/INDEX.md`:**
   - Register `supabase/README.md` and `packages/api-client/README.md` in `## Active Documents`, update contract descriptions (`FastAPI Package Contract`, `API Test Suite Contract`, `Mobile Client Contract`), and remove/update `## Temporary EGM Bootstrap Exclusions` now that the `create-expo-app` demo starter has been replaced by V1 product code.
5. **Run Full Cross-Workspace Regression & Link Verification:**
   - Verify all relative Markdown links across touched `README.md` files, `apps/mobile/AGENTS.md`, and `docs/INDEX.md`, and re-run backend, API-client, and mobile verification commands to confirm zero regressions.

## Verification and Test Plan

- **Commands to run:**
  - From `apps/api/`: `uv run ruff check && uv run pytest -rs`
  - From repository root: `pnpm --filter @elumia/api-client run typecheck`, `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
  - Markdown link resolution check across all created/modified `.md` files
- **Expected verification outcomes:**
  - Every `README.md` contract and `docs/INDEX.md` entry matches actual repository files with zero broken links and zero drift; all automated test, lint, and typecheck suites pass.

## Security and Data Impact

- **Data / Auth / Storage:** `none` (documentation and contract alignment only; ensure no local secrets or tokens appear in documentation examples).
- **Dependencies introduced:** `none`.

## Risks and Rollback

- **Known risks:** Accidentally describing deferred items (`avatar_url`, `pgTAP`, Playwright) as implemented violates [AGENTS.md](../../../../../AGENTS.md) Documentation Rules; verify every cited file and symbol exists on disk.
- **Rollback strategy:** `git checkout -- README.md apps/ docs/INDEX.md` and remove `supabase/README.md` and `packages/api-client/README.md`.

## Operational Checklist (DoR / DoD)

- `[x]` Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start.
- `[x]` Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- `[x]` Independent review completed: `PASS` (zero blocking findings; 1 non-blocking note on updating `docs/INDEX.md` task statuses to `In Review`, addressed during closure sync).
- `[x]` Explicit human approval obtained where required by [AGENTS.md](../../../../../AGENTS.md).
