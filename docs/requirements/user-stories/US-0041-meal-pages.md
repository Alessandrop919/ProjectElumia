# US-0041: Meal Pages

- **ID:** `US-0041`
- **Tracking Issue:** `#445`
- **Status:** `In Review`
- **Priority:** `High`
- **Impacted Areas:** `mobile`
- **Origin / Product Vision:** [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) Section 3.8 (Meal pages); user feedback of 2026-12-28
- **Related Designs / ADRs:** [DESIGN_SYSTEM.md](../../designs/DESIGN_SYSTEM.md) Sections 5, 7; [US-0032](US-0032-first-light-nutrition.md)

## Statement

**As a** user of Elumia
**I want** each meal to have its own page
**So that** the diary stays short and the details are there when I need them

## Context

The diary shows every food of the four meals with its macros and actions on one screen. The details move to a page per meal, and the diary keeps a summary.

## Acceptance Criteria

1. **AC-1 (Diary):** The diary shows one row per meal with its name, calories, up to 3 food photos, and an action to add food. It shows no single food, `Apply meal`, or `Save as meal`.
2. **AC-2 (Page):** Pressing a row opens the page of that meal and day, with total calories and macros, the foods, and the actions to add, edit, and delete a food, `Apply meal`, and `Save as meal`.
3. **AC-3 (Empty meal):** The page of an empty meal says so and offers to add food or apply a Saved Meal. `Save as meal` is not shown.
4. **AC-4 (Home):** Pressing a meal on `Home` opens its page. The `+` still opens the food search for that meal.
5. **AC-5 (Return):** After adding a food, applying a Saved Meal, or going back, the user returns to the page they started from, with the same day and meal, and sees the new data.
6. **AC-6 (Links):** The page opens from its address with a valid `date` and `slot`. An invalid value falls back to the diary.
7. **AC-7 (Regression):** Undo after a deletion, the quick log sheet, and API contracts work as today. No package is added.

## Out of Scope

- New meal slots, or renaming them.
- Changes to the food search and the scanner beyond where they return to.

## Dependencies and Constraints

- **Story / ADR dependencies:** `US-0040` (food photos in diary entries)
- **Technical and security constraints:** mobile only
- **New packages:** none.
- **Delivery order:** `US-0038` to `US-0045` run one at a time, in this order: several change the same files.

## Derived Tasks

All tasks ship in one PR.

- [ ] [`TASK-0323`](../../delivery/tasks/archive/US-0041/TASK-0323-mobile-meal-entry-row.md) (`#472`)
- [ ] [`TASK-0324`](../../delivery/tasks/archive/US-0041/TASK-0324-mobile-meal-page.md) (`#473`)
- [ ] [`TASK-0325`](../../delivery/tasks/archive/US-0041/TASK-0325-mobile-diary-meal-summary.md) (`#474`)
- [ ] [`TASK-0326`](../../delivery/tasks/archive/US-0041/TASK-0326-mobile-home-opens-meal-page.md) (`#475`)
- [ ] [`TASK-0327`](../../delivery/tasks/archive/US-0041/TASK-0327-mobile-return-to-meal-page.md) (`#476`)

## Definition of Ready Checklist

- [x] Satisfies every criterion in [DEFINITION_OF_READY.md](../../delivery/DEFINITION_OF_READY.md) prior to transitioning to `Ready`.
