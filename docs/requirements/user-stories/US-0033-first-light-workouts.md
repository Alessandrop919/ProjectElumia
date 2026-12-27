# US-0033: First Light Workouts

> **Note (Partially Superseded):** `templates/[id]/start` opens the live workout of [US-0007](US-0007-live-workout-session.md) instead of the logger. AC-5 still applies to `workouts/new` and to editing a session.

- **ID:** `US-0033`
- **Tracking Issue:** `#342`
- **Status:** `In Review`
- **Priority:** `High`
- **Impacted Areas:** `mobile, docs`
- **Origin / Product Vision:** [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) Sections 3.4, 3.5, 3.6, 3.9
- **Related Designs / ADRs:** [DESIGN_SYSTEM.md](../../designs/DESIGN_SYSTEM.md) Sections 2-10 and 12; [us-0004-workouts-core.md](../../designs/features/us-0004-workouts-core.md); [us-0005-workout-templates.md](../../designs/features/us-0005-workout-templates.md)

## Statement

**As a** user who logs and reviews my training
**I want** the workout history, templates, logger, session detail, exercise catalog, and exercise insights to use the First Light visual language
**So that** `Workouts` feels like the rest of the app while every route and behavior stays as it is

## Context

`Home`, `Weekly Briefing`, and `Nutrition` use First Light. The `Workouts` tab still uses the Observatory look. This story rebuilds its views. Routes, query parameters, API contracts, validation limits, unit conversion, and personal record rules do not change. No package, endpoint, or schema change.

`US-0007` (live workout) follows this story and reuses the new set drawing and rows. This story keeps the logger as a form.

## Screen Inventory

| Screen | Route or file | Lines today |
| :--- | :--- | ---: |
| Root with `History` and `Templates` | `workouts/index`, `HistoryPanel`, `TemplatesPanel` | ~880 |
| Session detail, read and edit | `workouts/[id]` | ~1,200 |
| Logger (new and started from a template) | `workouts/new`, `templates/[id]/start`, `WorkoutLogger`, `WorkoutEditor` | ~1,770 |
| Template detail, new, edit | `templates/*`, `TemplateEditor` | ~1,600 |
| Exercise catalog, picker, custom exercise form | `workouts/exercises`, `ExercisePickerModal`, `ExerciseBlockCard`, `NumericCell` | ~1,580 |
| Exercise insights | `workouts/insights/[exerciseId]`, `ExerciseInsightsView`, `ExerciseHistoryList` | ~900 |
| External activity detail (read-only) | `workouts/external/[id]`, `ExternalActivityDetail` | ~190 |

About 8,100 lines, plus shared drawing and artwork files (`ConstellationChart`, `exercise-artwork`, ~740). The plan estimated ~7,200 lines and 5 PRs; 5 PRs remain the target, 24 tasks.

## Layout

### Workouts root, `History`

```text
Workouts                                   (Catalog) (+)

[        History         |        Templates        ]
[  All  |  Strength  |  Cardio  |  Hybrid  ]

Push Day                                     2 records
25 Dec 2026 · 18:30 · 1h 05m
   *---*---*     *--*--*     *---*          (set stars)
  Bench Press        4 sets · 6-8 reps        80 kg  ★
  Overhead Press     3 sets · 8 reps          45 kg
  (Duplicate)

Running                                  Samsung Health
24 Dec 2026 · 07:10 · 32m · 5.2 km
```

From `960px`, session and template cards sit in two columns. Editors and detail screens use a `1.35 : 1` layout: exercises on the left, summary and actions on the right.

### Logger and editors

```text
(<)  Log workout

Title            [ Push Day                    ]
Date, time, duration, notes                    v

Bench Press                        (^) (v) (x)
  Set    Reps     kg
   1    [  8 ]  [ 80 ]                        (x)
   2    [ 6-8]  [ 80 ]                        (x)
  (+ Add set)                               (RPE)

[ + Exercise ]                          [  Save  ]
```

## Acceptance Criteria

1. **AC-1 (Root):** `/(app)/workouts` shows the heading, `Catalog`, `Log workout`, and a segmented control for `History` and `Templates` driven by the `view` parameter. The sky continues behind the dock on every `Workouts` screen that shows it.
2. **AC-2 (History):** Elumia sessions and External Activities appear in date order with the four type filters, `Load more`, refresh on focus, and `Duplicate` with its single-request lock. Each session shows title, date, duration, record count, set stars, and one row for each exercise that opens its insights. External Activities carry the `Samsung Health` name.
3. **AC-3 (Templates):** The list, detail, `Start`, `Edit`, `Duplicate`, and `Delete` behave as in `US-0005`.
4. **AC-4 (Session detail):** Summary (duration, volume, distance, notes), set stars, exercise blocks with every set, RPE, and records, `Save as template`, `Edit`, `Duplicate`, and `Delete`. The record message still appears after a save.
5. **AC-5 (Logger):** Title, date, time, duration, notes, exercises, sets, optional RPE, reorder, removal with confirmation, repetition hints, suggested weights, and missing-weight warnings work as today. All validation limits and server field errors stay the same.
6. **AC-6 (Unsaved work):** The discard guards, the Android Back and swipe rules, and the three choices for a duplicated session (continue editing, keep as is, discard the copy) are kept.
7. **AC-7 (Template editor):** Create, edit, duplicate, and save from a session keep the limits of 80 characters, 100 sets for each exercise, and 200 sets for each template.
8. **AC-8 (Catalog and picker):** Search, sections by muscle group, custom exercise create, edit, and delete, the in-use and `409` rules, and `Create and add` from the picker are kept. The picker is a bottom sheet.
9. **AC-9 (Insights):** Summary values, record timeline, paginated history, links to sessions, and freshness on return are kept. No chart is added (`US-0008`).
10. **AC-10 (External activity):** Every projected value stays visible and read-only.
11. **AC-11 (States):** `Skeleton` for first loads, `LoadError` with retry that keeps loaded data, `EmptyState` with the `Orrery` figure, no error on `401`, and no stale response over a newer one.
12. **AC-12 (Accessibility):** Targets at least `44 × 44`, nothing conveyed by color alone, a heading on every screen and section, icon buttons named by action and object, and usable at `200%` text size. Set stars have a text equivalent.
13. **AC-13 (Regression):** Routes and contracts do not change. The migrated screens import nothing from `@/components` or `@/features/theme/tokens`. `testID` values stay on surviving elements, and removed ones are listed in the task file. `typecheck:mobile`, `lint:mobile`, and the mobile tests pass. Signed-in screens are checked at `390px` and desktop in `umbra` and `aphelion`, and once in the other 8 themes.

## Removed

- Section codes, bracketed labels, uppercase telemetry text, and full-screen spinners.
- The `Constellation Workout Map` with its axis, per-exercise colors, and record rings. Set stars replace it (decision 1).

## Out of Scope

- Live workout, rest timer, and check-off (`US-0007`); trend chart (`US-0008`); history search and filters beyond today's (`US-0027`).
- `Integrations` and consent screens (`US-0034`). `ConfirmModal` stays because `IntegrationsScreen` still uses it.
- Changes to the dock or the quick log sheet. Removing old components still used elsewhere (`US-0036`).

## Dependencies and Constraints

- `US-0029` to `US-0032`. Changes only the view of `US-0004`, `US-0005`, `US-0024`, and the `US-0014` history and detail.
- Old and new components never share a screen. New views are built apart and shown in the kit, then each screen is swapped in one task.
- `WorkoutEditor` and `ExercisePickerModal` are shared by several screens: the old files are removed only after every caller has moved.
- The root screen and the sky flag are swapped last, as in `Nutrition`.
- `units.ts` is imported by `Home`, `Nutrition`, and the kit, and is not changed.

## Approved Decisions (2026-12-26)

| # | Question | Decision |
| :--- | :--- | :--- |
| 1 | The brief and `US-0004` ask for the `Constellation Workout Map`. `DESIGN_SYSTEM.md` Section 8.3 defines set stars, which have no record mark or exercise colors, and set height by volume (weight × repetitions) instead of weight. | Use set stars with every saved set lit. Records stay as text with `★` in the card header and on the rows. Amend the brief and `US-0004` to say so. |
| 2 | The duplicated-session guard has three choices, but the First Light `Dialog` has two. | Use a `BottomSheet` with three buttons; closing it means continue editing. No design system change. |
| 3 | Custom exercises need muscle group and equipment selection, and there is no First Light select field. The plan puts that field in `US-0034`. | Use a wrapping `ChipGroup`. No new primitive here. |
| 4 | Exercise artwork is tinted with one color for each exercise, from the old palette. | Keep the drawings, in `ink` only. |

## Derived Tasks

<!-- Populated by scripts/task-sync.mjs create-issue -->
- [ ] [`TASK-0226`](../../delivery/tasks/archive/US-0033/TASK-0226-docs-first-light-workouts-approved-texts.md) (`#343`)
- [ ] [`TASK-0227`](../../delivery/tasks/archive/US-0033/TASK-0227-mobile-exercise-options-and-set-star-groups.md) (`#344`)
- [ ] [`TASK-0228`](../../delivery/tasks/archive/US-0033/TASK-0228-mobile-first-light-exercise-artwork.md) (`#345`)
- [ ] [`TASK-0229`](../../delivery/tasks/archive/US-0033/TASK-0229-mobile-custom-exercise-sheet.md) (`#346`)
- [ ] [`TASK-0230`](../../delivery/tasks/archive/US-0033/TASK-0230-mobile-exercise-picker-sheet.md) (`#347`)
- [ ] [`TASK-0231`](../../delivery/tasks/archive/US-0033/TASK-0231-mobile-replace-exercise-catalog.md) (`#348`)
- [ ] [`TASK-0232`](../../delivery/tasks/archive/US-0033/TASK-0232-mobile-exercise-history-section.md) (`#349`)
- [ ] [`TASK-0233`](../../delivery/tasks/archive/US-0033/TASK-0233-mobile-replace-exercise-insights.md) (`#350`)
- [ ] [`TASK-0234`](../../delivery/tasks/archive/US-0033/TASK-0234-mobile-replace-external-activity-detail.md) (`#351`)
- [ ] [`TASK-0235`](../../delivery/tasks/archive/US-0033/TASK-0235-mobile-template-form-model.md) (`#352`)
- [ ] [`TASK-0236`](../../delivery/tasks/archive/US-0033/TASK-0236-mobile-template-exercise-block.md) (`#353`)
- [ ] [`TASK-0237`](../../delivery/tasks/archive/US-0033/TASK-0237-mobile-template-editor-view.md) (`#354`)
- [ ] [`TASK-0238`](../../delivery/tasks/archive/US-0033/TASK-0238-mobile-replace-template-editor-screens.md) (`#355`)
- [ ] [`TASK-0239`](../../delivery/tasks/archive/US-0033/TASK-0239-mobile-replace-template-detail.md) (`#356`)
- [ ] [`TASK-0240`](../../delivery/tasks/archive/US-0033/TASK-0240-mobile-workout-form-model.md) (`#357`)
- [ ] [`TASK-0241`](../../delivery/tasks/archive/US-0033/TASK-0241-mobile-workout-exercise-block.md) (`#358`)
- [ ] [`TASK-0242`](../../delivery/tasks/archive/US-0033/TASK-0242-mobile-workout-editor-view.md) (`#359`)
- [ ] [`TASK-0243`](../../delivery/tasks/archive/US-0033/TASK-0243-mobile-replace-workout-logger.md) (`#360`)
- [ ] [`TASK-0244`](../../delivery/tasks/archive/US-0033/TASK-0244-mobile-session-detail-view.md) (`#361`)
- [ ] [`TASK-0245`](../../delivery/tasks/archive/US-0033/TASK-0245-mobile-replace-session-detail.md) (`#362`)
- [ ] [`TASK-0246`](../../delivery/tasks/archive/US-0033/TASK-0246-mobile-history-section.md) (`#363`)
- [ ] [`TASK-0247`](../../delivery/tasks/archive/US-0033/TASK-0247-mobile-templates-section.md) (`#364`)
- [ ] [`TASK-0248`](../../delivery/tasks/archive/US-0033/TASK-0248-mobile-replace-workouts-root.md) (`#365`)
- [ ] [`TASK-0249`](../../delivery/tasks/archive/US-0033/TASK-0249-mobile-remove-constellation-chart.md) (`#366`)

## Definition of Ready Checklist

- [x] Satisfies every criterion in [DEFINITION_OF_READY.md](../../delivery/DEFINITION_OF_READY.md).
