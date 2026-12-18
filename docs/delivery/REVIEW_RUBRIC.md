# Independent Review Rubric (`REVIEW_RUBRIC.md`)

Fixed instructions for every isolated independent reviewer of a completed change. The orchestrator points the reviewer to this file instead of restating these rules; the review inputs (task file, diff, check output) are defined in [AGENT_WORKFLOW.md](AGENT_WORKFLOW.md) and the task runner skill. Completion criteria live in [DEFINITION_OF_DONE.md](DEFINITION_OF_DONE.md).

## Scope of Inspection

- Inspect the callers of any changed signature, return value, or behavior, not only the diff.
- When `supabase/migrations/` is touched, explicitly verify the Schema, RLS & Postgres checklist in [supabase/AGENTS.md](../../supabase/AGENTS.md).

## Audit Priority Order

1. Bug & boundary edge cases
2. Security & data loss
3. Concurrency / scale
4. Missing test on risky logic
5. Performance
6. Lean / YAGNI

## No Case, No Finding

- Every finding must include a concrete failure or risk case (`file:line`), the minimal fix, and the impact if skipped.
- No style taste and no vague "consider" remarks.
- Treat a valid `shortcut:` comment whose stated limit is not exceeded as a deliberate decision, not a defect.

## Decisions Already Made

On review round 2 and later, the orchestrator passes a `Decisions already made` list of findings previously rejected as proven *false positive* or *intended* (backed by code, ADR, or spec). Do not re-raise them without a new concrete case.

## Report Format

Number findings `1..N` and group them into:

- **`Must fix`**: blocking.
- **`Should fix`**: blocking when in scope for missing risky tests or clear duplication / dead code.
- **`Nice to have`**: non-blocking, surfaced in the final handoff.

End with a `Not checked:` line if anything relevant could not be verified.
