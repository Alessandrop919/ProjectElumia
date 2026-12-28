# US-0038: Clear Dock and Buttons

- **ID:** `US-0038`
- **Tracking Issue:** `#442`
- **Status:** `In Review`
- **Priority:** `High`
- **Impacted Areas:** `mobile, docs`
- **Origin / Product Vision:** [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) Section 3.13; user feedback of 2026-12-28
- **Related Designs / ADRs:** [DESIGN_SYSTEM.md](../../designs/DESIGN_SYSTEM.md) Sections 6, 7, 9.1

## Statement

**As a** user of Elumia
**I want** the dock and the buttons to look right on every screen
**So that** I can see where I am and what I can press

## Context

Two defects reported by the user on 2026-12-28:
- **Dock light:** it is as wide as a whole slot and runs along a straight edge, while the dock has round ends. On `Today` and `Profile` it sticks out of the shape (reproduced in the design kit, `/kit`). On desktop the user also saw it cross the icons and labels. The kit does not show this with a fixed layout. The likely cause, read in the code, is a window that changes from the bottom layout to the left one: `Light` animates `left` in one layout and `top` in the other, and Reanimated on the web merges the previous animated style, so the old `left` stays. The task reproduces it first.
- **Ghost buttons:** they have no background and no border, so `Save as meal` looks like plain text.

## Acceptance Criteria

1. **AC-1 (Light inside the dock):** On each of the four sections, in the bottom and in the left layout, the whole light is inside the outline of the dock.
2. **AC-2 (Layout change):** Given the app is open on any section, when the window crosses `960px` in either direction, then the light is on the outer edge of the active section and crosses no icon or label.
3. **AC-3 (Ghost buttons):** Every enabled `ghost` button shows a visible border at rest in all ten themes, with at least `3:1` contrast. The other variants do not change.
4. **AC-4 (Save as meal):** `Save as meal` shows an icon beside its label. Its accessible name does not change.
5. **AC-5 (Regression):** Routes, `testID` values, and API contracts do not change. No package is added.

## Out of Scope

- The new look of the dock (`US-0045`).
- Other icons and figures (`US-0045`).

## Dependencies and Constraints

- **Story / ADR dependencies:** none
- **Technical and security constraints:** none beyond the area rules
- **New packages:** none.
- **Delivery order:** `US-0038` to `US-0045` run one at a time, in this order: several change the same files.

## Derived Tasks

All tasks ship in one PR.

- [ ] [`TASK-0301`](../../delivery/tasks/archive/US-0038/TASK-0301-docs-dock-light-buttons-motion-rules.md) (`#450`)
- [ ] [`TASK-0302`](../../delivery/tasks/archive/US-0038/TASK-0302-mobile-dock-light-inside-shape.md) (`#451`)
- [ ] [`TASK-0303`](../../delivery/tasks/archive/US-0038/TASK-0303-mobile-ghost-button-border-icon.md) (`#452`)

## Definition of Ready Checklist

- [x] Satisfies every criterion in [DEFINITION_OF_READY.md](../../delivery/DEFINITION_OF_READY.md) prior to transitioning to `Ready`.
