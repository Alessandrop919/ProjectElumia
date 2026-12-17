# Definition of Done (`DEFINITION_OF_DONE.md`)

A Task or User Story may be marked `Done` only when all applicable criteria below are verified against the actual repository state.

## Mandatory Criteria

1. **Acceptance criteria satisfied:** every acceptance criterion defined in the User Story and Task is met and verifiable.
2. **Project instructions respected:** changes comply with root [AGENTS.md](../../AGENTS.md) (including the English-only repository standard) and any applicable area `AGENTS.md` ([apps/mobile/AGENTS.md](../../apps/mobile/AGENTS.md), [apps/api/AGENTS.md](../../apps/api/AGENTS.md), [supabase/AGENTS.md](../../supabase/AGENTS.md)).
3. **Scope respected:** no unrequested edits outside agreed files; no out-of-scope product logic or infrastructure (including unapproved Redis, dedicated workers, or microservices).
4. **Dependency governance respected:** any new or updated dependencies were approved by the user and installed with the mandated area tool (`pnpm` at root, `npx expo install` in `apps/mobile/`, `uv` in `apps/api/`).
5. **Technical verification executed and reported truthfully:**
   - all checks mandated by the modified area's `AGENTS.md` ([apps/mobile/AGENTS.md](../../apps/mobile/AGENTS.md) including `npx jest`, [apps/api/AGENTS.md](../../apps/api/AGENTS.md), [supabase/AGENTS.md](../../supabase/AGENTS.md)) and [packages/api-client/README.md](../../packages/api-client/README.md) (`@elumia/api-client` build/typecheck when applicable) were run after the final edit;
   - every executed check passed without weakened or skipped assertions;
   - new non-trivial or risky logic (complex branches, parsers, auth/RLS, data writes, bug fixes) includes at least one targeted test that fails when the logic breaks — exercising boundary values (empty, zero, just below/above limits) — without adding cosmetic tests for trivial changes;
   - if a test suite is not yet configured for an area, no automatic or interactive dependency installation was triggered, and its absence is stated explicitly in the final report.
6. **Security and data hygiene:** no `.env` file, secret, token, or scratch artifact was added or exposed; input validation and least-privilege authorization rules are respected.
7. **Independent review completed:** substantive design, code, or documentation changes underwent independent review in an isolated context, and all blocking findings were resolved.
8. **Documentation aligned:** [docs/INDEX.md](../INDEX.md) lists any new, moved, or deprecated permanent document (tasks excluded); impacted EGM `README.md` contracts are updated; User Story/Task/ADR statuses are updated in their own files.
9. **Git state verified:** `git status` shows only expected changes; no autonomous `git commit`, `git push`, or history mutation was executed without explicit user instruction.
