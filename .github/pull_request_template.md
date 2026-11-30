## Summary

<!-- Briefly describe what this PR changes and why. -->

## Related Tracking

<!-- Link the approved User Story (`US-NNNN`), Task (`TASK-NNNN`), or ADR if applicable. -->
- User Story / Task:
- ADR (if applicable):

## Areas Touched

- [ ] `apps/mobile/`
- [ ] `apps/api/`
- [ ] `supabase/`
- [ ] `packages/api-client/`
- [ ] `docs/` / governance / tooling

## Verification

<!-- List only checks actually executed after the final edit and their observed results. -->
- [ ] `apps/mobile/`: `npx tsc --noEmit` and `npx expo lint` (or N/A)
- [ ] `apps/api/`: `uv run pytest` and `uv run ruff check` (or N/A)
- [ ] `supabase/`: local SQL/migration checks (or N/A)

## Checklist

- [ ] Changes stay strictly within the approved task scope.
- [ ] Repository-wide English standard is respected across all modified files.
- [ ] No secrets, `.env` files, or temporary/scratch files are included.
- [ ] Independent review completed (for substantive code, schema, or design changes).
- [ ] `docs/INDEX.md` and impacted `README.md` contracts updated if applicable.
