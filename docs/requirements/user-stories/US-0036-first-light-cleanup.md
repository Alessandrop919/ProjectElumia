# US-0036: First Light Cleanup and Release to `main`

- **ID:** `US-0036`
- **Tracking Issue:** `#431`
- **Status:** `In Review`
- **Priority:** `High`
- **Impacted Areas:** `mobile, docs`
- **Origin / Product Vision:** [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) Section 1 (First Light Redesign) and Section 3.4
- **Related Designs / ADRs:** [DESIGN_SYSTEM.md](../../designs/DESIGN_SYSTEM.md) Sections 2, 4, 9.1, 12

## Statement

**As a** user of Elumia
**I want** the app to carry only the First Light design system, and the finished redesign to reach `main`
**So that** the app does not load fonts it never shows, and the next work starts from one visual system

## Context

After `US-0035` no screen uses the old look and `src/components` no longer exists. What is left of the old system, measured on `16f463a` (the head of the last `US-0035` PR, #430):

| Leftover | Where | Used by |
| :--- | :--- | :--- |
| Old colors: `BasePaletteTokens`, `ThemeColors`, the ten old palettes, `resolveThemeColors`, `getSpaceThemeMeta` | `features/theme/tokens.ts` | Only `useTheme().colors` |
| `useTheme().colors` | `features/theme/ThemeProvider.tsx` | Only `colors.void`, twice, in `app/(app)/_layout.tsx` |
| Old type styles: `TYPOGRAPHY`, `TABULAR_NUMS` | `features/theme/tokens.ts` | Only a test |
| `FONT_FAMILIES` and six `.ttf` files (IBM Plex Sans, JetBrains Mono), about `1.4` MB | `features/theme/tokens.ts`, `assets/fonts/` | Only the loading list in `app/_layout.tsx` |
| Old names in rules and contracts | `apps/mobile/AGENTS.md`, three `README.md` files, `DESIGN_SYSTEM.md`, two feature designs | - |

`features/theme/tokens.ts` does not go away. Fourteen source and test files take the theme IDs, names, modes, defaults, and guards from it, and those stay.

## Acceptance Criteria

1. **AC-1 (Fonts):** The app loads exactly the four Geologica files. The six old font files and every reference to them are gone from `apps/mobile`. The splash screen still waits for the fonts, and still goes away if loading fails.
2. **AC-2 (Colors):** `useTheme()` exposes no `colors`. `tokens.ts` contains no color, font, or type style: only theme IDs, scheme, name, reference, modes, defaults, guards, and `resolveActiveThemeId`.
3. **AC-3 (App background):** The background behind the tabs is `palette.sky` of the active theme, as in the four stacks inside them. No old color shows while a tab opens or changes, in a dark and in a light theme.
4. **AC-4 (Themes unchanged):** The ten theme IDs, names, defaults, `elumia.appearance.v2`, and the sync with the profile work as today. A saved theme survives the update.
5. **AC-5 (Theme description):** The description a screen reader gives for each theme tile is the reference of `DESIGN_SYSTEM.md` Section 2, not the text written for the old palettes.
6. **AC-6 (Rules and contracts):** `apps/mobile/AGENTS.md` describes one design system and does not mention `src/components`, unmigrated screens, old tokens, or old fonts. `DESIGN_SYSTEM.md`, `PRODUCT_BRIEF.md`, the `README.md` files, and the older designs and story that describe the old look are brought up to date.
7. **AC-7 (Regression):** Routes, `testID` values, and API contracts do not change. No package is added, removed, or upgraded. `typecheck:mobile`, `lint:mobile`, and the mobile tests pass. `Today`, `Workouts`, `Nutrition`, `Profile`, and `Sign in` are checked at `390px` and desktop in `umbra` and `aphelion`.
8. **AC-8 (Release):** One PR brings `feat/frontend-overhaul` into `main`, with CI green, one `Closes #N` line for each task, and the release checks below reported truthfully. The user merges it.

## Release to `main`

This is not a task: it is the closing step, done by the orchestrator after the cleanup PR is merged. Its text lists one `Closes #N` line for each task and the release checks.

**State on 2026-12-27:** `main` has no commit missing from the branch, and the merge has no conflicts. The branch holds 10 stories and 140 tasks `In Review` with open issues, plus this story. The change is about 490 files.

**Before the PR is marked ready:**

1. Bring `main` into the branch again if it has moved.
2. Correct the tracking states that are behind: `US-0033` and `US-0034` still say `Ready`, `US-0035` says `In Progress`, and issues #381 to #384 still carry `status:ready`, while their files say `In Review`.
3. Run all four check suites on the final commit: mobile, API, API client, and Supabase. `US-0037` changed all of them, so a mobile run alone is not enough.
4. Run the required phone checks listed in the PR text, or list as not run the ones the user skips.

**Database:** the branch carries one migration, `20261226000001_version_health_data_consents.sql` (`US-0037`). PR #393 recorded that the hosted database did not have it. The API and the migration depend on each other, so they are released together, migration first. Applying it to a hosted database is a step for the user, or needs explicit approval.

**After the merge:**

1. `post-merge-sweep` marks the closed tasks `Done` and archives them. It has a limit of 30 minutes and has so far handled only a few tasks at a time, never 145. If it stops halfway, it is started again by hand.
2. The sweep does not close stories. The 11 stories are set to `Done` in one small docs PR to `main`.
3. The user decides when to delete `feat/frontend-overhaul`, and whether to remove it from the branch list in `ci.yml`.

## Out of Scope

- Renaming or moving `features/theme/tokens.ts`.
- The `sky` switch of the dock and of the workout pill. It is now on for every tab, so it could go, but it is a component change with no visible effect.
- The app name `mobile`, the icons, and the splash screen in `app.json` (blue `#208AEF`). They do not follow First Light and need a design first.
- Packages that no source file imports.
- Observatory names in code, API, and routes (`getWeeklyObservatoryBriefing`, `features/observatory`): they name a feature, not a look.
- Rewriting closed stories. `US-0003` gets one note only.

## Dependencies and Constraints

- PR #430 merged into `feat/frontend-overhaul` (2026-12-27).
- `DESIGN_SYSTEM.md` and `PRODUCT_BRIEF.md` are approved documents: their texts need approval.
- No API, schema, RLS, or security change in the cleanup itself.

## Approved Decisions (2026-12-27)

| # | Question | Decision |
| :--- | :--- | :--- |
| 1 | The theme tiles still read out old descriptions, such as `Umbra: Lunar Eclipse Shadow · Neutral Graphite`. Replace them? | Yes, with the references already approved in `DESIGN_SYSTEM.md` Section 2 (AC-5). Only screen readers get this text. |
| 2 | The PR to `main` holds 11 stories. `AGENTS.md` allows one story for each PR. | Accept one written exception. Every part was already reviewed and merged by its own PR, and splitting it now would put half-migrated screens on `main`. |
| 3 | Which phone checks must pass before `main`? | The six marked `Required` in the release PR text. The others are listed as not run. |
| 4 | `US-0007`, `US-0008`, and First Light become `Delivered` in the brief inside the cleanup PR, before the merge to `main`. | Yes: the text reaches `main` together with the code, so it is true there from the first moment. |

## Derived Tasks

One PR into `feat/frontend-overhaul`:

- [ ] [`TASK-0296`](../../delivery/tasks/archive/US-0036/TASK-0296-docs-us0036-text-changes.md) (`#432`)
- [ ] [`TASK-0297`](../../delivery/tasks/archive/US-0036/TASK-0297-docs-older-documents-notes.md) (`#433`)
- [ ] [`TASK-0298`](../../delivery/tasks/archive/US-0036/TASK-0298-mobile-remove-old-fonts.md) (`#434`)
- [ ] [`TASK-0299`](../../delivery/tasks/archive/US-0036/TASK-0299-mobile-remove-old-colors.md) (`#435`)
- [ ] [`TASK-0300`](../../delivery/tasks/archive/US-0036/TASK-0300-mobile-design-rules-contract.md) (`#436`)

## Definition of Ready Checklist

- [x] The four decisions above are resolved (2026-12-27).
- [x] Story, tasks, and document changes approved by the user (2026-12-27).
- [x] Every criterion in [DEFINITION_OF_READY.md](../../delivery/DEFINITION_OF_READY.md) is satisfied.
