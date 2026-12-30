# US-0045: Symbols and Figures

- **ID:** `US-0045`
- **Tracking Issue:** `#449`
- **Status:** `In Review`
- **Priority:** `Medium`
- **Impacted Areas:** `mobile, docs`
- **Origin / Product Vision:** [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) Section 3.13 (Symbols and figures); user feedback of 2026-12-28
- **Related Designs / ADRs:** [DESIGN_SYSTEM.md](../../designs/DESIGN_SYSTEM.md) Sections 1, 7

## Statement

**As a** user of Elumia
**I want** symbols and drawings in place of much of the text
**So that** the app has more character and I can read it at a glance

## Context

The user finds too much text in the whole app. Two levels are approved: small icons for actions, metrics, and macros, and Hairline figures where they add character.

- **Icons:** 20 to 30 paths copied from Lucide (ISC licence) into the existing icon set. They share its `24 × 24` grid and single stroke. No package is installed.
- **Figures:** drawn in the Hairline style and rebuilt as static SVG, since Hairline figures are interactive web pages. Muscle groups are shown with objects, such as a bench for the chest: body silhouettes stay excluded by the brief (Section 4).

**One choice belongs to the user:** the figures, before they are used in any screen.

## Acceptance Criteria

1. **AC-1 (Icons):** New icons keep the grid and stroke of the current set. The Lucide licence is in the repository.
2. **AC-2 (Figures):** There is one figure for each of the four meals and each muscle group, and figures for empty states and for foods without a photo. They are static and take their colors from the theme.
3. **AC-3 (Approval):** The user approves the figures in the design kit before `TASK-0355` to `TASK-0358` start.
4. **AC-4 (Less text):** In Nutrition, Workouts, `Home`, Weekly Briefing, `Profile`, `Integrations`, and access screens, icons or figures replace the redundant text listed in each task. No value, unit, error, or legal text is removed.
5. **AC-5 (Accessibility):** Every symbol that carries meaning has a text equivalent. Nothing depends only on an icon or a color. Contrast follows the design system in all ten themes.
6. **AC-6 (Dock):** The current dock stays. The proposals shown on 2026-12-30 were rejected.
7. **AC-7:** Withdrawn with the new dock.
8. **AC-8 (Regression):** Routes, `testID` values, and API contracts do not change. No package is added.

## Out of Scope

- Interactive or animated figures.
- Body silhouettes.
- New illustrations for single exercises.

## Dependencies and Constraints

- **Story / ADR dependencies:** `US-0038` to `US-0044`, so symbols are added to the final screens
- **Technical and security constraints:** mobile only; the size and number of figures must not slow the app start
- **New packages:** none.
- **Delivery order:** `US-0038` to `US-0045` run one at a time, in this order: several change the same files.

## Derived Tasks

Two PRs: 1/2 rules, icons, and figures (`0350`–`0354`), 2/2 screens (`0355`–`0359`).

- [ ] [`TASK-0350`](../../delivery/tasks/archive/US-0045/TASK-0350-docs-symbols-figures-rules.md) (`#499`)
- [ ] [`TASK-0351`](../../delivery/tasks/archive/US-0045/TASK-0351-mobile-lucide-icons.md) (`#500`)
- [ ] [`TASK-0352`](../../delivery/tasks/archive/US-0045/TASK-0352-mobile-meal-figures.md) (`#501`)
- [ ] [`TASK-0353`](../../delivery/tasks/archive/US-0045/TASK-0353-mobile-muscle-group-figures.md) (`#502`)
- [ ] [`TASK-0354`](../../delivery/tasks/archive/US-0045/TASK-0354-mobile-empty-food-figures.md) (`#503`)
- [ ] [`TASK-0355`](../../delivery/tasks/archive/US-0045/TASK-0355-mobile-symbols-nutrition.md) (`#504`)
- [ ] [`TASK-0356`](../../delivery/tasks/archive/US-0045/TASK-0356-mobile-symbols-workouts.md) (`#505`)
- [ ] [`TASK-0357`](../../delivery/tasks/archive/US-0045/TASK-0357-mobile-symbols-home-briefing.md) (`#506`)
- [ ] [`TASK-0358`](../../delivery/tasks/archive/US-0045/TASK-0358-mobile-symbols-profile-integrations.md) (`#507`)
- [ ] [`TASK-0359`](../../delivery/tasks/archive/US-0045/TASK-0359-mobile-symbols-access.md) (`#508`)

## Definition of Ready Checklist

- [ ] Satisfies every criterion in [DEFINITION_OF_READY.md](../../delivery/DEFINITION_OF_READY.md) prior to transitioning to `Ready`.
