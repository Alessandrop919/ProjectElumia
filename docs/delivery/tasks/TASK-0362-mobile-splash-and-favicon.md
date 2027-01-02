# TASK-0362: Mobile: Splash Screen and Favicon

- **ID:** `TASK-0362`
- **Tracking Issue:** `#561`
- **Parent User Story:** `N/A (direct user request)`
- **Status:** `Ready` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0361`
- **Size estimate:** `4 files / ~8 lines` (3 of them images)

## Technical Objective

Replace the default Expo splash screen and favicon with the logo of DESIGN_SYSTEM.md Section 9.3, so the splash screen leads into the startup screen of the app in the same colors.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [DESIGN_SYSTEM.md](../../designs/DESIGN_SYSTEM.md) Sections 2.1 (`umbra` and `aphelion` rows) and 9.3, `apps/mobile/src/ui/primitives/Logo.tsx` (the two paths), `apps/mobile/node_modules/expo-splash-screen/plugin/build/types.d.ts` (`dark` option)
- **Files to create / modify:** `apps/mobile/app.json`, and in `apps/mobile/assets/images/`: `splash-icon.png`, `splash-icon-dark.png` (new), `favicon.png`
- **Files NOT to touch:** `apps/mobile/src/**`, the app icon images and settings (`TASK-0361`)

## Execution Plan

1. Draw the images with the logo centered. Its height is the height of the lit side:

   | File | Size | Logo height | Content |
   | :--- | :--- | :--- | :--- |
   | `splash-icon.png` | `512` | 94% | `aphelion` logo, transparent background |
   | `splash-icon-dark.png` | `512` | 94% | `umbra` logo, transparent background |
   | `favicon.png` | `48` | 80% | `umbra` logo on the solid `umbra` `sky`, opaque |

2. Render them from a temporary SVG page with a browser that is already installed, in headless mode with a transparent default background. Install nothing, and do not commit the page or a script.
3. In the `expo-splash-screen` settings of `app.json`, set `backgroundColor` to the `aphelion` `sky` value, and add `dark` with the `umbra` `sky` value and `splash-icon-dark.png`. Keep `imageWidth` at `76`.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`, and in `apps/mobile/` `npx --no-install expo config --type public`
- **Expected verification outcomes:** all pass, and the resolved config names only files that exist. Each image is opened and checked for size, transparency, and centering, and the favicon is checked in a browser tab on Web. No automated test covers images.
- **Not verifiable here:** the splash screen needs a new native build, and iOS needs a Mac. Report both as not checked.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** the splash screen follows the system mode, not the mode chosen in the app, because it shows before the app starts.
- **Rollback strategy:** revert the task commit.

## Review

- [ ] Independent review verdict: `pending`.
