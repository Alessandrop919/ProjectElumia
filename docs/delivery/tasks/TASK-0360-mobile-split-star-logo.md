# TASK-0360: Mobile: Split-Star Logo in the Logo Component

- **ID:** `TASK-0360`
- **Tracking Issue:** `#559`
- **Parent User Story:** `N/A (direct user request)`
- **Status:** `Ready` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `none`
- **Size estimate:** `1 files / ~15 lines` (plus 1 test file)

## Technical Objective

Replace the plain star of `Logo` with the split star of DESIGN_SYSTEM.md Section 9.3. `Sign in`, onboarding, `Home`, and the startup screen use this component, so they all change with it.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [DESIGN_SYSTEM.md](../../designs/DESIGN_SYSTEM.md) Section 9.3
- **Files to create / modify:** `apps/mobile/src/ui/primitives/Logo.tsx`, plus its test `apps/mobile/src/ui/primitives/__tests__/Logo.test.tsx`
- **Files NOT to touch:** `apps/mobile/src/ui/celestial/**` (the stars of sets and records stay whole: a full star means completed), every screen that shows `Logo`, `apps/mobile/app.json`, `apps/mobile/assets/**`

## Execution Plan

1. Replace `STAR_PATH` with the two approved paths, in the current `-16 -16 32 32` frame:
   - lit side: `M0 -15Q3.37 -3.37 14.04 0Q3.37 3.37 0 15Q-4.15 0 0 -15Z`
   - shaded side: `M-3.46 7.57Q-7.29 2.13 -14.04 0Q-7.29 -2.13 -3.46 -7.57Q-4.52 0 -3.46 7.57Z`
2. Fill the lit side with `palette.ink` and the shaded side with `palette.controlBorder`. Keep the test ID `<testID>-star` on the lit side and add `<testID>-shade` on the shaded side.
3. Remove the `starPath` import and correct the comment above the old constant.
4. Update the test: both paths and both fills, in one dark and one light theme.

Props, sizes, the wordmark, and the accessible name `Elumia` do not change.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** all pass. The updated test fails if a side is missing or has the wrong color. The `Logo` section of the kit, `Sign in`, and the `Home` header (26 points) are checked by eye on Web in `umbra` and `aphelion`.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none known.
- **Rollback strategy:** revert the task commit.

## Review

- [ ] Independent review verdict: `pending`.
