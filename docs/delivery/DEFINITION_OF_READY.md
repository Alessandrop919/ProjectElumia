# Definition of Ready (`DEFINITION_OF_READY.md`)

A User Story or Task may enter implementation only when it satisfies every criterion below. If one or more items are missing, the item remains in `Draft` or `Blocked` until clarified with the user.

## Common Requirements (User Stories and Tasks)

1. **Origin and approval:** the requirement or objective derives from an explicit user request or approval (anchored to `docs/product/PRODUCT_BRIEF.md` for product features); no feature or domain entity has been inferred or invented by agents.
2. **Clarity and verifiability:** the objective is stated unambiguously with objective, testable acceptance criteria.
3. **Defined scope:** both in-scope items and explicit exclusions (*Out of Scope*) are documented.
4. **Alignment with initial stack and exclusions:** the solution fits the approved stack (React Native/Expo/TypeScript, Python/FastAPI, Supabase PostgreSQL/Auth/Storage) and requires no component outside the initial stack unless an `Accepted` ADR already authorizes it.
5. **Architectural decisions resolved:** cross-cutting design choices and constraints are already documented and approved (design doc or `Accepted` ADR), leaving no open design decisions to the implementer.
6. **Dependencies unblocked:** prerequisite tasks, API contracts, or database migrations are completed or explicitly sequenced.
7. **Security and data assessed:** impacts on authentication, authorization, PostgreSQL RLS, Supabase Storage policies, input validation, and secret handling are identified.

## Additional Requirements for Technical Tasks

8. **Files and boundaries mapped:** files to read, files to create/edit, and applicable area `AGENTS.md` files (e.g., [apps/mobile/AGENTS.md](../../apps/mobile/AGENTS.md)) are explicitly listed.
9. **Verification plan defined:** expected test, lint, and typecheck commands are specified (or any unconfigured verification suite is explicitly noted).
10. **Human approval for new dependencies or schema/security changes:** if the task introduces or upgrades dependencies or modifies schemas/security configurations, explicit user approval has already been obtained per [AGENTS.md](../../AGENTS.md).
11. **Small task size:** the task has a single verifiable objective and its estimate stays within every limit below. A task whose estimate exceeds ANY limit is split during planning.

    | Dimension | Limit |
    | :--- | :--- |
    | Areas touched (`supabase`, `apps/api`, `packages/api-client`, `apps/mobile`, `docs`) | 1 |
    | Files created or modified (tests excluded) | 5 |
    | Changed lines (tests excluded) | ~300 |
    | New public interfaces (endpoint, exported component, table) | 1 |
    | Files to read beyond the area `AGENTS.md` (cite headings or line ranges, never whole design docs) | 4 |
    | Execution Plan steps | 5 |

    Exception: a task that changes the API contract also regenerates `packages/api-client/openapi.json` and `src/generated/` in the same task, and updates the route and SDK lists in [packages/api-client/README.md](../../packages/api-client/README.md). These files do not count toward the area, file, or line limits, and the task runs that README's checks too. Hand-written client changes still belong to a separate `packages/api-client` task.
