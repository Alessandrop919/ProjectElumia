# US-0007: Live Workout Session & Rest Timer

- **ID:** `US-0007`
- **Tracking Issue:** `#250`
- **Status:** `In Review`
- **Priority:** `High`
- **Impacted Areas:** `mobile, docs`
- **Origin / Product Vision:** [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) — Section 3.11
- **Related Designs / ADRs:** [DESIGN_SYSTEM.md](../../designs/DESIGN_SYSTEM.md) Sections 7, 8.3, 9.1, and 9.2, [us-0004-workouts-core.md](../../designs/features/us-0004-workouts-core.md), [us-0005-workout-templates.md](../../designs/features/us-0005-workout-templates.md)

## Statement

**As a** user who is training
**I want** to check off each set, see how long I have trained, and time my rest
**So that** I can follow the workout without another timer and save an accurate duration

## Context

Today a workout is a form filled in and saved at the end, with the duration typed by hand. The existing `POST /v1/workouts` already accepts `performed_at` and `duration_seconds`, so this story changes only the mobile app.

The live workout has its own route, `workouts/live`. `templates/[id]/start` loads the template, starts the workout, and opens that route.

## Layout

```text
(<)  Push Day                          21:04
     5 of 12 sets

     .  *--*--*   o . .   . . .

Title            [ Push Day                    ]

Bench Press                        (^) (v) (x)
  Set    Reps     kg
  (*)   [  8 ]  [ 80 ]                        (x)
  (ring) 1:12 rest        [ +15 s ]  [ Skip ]
  (2)   [ 6-8]  [ 80 ]                        (x)
  (+ Add set)                               (RPE)

Notes (optional)

[ + Exercise ]     [ Finish with 5 of 12 sets ]
              Discard workout
```

## Acceptance Criteria

1. **AC-1 (Start):** Given a template (existing route `templates/[id]/start`) or an empty workout (`Workout` in the quick log), when the user starts it, then the live workout opens, the elapsed time begins at `00:00`, and the start time is recorded. A template starts when it has loaded.
2. **AC-2 (Check-off):** Given an open set with valid values, when the user completes it, then it is marked as done and the next open set after it becomes current, or the first open one if none follows. Undoing it reopens the set, makes it current, and stops the rest timer. The values of a completed set can still be edited.
3. **AC-3 (Invalid set):** Given a set without the values the API requires, when the user tries to complete it, then it stays open and the missing value is indicated.
4. **AC-4 (Rest):** Given a completed set and at least one open set, when the set is completed, then a `90` second countdown starts under that set, replacing one already running. `+15 s` extends it and `Skip` ends it. No countdown starts after the last set.
5. **AC-5 (Background):** Given a running workout, when the app returns from the background, then elapsed time and rest match the real time that has passed.
6. **AC-6 (Navigation):** Given a workout in progress, when the user opens another main screen, then the active workout pill is shown and returns to the workout with nothing lost.
7. **AC-7 (Single workout):** Given a workout in progress, when the user starts another one from a template or from the quick log, then the app returns to the current workout and does not replace it. The quick log button reads `Return to workout`.
8. **AC-8 (Finish):** Given at least one completed set, when the user finishes, then only completed sets are sent, renumbered in order, with `performed_at` equal to the start time and `duration_seconds` equal to the elapsed time, up to `86400`. Exercises without a completed set are left out. The request includes `template_id` when the workout came from a template, and the notes if there are any. The title is the template name, or `Workout` for an empty one, and can be edited. If open sets remain, the button states how many sets will be saved. A completed set with an invalid value blocks the save and shows its error.
9. **AC-9 (Failed save):** Given a failed save, when the error is shown, then every set is kept and the user can retry. The elapsed time stays at the first `Finish`, unless a set is changed afterwards. Two quick presses send one request. If the reply was lost, the retry first looks for a session with the same start time and updates it, so the workout is not saved twice.
10. **AC-10 (Discard):** Given a workout in progress, when the user discards it, then a confirmation is required.
11. **AC-11 (Restart):** Given a workout in progress, when the app is closed and opened again on the same device by the same user, then the workout is restored. It is removed after saving, discarding, choosing `Sign out`, or leaving the password reset screen (which signs out), and when another user signs in. A session that expires does not remove it.
12. **AC-12 (Regression):** `workouts/new` stays the form for logging a past workout by hand. Editing and duplicating are unchanged. Starting a template keeps its rules (repetition hints, suggested weights, missing-weight warning) and the notes field; date, time, and duration are measured and can be corrected later with `Edit`. Existing `testID` values are kept on elements that still exist.
13. **AC-13 (Units):** Given a workout in progress, when the user changes the unit system, then the workout keeps the unit it started with, and the saved values in `kg` and `km` are correct.
14. **AC-14 (Accessibility):** Targets at least `44 × 44`; completed, current, and open sets are not told apart by color alone; the check-off is a checkbox named by set and exercise; the times are not announced every second; the screen is usable at `200%` text size.

## Out of Scope

- Saving rest times or per-set timestamps; any API, schema, or dependency change.
- Notifications, sound, or vibration when rest ends.
- Several workouts in progress, or syncing one across devices.
- Prompting to update the origin template; a rest length for each exercise.
- Logging a past workout from a template.
- Keeping the screen on during a workout.

## Dependencies and Constraints

- **Story / ADR dependencies:** `US-0004`, `US-0005`, `US-0029`, `US-0033`.
- **Constraints:** the restored workout holds training values, so it is stored only on the device, for one user, and never logged. On iOS and Android it is in the cache folder, which is not part of device backups. The system may clear that folder when storage runs low, and the workout is then lost.

## Approved Decisions

Approved by the user on 2026-12-27.

1. **Storage:** on iOS and Android the workout is in the cache folder, which is not backed up. In rare cases the system may clear it and AC-11 fails.
2. **Set entry:** the current rows, with the set number as the check-off button and the current set outlined.
3. **Template start:** always live. Notes stay; date and duration are measured and can be corrected later with `Edit`. A past workout cannot be logged from a template.
4. **Failed save:** the time stops at the first `Finish` and counts again if a set changes. After a lost reply, the retry first looks for a session with the same start time and updates it.
5. **Expired session:** it does not delete the workout; only `Sign out`, the sign-out of the password reset screen (amended 2026-12-27), or another user signing in does.

## Derived Tasks

- [ ] [TASK-0266](../../delivery/tasks/archive/US-0007/TASK-0266-docs-live-workout-texts.md) (`#394`): Apply the approved US-0007 text changes (PR 1/2)
- [ ] [TASK-0267](../../delivery/tasks/archive/US-0007/TASK-0267-mobile-workout-form-block-operations.md) (`#395`): Extract block operations and notes field (PR 1/2)
- [ ] [TASK-0268](../../delivery/tasks/archive/US-0007/TASK-0268-mobile-live-workout-model.md) (`#396`): Live workout model (PR 1/2)
- [ ] [TASK-0269](../../delivery/tasks/archive/US-0007/TASK-0269-mobile-live-workout-store.md) (`#397`): Live workout store (PR 1/2)
- [ ] [TASK-0270](../../delivery/tasks/archive/US-0007/TASK-0270-mobile-set-check-off.md) (`#398`): Set check-off in the exercise block (PR 1/2)
- [ ] [TASK-0271](../../delivery/tasks/archive/US-0007/TASK-0271-mobile-rest-timer.md) (`#399`): Rest timer (PR 2/2)
- [ ] [TASK-0272](../../delivery/tasks/archive/US-0007/TASK-0272-mobile-live-workout-view.md) (`#400`): Live workout view (PR 2/2)
- [ ] [TASK-0273](../../delivery/tasks/archive/US-0007/TASK-0273-mobile-live-workout-route.md) (`#401`): Live workout route (PR 2/2)
- [ ] [TASK-0274](../../delivery/tasks/archive/US-0007/TASK-0274-mobile-live-workout-entry-points.md) (`#402`): Live workout entry points (PR 2/2)
- [ ] [TASK-0275](../../delivery/tasks/archive/US-0007/TASK-0275-mobile-active-workout-pill.md) (`#403`): Active workout pill (PR 2/2)

## Definition of Ready Checklist

- [x] Tasks planned and every criterion in [DEFINITION_OF_READY.md](../../delivery/DEFINITION_OF_READY.md) satisfied before moving to `Ready`.
