# TASK-0161: Mobile: Development-only kit screen

- **ID:** `TASK-0161`
- **Tracking Issue:** `#257`
- **Parent User Story:** `US-0029` (`#249`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0159`
- **Size estimate:** `2 files / ~150 lines`
- **Planned PR:** 2/7, into `feat/frontend-overhaul`

## Technical Objective

Development-only kit screen. Values and behavior are those of DESIGN_SYSTEM.md Section 12.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [DESIGN_SYSTEM.md](../../../../designs/DESIGN_SYSTEM.md) Section 12, `apps/mobile/src/app/_layout.tsx` (navigation guard, read only)
- **Files to create / modify:** `apps/mobile/src/app/(auth)/kit.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx`, plus one test file beside the code (`__tests__/`)
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/tokens.ts`, and every screen

## Execution Plan

1. Add the route, which redirects to login when `__DEV__` is false.
2. Build a screen with a theme picker for the ten themes and an ordered list of sections.
3. Show the tokens and the type roles as the first sections.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Not reachable in a production build.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** a development route in a production bundle; the redirect is tested.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS`, no findings.
- Visual check: Expo web at 390x844 and 1280x800, `umbra` and `aphelion`, next to the preview.
