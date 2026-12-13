# TASK-0021: Sync EGM `README.md` Contracts and `docs/INDEX.md` for `US-0003`

- **ID:** `TASK-0021`
- **Tracking Issue:** `#30`
- **Parent User Story:** `US-0003` (`#24`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `docs`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `TASK-0020`

## Technical Objective

Synchronize all affected EGM `README.md` contracts (`supabase`, `apps/api`, `apps/api/src/api`, `packages/api-client`, `apps/mobile`, root `README.md`) and `docs/INDEX.md` so every documented interface, invariant, and verification command accurately reflects the delivered `US-0003` Design System and Space Theme contract.

## File Scope

- **Files to read before starting:** `AGENTS.md`, `README.md`, `supabase/README.md`, `apps/api/README.md`, `apps/api/src/api/README.md`, `packages/api-client/README.md`, `apps/mobile/README.md`, `docs/INDEX.md`, `docs/requirements/user-stories/US-0003-design-system-alignment-space-themes.md`
- **Files to create / modify:**
  - Modify `supabase/README.md`
  - Modify `apps/api/README.md` and `apps/api/src/api/README.md`
  - Modify `packages/api-client/README.md`
  - Modify `apps/mobile/README.md`
  - Modify `README.md`
  - Modify `docs/INDEX.md` (status updates)
- **Files NOT to touch:** `docs/product/PRODUCT_BRIEF.md`, `docs/designs/DESIGN_SYSTEM.md`, `docs/architecture/adr/**`, source code in `apps/**`, `packages/**`, `supabase/migrations/**`

## Execution Plan

1. Update `supabase/README.md`, `apps/api/README.md`, `apps/api/src/api/README.md`, and `packages/api-client/README.md` to document `dark_theme` (`umbra` default) and `light_theme` (`aphelion` default) replacing `accent_color`.
2. Update `apps/mobile/README.md` and root `README.md` to document `react-native-svg`, local `IBM Plex Sans` + `JetBrains Mono` fonts via `expo-font`, the 10 Space Themes (`elumia.appearance.v2`), `ElumiaLogo`, Core UI primitives, and the Precision Dock tab shell.
3. Update `docs/INDEX.md` statuses as appropriate and verify all Markdown links resolve cleanly.

## Verification and Test Plan

- **Commands to run:** `git status -sb` and link/consistency inspection across modified `README.md` files and `docs/INDEX.md`.
- **Expected verification outcomes:** Every modified `README.md` contract accurately matches verified repository code with zero broken relative links and zero leftover references to `accent_color` as an active contract (`US-0003` AC-6).

## Security and Data Impact

- **Data / Auth / Storage:** `none` (documentation only).
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Drift between code and EGM contracts if updated before `TASK-0020` completes.
- **Rollback strategy:** `git checkout -- README.md supabase/README.md apps/api/README.md apps/api/src/api/README.md packages/api-client/README.md apps/mobile/README.md docs/INDEX.md` prior to commit.

## Operational Checklist (DoR / DoD)

- `[x]` Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start.
- `[x]` Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- `[x]` Independent review completed: `PASS` (isolated Standard/`flash` review; zero blocking findings).
- `[x]` Explicit human approval obtained where required by [AGENTS.md](../../../../../AGENTS.md).
