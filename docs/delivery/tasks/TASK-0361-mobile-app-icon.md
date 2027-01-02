# TASK-0361: Mobile: App Icon for iOS and Android

- **ID:** `TASK-0361`
- **Tracking Issue:** `#560`
- **Parent User Story:** `N/A (direct user request)`
- **Status:** `Ready` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0360`
- **Size estimate:** `5 files / ~5 lines` (4 of them images; the unused `expo.icon` folder is deleted)

## Technical Objective

Replace the default Expo app icon with the logo of DESIGN_SYSTEM.md Section 9.3 on iOS and Android.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [DESIGN_SYSTEM.md](../../designs/DESIGN_SYSTEM.md) Sections 2.1 (`umbra` row and the sky gradient below the table) and 9.3, `apps/mobile/src/ui/primitives/Logo.tsx` (the two paths)
- **Files to create / modify:** `apps/mobile/app.json`, and in `apps/mobile/assets/images/`: `icon.png`, `android-icon-foreground.png`, `android-icon-background.png`, `android-icon-monochrome.png`
- **Files to delete:** `apps/mobile/assets/expo.icon/**`
- **Files NOT to touch:** `apps/mobile/src/**`, `favicon.png`, `splash-icon.png`, and the `expo-splash-screen` settings (`TASK-0362`)

## Execution Plan

1. Draw the images at their current pixel sizes, with the logo centered. Its height is the height of the lit side:

   | File | Size | Logo height | Content |
   | :--- | :--- | :--- | :--- |
   | `icon.png` | `1024` | 62% | `umbra` logo on the `umbra` sky gradient, opaque, square corners |
   | `android-icon-foreground.png` | `512` | 56% | `umbra` logo, transparent background |
   | `android-icon-background.png` | `512` | none | `umbra` sky gradient, opaque |
   | `android-icon-monochrome.png` | `432` | 56% | Both sides in white, transparent background |

   The monochrome image uses this shaded side, which leaves a wider gap: `M-4.04 6.78Q-7.79 1.97 -14.04 0Q-7.79 -1.97 -4.04 -6.78Q-4.89 0 -4.04 6.78Z`.
2. Render them from a temporary SVG page with a browser that is already installed, in headless mode with a transparent default background. Install nothing, and do not commit the page or a script.
3. In `app.json`, set the `adaptiveIcon` `backgroundColor` to the `umbra` `sky` value and remove the `ios` `icon` entry, so iOS uses the shared `icon.png`. Delete `assets/expo.icon/`.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`, and in `apps/mobile/` `npx --no-install expo config --type public`
- **Expected verification outcomes:** all pass, and the resolved config names only files that exist. Each image is opened and checked for size, transparency, and centering; the foreground is also checked under a circular mask of 66/108 of its width, which must not cut the logo. No automated test covers images.
- **Not verifiable here:** the icon on a device needs a new native build, and iOS needs a Mac. Report both as not checked.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** the icon changes only for users who install a new build.
- **Rollback strategy:** revert the task commit.

## Review

- [ ] Independent review verdict: `pending`.
