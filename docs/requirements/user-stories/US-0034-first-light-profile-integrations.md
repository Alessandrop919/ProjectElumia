# US-0034: First Light Profile and Integrations

> **Note (Partially Superseded):** The consent text and the one-time acceptance are replaced by [US-0037](US-0037-health-consent-versioning.md) (versioned consent).

- **ID:** `US-0034`
- **Tracking Issue:** `#372`
- **Status:** `In Review`
- **Priority:** `High`
- **Impacted Areas:** `mobile, docs`
- **Origin / Product Vision:** [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) Sections 3.2, 3.4, 3.7
- **Related Designs / ADRs:** [DESIGN_SYSTEM.md](../../designs/DESIGN_SYSTEM.md) Sections 2, 5, 7, 10; [us-0014-samsung-health-export-import.md](../../designs/features/us-0014-samsung-health-export-import.md); [ADR-0003](../../architecture/adr/ADR-0003-health-data-archive-source-rules-consent-upload.md)

## Statement

**As a** user who sets up my account and imports my watch data
**I want** `Profile`, `Integrations`, and the health data consent to use the First Light visual language
**So that** the last signed-in screens feel like the rest of the app while every route and behavior stays as it is

## Context

`Home`, `Weekly Briefing`, `Nutrition`, and `Workouts` use First Light. The `Profile` tab and its two child screens still use the Observatory look. This story rebuilds their views. Routes, API contracts, validation limits, consent gating, and the import logic do not change. No package, endpoint, or schema change.

`Integrations` and consent have no select field: `Profile` uses it, and onboarding keeps the old one until `US-0035`.

The design preview does not draw these screens, so the layout below and the `390px` and desktop screenshots are the visual reference.

## Screen Inventory

| Screen | File | Lines today |
| :--- | :--- | ---: |
| Profile: identity, avatar, theme, preferences, integrations link, sign out | `app/(app)/profile/index.tsx` | ~870 |
| Integrations: status, import, progress, result, delete | `features/health/IntegrationsScreen.tsx` | ~330 |
| Health data consent (one screen) | `features/health/ConsentScreen.tsx` | ~90 |
| Select field (locale, timezone) | `components/SelectField.tsx` | ~370 |

About 1,660 lines. Estimate: 3 PRs.

## Layout

### Profile

```text
Profile
(avatar)  Ada Lovelace
          ada@example.com            (Regenerate)
( Style A )( Style B )( Style C )                      chip group

Appearance      [ System | Light | Dark ]
(o) umbra    ( ) betelgeuse    ( ) cassiopeia ...      swatch per theme

You
Display name     [ Ada Lovelace            ]
Locale           [ English (Italy)       v ]           select field
Timezone         [ Europe/Rome           v ]           select field
Units            [ Metric | Imperial ]
Workouts a week  [ 4 ]      Steps a day  [ 10000 ]

Integrations                                      >

[             Save changes              ]
(             Sign out                  )
```

From `960px`, avatar and appearance are on the left, preferences and actions on the right.

### Select field

```text
closed:  Label
         [ Value                          v ]

open:    bottom sheet
         Timezone
         [ Search...                     x ]
         Europe/Paris
         Europe/Rome                       *
```

### Integrations and consent

```text
(<)  Integrations

Samsung Health                     Consent given
Last import      25 Dec 2026 · 18:30
Activities       543
Archived records 31,240
[               Import                  ]
Importing 12 of 40                  (Cancel)
=========-------------------------
Exercise 3/3 · Sleep 4/10 ...
(        Delete imported data           )
```

The consent screen is a heading, the two existing paragraphs, `Accept`, and `Cancel`.

## Acceptance Criteria

1. **AC-1 (Profile):** Email, avatar with style choice and `Regenerate`, theme mode, the five themes of the active scheme as radio tiles with a sky and light swatch and the theme name, display name, locale, timezone, unit system, weekly workout target, daily step target, the `Integrations` link, `Save changes`, the saved message, the save error with retry, and `Sign out` all work as today. The avatar preview stays `80` wide.
2. **AC-2 (Drafts and preview):** Theme preview before saving, restore of the saved theme when leaving without saving, form reset from server values after a save, and server field errors are kept, those of avatar and theme included.
3. **AC-3 (Select field):** A new `SelectField` primitive shows label, value, hint, error, and disabled state. It opens a bottom sheet with a text filter for long lists, ignoring case and accents and matching label and code. Flags stay. Options are exposed as a radio group, the current one is marked by more than color, and closing without a choice keeps the value.
4. **AC-4 (Integrations):** Consent state, last import, activity and record counts, loading, empty, and retryable error states are kept. `Import` is offered on Web and Android only, with the current note on iOS.
5. **AC-5 (Import):** Without consent, `Import` opens the consent screen; on Android, accepting continues the import, and on Web the user presses `Import` again. Reading, progress by category and overall with a bar and a text value, `Cancel`, resume, superseded, error with retry, and the result counts work as today. Categories show readable names taken from the last segment, with the segment before it when two names would be equal.
6. **AC-6 (Delete):** `Delete imported data` asks in a First Light `Dialog`, is blocked while importing or when there is nothing to delete, and keeps consent and Elumia workouts. While deleting, `Import` is blocked and the button shows loading. A failed delete shows an error that can be dismissed and keeps the data on screen. A successful one resets the import state and reloads.
7. **AC-7 (Consent):** The screen states what is stored and how to delete it, saves only on `Accept`, ignores a second press while saving, and offers retry on failure.
8. **AC-8 (States):** `Skeleton` for the first load, `LoadError` that keeps loaded data, no error on `401`, and no stale response over a newer one.
9. **AC-9 (Accessibility):** Targets at least `44 × 44`, nothing conveyed by color alone, a heading on every screen and section, progress with a text value, errors announced and linked to their field, usable at `200%` text size.
10. **AC-10 (Regression):** Routes and contracts do not change. The migrated screens import nothing from `@/components`, and no colors, fonts, or type styles from `@/features/theme/tokens`; theme IDs, names, modes, and defaults are allowed. `testID` values stay on surviving elements, except under the `testID` rule below. `typecheck:mobile`, `lint:mobile`, and the mobile tests pass. The screens are checked at `390px` and desktop in `umbra` and `aphelion`, and once in the other 8 themes.

## `testID` Rule

Every `testID` stays on an element that still exists. These go with their element, and each task lists the exact values it removes:

- Observatory card wrappers and their `-code` and `-telemetry` parts.
- `profile-logo`, `profile-unit-system` (the control is `profile-unit`, so `profile-unit-metric` and `profile-unit-imperial` stay).
- The `-message` child of the old error banners: `LoadError` puts the message on the base ID.
- The theme options' active dot, if the tile marks selection another way.
- Old spinner rows are not removed: `integrations-loading` moves to the `Skeleton` container.

`SelectField` keeps the suffixes of the old field (`-label`, `-code`, `-menu`, `-search`, `-empty`, `-option-<value>`, `-error`), and `integrations-consent-tag-text` stays on the consent state text.

## Manual Checks

**Before merging PR 2:** `Integrations` and consent at `390px` and desktop in `umbra` and `aphelion`.

**Before merging PR 3:** the same for `Profile`, then `Profile`, `Integrations`, and consent once in the other 8 themes. On a real Android phone: the file picker and one import, the keyboard inside the select sheet, and how fast the timezone list opens.

## Removed

- Section codes (`SEC.01`), telemetry tags, the logo header on `Profile`, and spinners used as screen loaders.
- `ConfirmModal` and `UserAvatar`, whose last screens move here.

## Out of Scope

- Sign-in, sign-up, recovery, and onboarding (`US-0035`). `profile-setup` keeps the old `SelectField`, so that file is removed with `US-0035` or `US-0036`.
- `Disconnect` and Health Connect (`US-0018`); account deletion (`US-0010`).
- Changes to the consent text, consent versioning, or the import logic.

## Dependencies and Constraints

- `US-0029` to `US-0033`. Changes only the view of `US-0001`, `US-0002`, `US-0014`, `US-0019`, and `US-0028` targets.
- Old and new components never share a screen. New views are built apart and shown in the kit, then each screen is swapped in one task.
- `DESIGN_SYSTEM.md` Section 7 gains `Select field` (approved by the user on 2026-12-26).
- A real Android phone is needed to check the file picker, the keyboard inside the sheet, and the list of about 420 timezones.

## Approved Decisions (2026-12-26)

| # | Question | Decision |
| :--- | :--- | :--- |
| 1 | `Integrations` and consent have no select field. Is `Profile` part of the story? | Yes, as in the approved phase plan. Onboarding stays in `US-0035`. |
| 2 | The consent screen says Elumia stores the workout sessions. Since `US-0019` the import archives every category except the excluded ones, and ADR-0003 asks for consent versioning when the text widens what is stored. | A separate story, delivered before this branch reaches `main`: new text, ADR amendment, versioning, and new acceptance. The text does not change here. |
| 3 | How does the select field open? | A bottom sheet with search, as a new primitive. |
| 4 | How are the themes chosen? | Radio tiles with a sky and light swatch and the theme name. |
| 5 | How is import progress shown? | Readable category names and a simple bar local to `Integrations`. |

## Derived Tasks

<!-- Populated by scripts/task-sync.mjs create-issue -->
- [ ] [`TASK-0250`](../../delivery/tasks/archive/US-0034/TASK-0250-docs-first-light-profile-approved-texts.md) (`#373`)
- [ ] [`TASK-0251`](../../delivery/tasks/archive/US-0034/TASK-0251-mobile-select-field-primitive.md) (`#374`)
- [ ] [`TASK-0252`](../../delivery/tasks/archive/US-0034/TASK-0252-mobile-profile-theme-preview-hook.md) (`#375`)
- [ ] [`TASK-0253`](../../delivery/tasks/archive/US-0034/TASK-0253-mobile-profile-form-model.md) (`#376`)
- [ ] [`TASK-0254`](../../delivery/tasks/archive/US-0034/TASK-0254-mobile-profile-form-hook.md) (`#377`)
- [ ] [`TASK-0255`](../../delivery/tasks/archive/US-0034/TASK-0255-mobile-import-status-section.md) (`#378`)
- [ ] [`TASK-0256`](../../delivery/tasks/archive/US-0034/TASK-0256-mobile-replace-health-consent.md) (`#379`)
- [ ] [`TASK-0257`](../../delivery/tasks/archive/US-0034/TASK-0257-mobile-replace-integrations-screen.md) (`#380`)
- [ ] [`TASK-0258`](../../delivery/tasks/archive/US-0034/TASK-0258-mobile-profile-theme-tiles.md) (`#381`)
- [ ] [`TASK-0259`](../../delivery/tasks/archive/US-0034/TASK-0259-mobile-profile-avatar-section.md) (`#382`)
- [ ] [`TASK-0260`](../../delivery/tasks/archive/US-0034/TASK-0260-mobile-profile-preferences-section.md) (`#383`)
- [ ] [`TASK-0261`](../../delivery/tasks/archive/US-0034/TASK-0261-mobile-replace-profile-screen.md) (`#384`)

## Definition of Ready Checklist

- [x] The five decisions above are resolved (2026-12-26).
- [x] Story, tasks, and document changes approved by the user (2026-12-26).
- [x] Satisfies every criterion in [DEFINITION_OF_READY.md](../../delivery/DEFINITION_OF_READY.md).
