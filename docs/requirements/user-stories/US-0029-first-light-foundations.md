# US-0029: First Light Design System Foundations

- **ID:** `US-0029`
- **Tracking Issue:** `#249`
- **Status:** `In Review`
- **Priority:** `High`
- **Impacted Areas:** `mobile, docs`
- **Origin / Product Vision:** direct user request of 2026-12-25; [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) — Section 3.4
- **Related Designs / ADRs:** [DESIGN_SYSTEM.md](../../designs/DESIGN_SYSTEM.md)

## Statement

**As a** user of Elumia on phone or Web
**I want** one clear visual language in every theme
**So that** I can read my day at a glance and act in a few taps

## Context

The user approved the "First Light" direction. This story builds tokens, primitives, drawings, and the shell. Screens are rebuilt with them in Phase 3.

## Acceptance Criteria

1. **AC-1 (Themes):** Given any of the ten stored theme IDs, when it is active, then sky, surfaces, ink, and light match DESIGN_SYSTEM.md Section 2, and the saved preference is unchanged.
2. **AC-2 (Contrast):** An automated test measures the limits of DESIGN_SYSTEM.md Section 10 on all ten themes and passes.
3. **AC-3 (Type):** Geologica loads in four static weights on iOS, Android, and Web, and numbers have equal width.
4. **AC-4 (Primitives):** Each primitive in Section 7 has tests for its states and behavior, and an accessible role, name, and state.
5. **AC-5 (Geometry):** Tests prove that the lit area equals the share within `0.1%` of the disc, for values between `0` and `1`, and cover `0%`, `100%`, above target, and a missing target.
6. **AC-6 (Drawings):** Every component in Section 8 has a text equivalent with its value and works with no data and with one item.
7. **AC-7 (Motion):** With "reduce motion" on, values reach their final state at once. Nothing animates at rest.
8. **AC-8 (Shell):** The dock reserves its own space, opens the same four routes with the same `testID` values, stays hidden where it is hidden today, and its center action reaches food logging and starting a workout.
9. **AC-9 (Coexistence):** Screens not yet rebuilt keep working, and the existing test suite passes. Only assertions on the look and labels of the old dock may change, in the task that replaces it.
10. **AC-10 (Visual check):** Components are compared with the approved preview at `390px` and on desktop, in dark and light.

## Out of Scope

- Rebuilding screens (Phase 3) and removing the old components.
- Live workout logic (`US-0007`) and loading trend data (`US-0008`).
- Haptics, new packages, and API or schema changes.

## Dependencies and Constraints

- **Story / ADR dependencies:** `US-0003` (theme IDs and saved preference).
- **Constraints:** no new package; drawings use only `react-native-svg` paths and gradients. `60fps` must be measured on a real phone.

## Derived Tasks

- [ ] [`TASK-0156`](../../delivery/tasks/archive/US-0029/TASK-0156-root-ci-first-light-base-branch.md) (`#252`) — Run CI on PRs to `feat/frontend-overhaul`
- [ ] [`TASK-0157`](../../delivery/tasks/archive/US-0029/TASK-0157-mobile-first-light-tokens.md) (`#253`) — Tokens: 10 palettes, spectrum, derived colors, space, radii
- [ ] [`TASK-0158`](../../delivery/tasks/archive/US-0029/TASK-0158-mobile-geologica-font-files.md) (`#254`) — Geologica font files and license
- [ ] [`TASK-0159`](../../delivery/tasks/archive/US-0029/TASK-0159-mobile-first-light-type-and-theme-provider.md) (`#255`) — Load the fonts, type roles, new tokens in `useTheme()`
- [ ] [`TASK-0160`](../../delivery/tasks/archive/US-0029/TASK-0160-mobile-motion-foundations.md) (`#256`) — Motion: spring, selection timing, reduce motion
- [ ] [`TASK-0161`](../../delivery/tasks/archive/US-0029/TASK-0161-mobile-development-kit-screen.md) (`#257`) — Development-only kit screen
- [ ] [`TASK-0162`](../../delivery/tasks/archive/US-0029/TASK-0162-mobile-icon-primitive.md) (`#258`) — Icon set
- [ ] [`TASK-0163`](../../delivery/tasks/archive/US-0029/TASK-0163-mobile-button-primitive.md) (`#259`) — Button
- [ ] [`TASK-0164`](../../delivery/tasks/archive/US-0029/TASK-0164-mobile-text-field-primitive.md) (`#260`) — Text field
- [ ] [`TASK-0165`](../../delivery/tasks/archive/US-0029/TASK-0165-mobile-stepper-primitive.md) (`#261`) — Stepper
- [ ] [`TASK-0166`](../../delivery/tasks/archive/US-0029/TASK-0166-mobile-chip-group-primitive.md) (`#262`) — Chip group
- [ ] [`TASK-0167`](../../delivery/tasks/archive/US-0029/TASK-0167-mobile-segmented-control-primitive.md) (`#263`) — Segmented control
- [ ] [`TASK-0168`](../../delivery/tasks/archive/US-0029/TASK-0168-mobile-dialog-primitive.md) (`#264`) — Dialog
- [ ] [`TASK-0169`](../../delivery/tasks/archive/US-0029/TASK-0169-mobile-bottom-sheet-primitive.md) (`#265`) — Bottom sheet
- [ ] [`TASK-0170`](../../delivery/tasks/archive/US-0029/TASK-0170-mobile-toast-primitive.md) (`#266`) — Toast
- [ ] [`TASK-0171`](../../delivery/tasks/archive/US-0029/TASK-0171-mobile-skeleton-primitive.md) (`#267`) — Skeleton
- [ ] [`TASK-0172`](../../delivery/tasks/archive/US-0029/TASK-0172-mobile-celestial-geometry.md) (`#268`) — Geometry: lit area, star, orbits, set and trend layout
- [ ] [`TASK-0173`](../../delivery/tasks/archive/US-0029/TASK-0173-mobile-day-planet.md) (`#269`) — Day planet
- [ ] [`TASK-0174`](../../delivery/tasks/archive/US-0029/TASK-0174-mobile-macro-orbits.md) (`#270`) — Macro orbits around the planet
- [ ] [`TASK-0175`](../../delivery/tasks/archive/US-0029/TASK-0175-mobile-set-stars.md) (`#271`) — Set stars
- [ ] [`TASK-0176`](../../delivery/tasks/archive/US-0029/TASK-0176-mobile-exercise-trend-chart.md) (`#272`) — Exercise trend
- [ ] [`TASK-0177`](../../delivery/tasks/archive/US-0029/TASK-0177-mobile-moon-phase.md) (`#273`) — Moon phase
- [ ] [`TASK-0178`](../../delivery/tasks/archive/US-0029/TASK-0178-mobile-empty-state-primitive.md) (`#274`) — Empty state with orrery figure
- [ ] [`TASK-0179`](../../delivery/tasks/archive/US-0029/TASK-0179-mobile-sky-background.md) (`#275`) — Sky background
- [ ] [`TASK-0180`](../../delivery/tasks/archive/US-0029/TASK-0180-mobile-first-light-logo.md) (`#276`) — Logo and wordmark
- [ ] [`TASK-0181`](../../delivery/tasks/archive/US-0029/TASK-0181-mobile-dock-component.md) (`#277`) — Dock component, bottom and left layouts
- [ ] [`TASK-0182`](../../delivery/tasks/archive/US-0029/TASK-0182-mobile-quick-log-sheet.md) (`#278`) — Quick log sheet with two links
- [ ] [`TASK-0183`](../../delivery/tasks/archive/US-0029/TASK-0183-mobile-replace-precision-dock.md) (`#279`) — Use the new dock, remove the old one
- [ ] [`TASK-0184`](../../delivery/tasks/archive/US-0029/TASK-0184-mobile-active-workout-pill.md) (`#280`) — Active workout pill (display only)

## Definition of Ready Checklist

- [x] Satisfies every criterion in [DEFINITION_OF_READY.md](../../delivery/DEFINITION_OF_READY.md).
