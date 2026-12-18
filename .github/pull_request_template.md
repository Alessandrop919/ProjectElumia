## Summary

<!-- Briefly describe what this PR changes and why. -->

## Related Tracking

<!-- Link the approved User Story (`US-NNNN`), Task (`TASK-NNNN`), or ADR if applicable. -->
- User Story / Task:
- ADR (if applicable):
<!-- One line per task Issue so merge closes it. -->
- Closes #N

## Tasks

<!-- One line per task: `TASK-NNNN` — review verdict. -->
- `TASK-NNNN` — PASS / BLOCKED (summary)

## Areas Touched

- [ ] `apps/mobile/`
- [ ] `apps/api/`
- [ ] `supabase/`
- [ ] `packages/api-client/`
- [ ] `docs/` / governance / tooling

## Verification

<!-- List only checks actually executed after the final edit and their observed results. -->
- [ ] `apps/mobile/`: `npx tsc --noEmit`, `npx expo lint`, and `npx jest` per `apps/mobile/AGENTS.md` (or N/A)
- [ ] `apps/api/`: `uv run ruff check`, `uv run pytest -rs`, and OpenAPI `--check` per `apps/api/AGENTS.md` (or N/A)
- [ ] `packages/api-client/`: `pnpm --filter @elumia/api-client run build` and `typecheck` per `packages/api-client/README.md` (or N/A)
- [ ] `supabase/`: local `supabase db reset` + RLS integration checks per `supabase/AGENTS.md` (or N/A)

## Checklist

- [ ] Changes stay strictly within the approved task scope.
- [ ] Repository-wide English standard is respected across all modified files.
- [ ] No secrets, `.env` files, or temporary/scratch files are included.
- [ ] Independent review completed (for substantive code, schema, or design changes).
- [ ] `docs/INDEX.md` lists any new, moved, or deprecated permanent document, and impacted `README.md` contracts are updated, if applicable.
