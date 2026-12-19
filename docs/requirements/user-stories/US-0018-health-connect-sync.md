# US-0018: Health Connect Continuous Sync

- **ID:** `US-0018`
- **Tracking Issue:** `pending`
- **Status:** `Draft` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Priority:** `Medium`
- **Impacted Areas:** `api, api-client, mobile, docs` (`supabase` only if the technical design requires a schema change)
- **Origin / Product Vision:** [docs/product/PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) — Section 1 (Phase 9) and Section 3.7 (*Health Data Integration*)
- **Related Designs / ADRs:** [US-0014](US-0014-samsung-health-export-import.md), ADR-0003 (pending), a US-0018 technical design (pending); [ADR-0002](../../architecture/adr/ADR-0002-session-persistence-web-client-contract.md) (`Accepted`)

## Statement

**As an** authenticated ProjectElumia user on Android who records health data with a Samsung Galaxy Watch
**I want** Elumia to read my new Samsung Health data from Health Connect
**So that** my archive stays current without importing a new export every time

## Context

Samsung Health writes new and updated data to Android Health Connect once the user connects them. Elumia reads it with `react-native-health-connect`, which needs an Android development build. Health Connect usually lacks the history written before the connection, so the export import (`US-0014`, `US-0019`) remains the source for older data, and Health Connect wins where both channels hold the same data type.

## Acceptance Criteria

Every criterion must be objectively verifiable through automated tests or inspection:

1. **AC-1 (Connect):** Given an Android user with health data consent, when they select `Connect` for Health Connect in `Integrations`, then the app requests read permission for the data types defined in the technical design and the permission to read history older than 30 days. If Health Connect is missing or unsupported, the screen explains how to install or update it.
2. **AC-2 (Partial or denied permission):** Given a user who denies some or all permissions, when the sync runs, then only granted types are read, and `Integrations` lists the missing types with a way to grant them.
3. **AC-3 (When sync runs):** Given a connected user, when the app is opened, including a return from the background, or the user selects `Sync now`, then a sync runs. No sync runs in the background. A sync already running is not started twice.
4. **AC-4 (Source filter):** Given Health Connect records, when they are read, then only records written by Samsung Health are sent to the API.
5. **AC-5 (First sync):** Given a first sync, when it runs, then all history Health Connect holds for the granted types is read and archived, in chunks within the limits of `US-0019`.
6. **AC-6 (Mirroring):** Given records already synced, when they are changed or deleted in Samsung Health and a later sync runs, then the archive and External Activities reflect the change or the deletion.
7. **AC-7 (Overlap with the export):** Given data from both channels, when the archive is read, then for each data type Health Connect records win, export records are kept only before the oldest Health Connect record of the same type, and workout sessions near that boundary are deduplicated by normalized activity type and start time within two minutes, as stated in [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) Section 3.7.
8. **AC-8 (External Activities):** Given synced workout sessions, when the history loads, then they appear as External Activities exactly as in `US-0014`, using the same normalized activity types, with Health Connect types mapped as defined in the technical design.
9. **AC-9 (Disconnect):** Given a connected user, when they select `Disconnect`, then syncing stops, archived data is kept, and `Integrations` shows the disconnected state with a link to revoke permissions in Health Connect. `Delete imported data` keeps the behavior of `US-0014` AC-14.
10. **AC-10 (Status):** Given `Integrations`, when it loads, then it shows the connection state, the time of the last successful sync, and the last error, if any.
11. **AC-11 (Isolation and deletion):** Given synced records, when any user reads them or the owner deletes imported data or the account, then `US-0014` AC-14 and AC-15 hold. The sync is the only additional update and delete path, limited to the caller's own Samsung Health records.
12. **AC-12 (Platforms):** Given iOS or Web, when the user opens `Integrations`, then Health Connect is shown as Android-only and synced data remains visible read-only.
13. **AC-13 (Contract and regression):** Given the completed story, when the checks mandated by the impacted areas run, then the OpenAPI export has no drift, `@elumia/api-client` builds, and API, RLS integration, and mobile tests pass, and a manual check on an Android development build with a Galaxy Watch passes. The export import behaves as before.

## Out of Scope

- Background sync and writing data to Health Connect or Samsung Health.
- Sources other than Samsung Health.
- The Samsung Health Data SDK and a Wear OS app.
- Views of the synced data beyond External Activities — `US-0015`, `US-0016`, `US-0017`.

## Dependencies and Constraints

- **Story / ADR dependencies:** `US-0014` (`Done`); `US-0019` for the chunk limits, or the US-0018 design defines them; ADR-0003 (`Accepted`).
- **Technical and security constraints:**
  - Approved new dependency: `react-native-health-connect`, with its Expo config plugin. Any other dependency needs separate approval.
  - Health Connect permissions require an Android development build; Expo Go is not supported.
  - Before any public release, the Google Play health permissions declaration and privacy policy must be completed.
  - Any schema change requires explicit human approval before a migration is written.
  - Health data is never logged, never placed in URLs, and never sent anywhere other than the Elumia API.

## Open Points for Technical Design

- The Health Connect data types requested and their mapping to archive data types and normalized activity types.
- How changes and deletions are detected: Health Connect change tokens, a re-read window, or both.
- How the oldest Health Connect record per data type is tracked for the overlap rule.

## Derived Tasks

Planned decomposition, to be created by the task planner once the story is `Ready`. Each task touches one area and stays near 300 changed lines, tests excluded:

1. US-0018 technical design (`docs`).
2. Health Connect record ingestion, mirroring, and overlap rule endpoints, with tests (`apps/api`).
3. OpenAPI export and `@elumia/api-client` regeneration (`packages/api-client`).
4. Health Connect dependency, permissions, and config plugin setup (`apps/mobile`).
5. Sync on foreground and `Sync now`, with chunked upload (`apps/mobile`).
6. `Integrations` connect, disconnect, and status (`apps/mobile`).
7. EGM `README.md` contracts and `docs/INDEX.md` sync (`docs`).

## Definition of Ready Checklist

- [x] Product scope approved in [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) (Section 3.7).
- [x] Testable acceptance criteria and explicit *Out of Scope* defined.
- [ ] `US-0014` `Done`, ADR-0003 `Accepted`, and the US-0018 technical design approved with the open points above resolved.
- [ ] Satisfies every criterion in [DEFINITION_OF_READY.md](../../delivery/DEFINITION_OF_READY.md) prior to transitioning to `Ready`.
