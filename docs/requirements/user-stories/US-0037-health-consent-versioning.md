# US-0037: Versioned Health Data Consent

- **ID:** `US-0037`
- **Tracking Issue:** `#388`
- **Status:** `In Review` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Priority:** `High`
- **Impacted Areas:** `supabase, api, api-client, mobile, docs`
- **Origin / Product Vision:** [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) Section 3.7; [US-0034](US-0034-first-light-profile-integrations.md) decision 2 (2026-12-26)
- **Related Designs / ADRs:** [ADR-0003](../../architecture/adr/ADR-0003-health-data-archive-source-rules-consent-upload.md) (Decision 4, amended by this story), [US-0014](US-0014-samsung-health-export-import.md), [US-0019](US-0019-full-health-data-archive.md)

## Statement

**As a** user who imports my Samsung Health data
**I want** the consent screen to say what Elumia really stores, and to accept that text
**So that** I agree to the import knowing what it covers

## Context

The consent text of `US-0014` names workout sessions only. Since `US-0019` the import archives every category except the excluded ones. ADR-0003 requires consent versioning when the text widens what is stored. The app is not in production: no transition for earlier acceptances is needed. This story must reach `main` together with the First Light branch.

## Acceptance Criteria

1. **AC-1 (Text):** The consent screen shows the version 2 text below, with `Accept` and `Cancel`.
2. **AC-2 (Version recorded):** Accepting stores one row per user and version with its acceptance time. Rows are never updated or deleted, except by account deletion. Accepting the same version twice keeps the first time.
3. **AC-3 (Version sent):** `PUT /v1/health/consent` requires `{"version": 2}`, the version of the text shown. A missing body or another version returns `422` and stores nothing.
4. **AC-4 (New acceptance):** A user who accepted only version 1 is shown as `Consent not given`, and `Import` opens the consent screen.
5. **AC-5 (Gate):** Without a version 2 acceptance, every health import request returns `403 health_consent_required` before parsing or writing, and RLS rejects `INSERT` and `UPDATE` on `app.health_records`.
6. **AC-6 (Unchanged):** `Delete imported data` keeps all acceptances. Reading and deleting health data, the Weekly Briefing, and every non-health feature work without consent.
7. **AC-7 (Isolation):** A user reads and inserts only their own acceptances.
8. **AC-8 (Regression):** OpenAPI has no drift; `@elumia/api-client` builds; API, RLS integration, and mobile tests pass.

## Consent text, version 2

> **Health data consent**
>
> Elumia stores a copy of the health data in your Samsung Health export in a private archive linked to your account: workouts with their GPS routes and heart rate, heart rate, sleep and snoring, heart rate variability, blood oxygen, breathing rate, skin temperature, stress, steps and movement, food and nutrition, and any other health category in the export, with the original records.
>
> Elumia uses this data to show your workouts and to calculate the Recovery score in your Weekly Briefing. Other users cannot see it.
>
> Elumia does not store the export file, app settings, badges, social data, reports, food favorites, your Samsung Health profile, ECG, or Health Monitor data.
>
> You can delete everything you imported at any time with Delete imported data in Profile, Integrations. Your Elumia workouts are not affected. Without this consent nothing is imported, and the rest of Elumia works as usual.

`[ Accept ]` `( Cancel )`

## Out of Scope

- Withdrawing consent (`Delete imported data` stays the way to remove data).
- Transition or data cleanup for version 1 acceptances.
- Health Connect (`US-0018`): it must raise the consent version if its text widens what is stored.
- Changes to parsers, excluded categories, the Weekly Briefing, and account deletion (`US-0010`).

## Dependencies and Constraints

- `US-0034` merged; ADR-0003 amendment approved.
- **Schema and RLS change:** approved by the user on 2026-12-26. No new package.
- The migration and the API change ship in the same PR: the old `ON CONFLICT (user_id)` insert fails on the new primary key.
- The required version appears in the RLS policies, the API, and the mobile text. Each new version needs a migration and both constants.

## Derived Tasks

All tasks ship in one PR into `feat/frontend-overhaul`.
- [ ] [`TASK-0262`](../../delivery/tasks/archive/US-0037/TASK-0262-docs-health-consent-versioning-texts.md) (`#389`)
- [ ] [`TASK-0263`](../../delivery/tasks/archive/US-0037/TASK-0263-supabase-health-consent-version.md) (`#390`)
- [ ] [`TASK-0264`](../../delivery/tasks/archive/US-0037/TASK-0264-api-health-consent-version.md) (`#391`)
- [ ] [`TASK-0265`](../../delivery/tasks/archive/US-0037/TASK-0265-mobile-health-consent-version.md) (`#392`)

## Definition of Ready Checklist

- [x] Satisfies every criterion in [DEFINITION_OF_READY.md](../../delivery/DEFINITION_OF_READY.md) prior to transitioning to `Ready`.
