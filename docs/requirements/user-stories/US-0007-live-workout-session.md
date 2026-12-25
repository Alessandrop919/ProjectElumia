# US-0007: Live Workout Session & Rest Timer

- **ID:** `US-0007`
- **Tracking Issue:** `#250`
- **Status:** `Draft`
- **Priority:** `High`
- **Impacted Areas:** `mobile, docs`
- **Origin / Product Vision:** [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) — Section 3.11
- **Related Designs / ADRs:** [DESIGN_SYSTEM.md](../../designs/DESIGN_SYSTEM.md) Sections 8.3 and 9.2, [us-0004-workouts-core.md](../../designs/features/us-0004-workouts-core.md), [us-0005-workout-templates.md](../../designs/features/us-0005-workout-templates.md)

## Statement

**As a** user who is training
**I want** to check off each set, see how long I have trained, and time my rest
**So that** I can follow the workout without another timer and save an accurate duration

## Context

Today a workout is a form filled in and saved at the end, with the duration typed by hand. The existing `POST /v1/workouts` already accepts `performed_at` and `duration_seconds`, so this story changes only the mobile app.

## Acceptance Criteria

1. **AC-1 (Start):** Given a template (existing route `templates/[id]/start`) or an empty workout (quick log), when the user starts it, then the live workout opens, the elapsed time begins at `0:00` and the start time is recorded.
2. **AC-2 (Check-off):** Given an open set with valid values, when the user completes it, then it is marked as done and the next open set becomes current. Undoing it reopens the set and stops the rest timer.
3. **AC-3 (Invalid set):** Given a set without the values the API requires, when the user tries to complete it, then it stays open and the missing value is indicated.
4. **AC-4 (Rest):** Given a completed set and at least one open set, when the set is completed, then a `90` second countdown starts. `+15 s` extends it and `Skip` ends it. No countdown starts after the last set.
5. **AC-5 (Background):** Given a running workout, when the app returns from the background, then elapsed time and rest match the real time that has passed.
6. **AC-6 (Navigation):** Given a workout in progress, when the user opens another main screen, then the active workout pill is shown and returns to the workout with nothing lost.
7. **AC-7 (Single workout):** Given a workout in progress, when the user starts another one, then the app returns to the current workout and does not replace it.
8. **AC-8 (Finish):** Given at least one completed set, when the user finishes, then only completed sets are sent, renumbered in order, with `performed_at` equal to the start time and `duration_seconds` equal to the elapsed time, up to `86400`. The request includes `template_id` when the workout came from a template. The title is the template name, or `Workout` for an empty one, and can be edited. If open sets remain, the button states how many sets will be saved.
9. **AC-9 (Failed save):** Given a failed save, when the error is shown, then every set is kept and the user can retry. Two quick presses send one request.
10. **AC-10 (Discard):** Given a workout in progress, when the user discards it, then a confirmation is required.
11. **AC-11 (Restart):** Given a workout in progress, when the app is closed and opened again on the same device by the same user, then the workout is restored. It is removed after saving, discarding, or signing out.
12. **AC-12 (Regression):** `workouts/new` stays the form for logging a past workout by hand. Editing and duplicating are unchanged. Starting a template keeps its rules (repetition hints, suggested weights, missing-weight warning), and existing `testID` values are kept.

## Out of Scope

- Saving rest times or per-set timestamps; any API, schema, or dependency change.
- Notifications, sound, or vibration when rest ends.
- Several workouts in progress, or syncing one across devices.
- Prompting to update the origin template; a rest length for each exercise.

## Dependencies and Constraints

- **Story / ADR dependencies:** `US-0004`, `US-0005`, `US-0029`.
- **Constraints:** the restored workout holds training values, so it is stored only on the device, for one user, and never logged.

## Derived Tasks

Planned at the start of Phase 3 (Workouts area). `US-0029` supplies the drawings and the pill.

## Definition of Ready Checklist

- [ ] Tasks planned and every criterion in [DEFINITION_OF_READY.md](../../delivery/DEFINITION_OF_READY.md) satisfied before moving to `Ready`.
