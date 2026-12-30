# US-0042: Body Data and Suggested Targets

- **ID:** `US-0042`
- **Tracking Issue:** `#446`
- **Status:** `In Review`
- **Priority:** `Medium`
- **Impacted Areas:** `supabase, api, api-client, mobile, docs`
- **Origin / Product Vision:** [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) Section 3.13 (Optional body data, Suggested daily targets); user feedback of 2026-12-28
- **Related Designs / ADRs:** `us-0042-body-data.md` (written by `TASK-0328`)

## Statement

**As a** user of Elumia
**I want** to enter a few facts about my body and get suggested daily targets
**So that** I do not have to work out my calories and macros by myself

## Context

Daily targets are typed by hand today, and the app knows nothing about the user's body. The same data also makes an estimate of the calories burned in a workout possible (`US-0043`).

Activity level already includes training, so calories burned are never added to a suggestion.

## Acceptance Criteria

1. **AC-1 (Data):** From `Profile` the user can enter weight, height, birth year, sex (with `Prefer not to say`), activity level, and goal. Each value can be left empty or cleared. Weight and height follow `profiles.unit_system` and are stored in kilograms and centimeters.
2. **AC-2 (Validation):** The API rejects values outside the ranges of the design with `422` and stores nothing.
3. **AC-3 (Privacy):** Only the owner can read or change the data. No other endpoint returns it. The screen says what it is used for.
4. **AC-4 (Delete):** The user can delete all body data in one step, after a confirmation.
5. **AC-5 (Suggestion):** With weight, height, birth year, activity level, and goal, the targets screen proposes calories, protein, carbohydrates, and fat, and explains how they were computed. Without a sex, the mean of the two formulas is used, and the screen says so.
6. **AC-6 (Missing data):** When a needed value is missing, the screen says which one and links to it.
7. **AC-7 (No change without consent):** Targets change only when the user applies the suggestion and saves. Changing body data changes no target.
8. **AC-8 (Limits):** There is no suggestion for users under 18. The screen says that it is an estimate and not medical advice.
9. **AC-9 (Onboarding):** First profile setup does not ask for body data.

## Out of Scope

- Weight history and trends (`US-0011`), body fat, other measurements, and health conditions.
- Targets that change by themselves with workouts or weight.
- Reading weight from Samsung Health.

## Dependencies and Constraints

- **Story / ADR dependencies:** `US-0020`; the design of `TASK-0328` must be approved before `TASK-0329`
- **Technical and security constraints:** body data is personal health data: one row per user in its own table, owner-only RLS with `FORCE`, `ON DELETE CASCADE`, and no values in logs or error messages; the table needs the user's approval
- **New packages:** none.
- **Delivery order:** `US-0038` to `US-0045` run one at a time, in this order: several change the same files.

## Derived Tasks

Three PRs: 1/3 `docs` and `supabase` (`0328`–`0329`), 2/3 `apps/api` (`0330`–`0333`), 3/3 `apps/mobile` (`0334`–`0336`).

- [ ] [`TASK-0328`](../../delivery/tasks/archive/US-0042/TASK-0328-docs-body-data-energy-design.md) (`#477`)
- [ ] [`TASK-0329`](../../delivery/tasks/archive/US-0042/TASK-0329-supabase-body-data.md) (`#478`)
- [ ] [`TASK-0330`](../../delivery/tasks/archive/US-0042/TASK-0330-api-save-body-data.md) (`#479`)
- [ ] [`TASK-0331`](../../delivery/tasks/archive/US-0042/TASK-0331-api-read-body-data.md) (`#480`)
- [ ] [`TASK-0332`](../../delivery/tasks/archive/US-0042/TASK-0332-api-delete-body-data.md) (`#481`)
- [ ] [`TASK-0333`](../../delivery/tasks/archive/US-0042/TASK-0333-api-suggested-targets.md) (`#482`)
- [ ] [`TASK-0334`](../../delivery/tasks/archive/US-0042/TASK-0334-mobile-body-data-screen.md) (`#483`)
- [ ] [`TASK-0335`](../../delivery/tasks/archive/US-0042/TASK-0335-mobile-body-data-delete-entry.md) (`#484`)
- [ ] [`TASK-0336`](../../delivery/tasks/archive/US-0042/TASK-0336-mobile-suggested-targets.md) (`#485`)

## Definition of Ready Checklist

- [ ] Satisfies every criterion in [DEFINITION_OF_READY.md](../../delivery/DEFINITION_OF_READY.md) prior to transitioning to `Ready`.
