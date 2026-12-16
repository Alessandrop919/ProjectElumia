# TASK-0029: Per-Exercise Movement Illustrations for the Standard Catalog

<!-- Relative links in this file are authored for docs/delivery/tasks/ -->

- **ID:** `TASK-0029`
- **Tracking Issue:** `pending`
- **Parent User Story:** `US-0004` (`#34`)
- **Status:** `Draft` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `TASK-0026`

## Technical Objective

Replace the single shared placeholder with one single-frame Observatory movement illustration per standard exercise `slug` (45 assets), as described in Section 4.2 of [us-0004-workouts-core.md](../../designs/features/us-0004-workouts-core.md). Custom exercises keep the SVG fallback.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, `apps/mobile/src/features/workouts/exercise-artwork.ts`, `docs/designs/DESIGN_SYSTEM.md`
- **Files to create / modify:** `apps/mobile/assets/exercises/<slug>.png` (or `.webp`), `apps/mobile/src/features/workouts/exercise-artwork.ts`, its tests
- **Files NOT to touch:** `apps/api/**`, `packages/api-client/**`, `supabase/**`

## Execution Plan

1. Agree with the user on the illustration source and license.
2. Add the 45 assets and map each `slug` to its file.
3. Remove the placeholder and its `shortcut:` comment.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** every standard `slug` resolves to its own asset; custom exercises still render the SVG fallback.

## Security and Data Impact

- **Data / Auth / Storage:** `none`
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** asset licensing and app bundle size.
- **Rollback strategy:** revert the task commit, restoring the placeholder.

## Operational Checklist (DoR / DoD)

- [ ] Satisfies [DEFINITION_OF_READY.md](../DEFINITION_OF_READY.md) prior to start (illustration source not yet chosen).
- [ ] Satisfies [DEFINITION_OF_DONE.md](../DEFINITION_OF_DONE.md) upon completion.
- [ ] Independent review verdict: `pending`.
