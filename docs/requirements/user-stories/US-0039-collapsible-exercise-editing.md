# US-0039: Collapsible Exercise Editing

- **ID:** `US-0039`
- **Tracking Issue:** `#443`
- **Status:** `In Review`
- **Priority:** `High`
- **Impacted Areas:** `mobile`
- **Origin / Product Vision:** [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) Section 3.5 (Exercise editing); user feedback of 2026-12-28
- **Related Designs / ADRs:** [DESIGN_SYSTEM.md](../../designs/DESIGN_SYSTEM.md) Section 6; [us-0004-workouts-core.md](../../designs/features/us-0004-workouts-core.md)

## Statement

**As a** user of Elumia
**I want** to collapse and expand each exercise while I edit a workout
**So that** I can work on one exercise without losing sight of the others

## Context

The logger, the live workout, and the template editor show every set of every exercise at once. The arrows that move an exercise change the order with no visible movement, so their purpose is not clear.

## Acceptance Criteria

1. **AC-1 (Collapse):** Each exercise has a control that collapses and expands it. Several can be open at the same time. The control tells screen readers the exercise name and whether it is expanded.
2. **AC-2 (Summary):** A collapsed exercise shows its name, the number of sets, and a summary: `4 × 8 · 80 kg` when all sets are equal, a range when they differ, and duration with distance for cardio. Empty values are left out. Units follow `profiles.unit_system`.
3. **AC-3 (Start state):** When the logger, the edit screen, or the template editor opens, the first exercise is expanded and the others are collapsed. An exercise that was just added is expanded.
4. **AC-4 (Live workout):** The exercise of the current set is expanded. When the current set moves to another exercise, that one expands. An exercise the user opened stays open.
5. **AC-5 (Errors):** When saving fails on a set, its exercise expands, so the message is visible.
6. **AC-6 (No data loss):** Collapsing, expanding, and moving exercises never change or drop typed values, completed sets, or a running rest timer.
7. **AC-7 (Order):** Pressing an arrow makes the two exercises slide to each other's place, and the moved one stays highlighted for a moment. With the system setting that reduces motion, they change place at once.
8. **AC-8 (Regression):** Existing `testID` values and API contracts do not change. No package is added.

## Out of Scope

- Reordering by drag.
- Remembering which exercises were open after leaving the screen.

## Dependencies and Constraints

- **Story / ADR dependencies:** `US-0038` (`TASK-0301` adds the motion rule)
- **Technical and security constraints:** no change to the API or to the stored live workout
- **New packages:** none.
- **Delivery order:** `US-0038` to `US-0045` run one at a time, in this order: several change the same files.

## Derived Tasks

All tasks ship in one PR.

- [ ] [`TASK-0304`](../../delivery/tasks/archive/US-0039/TASK-0304-mobile-collapsible-exercise-block.md) (`#453`)
- [ ] [`TASK-0305`](../../delivery/tasks/archive/US-0039/TASK-0305-mobile-collapsible-workout-editor.md) (`#454`)
- [ ] [`TASK-0306`](../../delivery/tasks/archive/US-0039/TASK-0306-mobile-collapsible-live-workout.md) (`#455`)
- [ ] [`TASK-0307`](../../delivery/tasks/archive/US-0039/TASK-0307-mobile-collapsible-template-editor.md) (`#456`)
- [ ] [`TASK-0308`](../../delivery/tasks/archive/US-0039/TASK-0308-mobile-animated-exercise-order.md) (`#457`)

## Definition of Ready Checklist

- [x] Satisfies every criterion in [DEFINITION_OF_READY.md](../../delivery/DEFINITION_OF_READY.md) prior to transitioning to `Ready`.
