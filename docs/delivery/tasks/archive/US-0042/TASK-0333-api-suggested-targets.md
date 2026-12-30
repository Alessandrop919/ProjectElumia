# TASK-0333: API: suggest daily targets

- **ID:** `TASK-0333`
- **Tracking Issue:** `#482`
- **Parent User Story:** `US-0042` (`#446`)
- **Status:** `Done`
- **Area / Workspace:** `apps/api`
- **Dependencies:** `TASK-0332`
- **Size estimate:** `4 files / ~200 lines`
- **Planned PR:** 2/3

## Technical Objective

Add `GET /v1/nutrition/targets/suggestion`: a suggestion with the values behind it, or what is missing (AC-5 to AC-8).

Story: [US-0042](../../../../requirements/user-stories/US-0042-body-data-suggested-targets.md).

## File Scope

- **Files to read before starting:** `apps/api/AGENTS.md`; `docs/designs/features/us-0042-body-data.md` (suggestion); `apps/api/src/api/routers/nutrition_diary.py` (targets); `apps/api/src/api/schemas/nutrition.py` (target limits)
- **Files to create / modify:** `apps/api/src/api/services/energy.py` (new), `apps/api/src/api/routers/nutrition_diary.py`, `apps/api/src/api/schemas/nutrition.py`, `apps/api/src/api/README.md`; tests `apps/api/tests/test_energy.py` (new), `apps/api/tests/test_nutrition_diary.py`; regenerated `packages/api-client/openapi.json` and `src/generated/`, plus its README lists if they change
- **Files NOT to touch:** `supabase/`, `apps/mobile/`, `docs/`

## Execution Plan

1. Write the formulas as pure functions in `energy.py`.
2. Return one of three results: a suggestion, the missing fields, or not available because of age.
3. Compute the age in `profiles.timezone` from the birth year, as the design states.
4. Never write targets. Regenerate the client and update the contract.

## Verification and Test Plan

- **Commands to run:** from `apps/api/`: `uv run ruff check`, `uv run pytest -rs`, `uv run python scripts/export_openapi.py --check`; the checks of `packages/api-client/README.md`
- **Expected verification outcomes:** Tests check the worked examples of the design, no sex given, each missing value, ages 17 and 18, and the lower limit. The result always fits the limits of saved targets.

## Security and Data Impact

- **Data / Auth / Storage:** reads and writes only the caller's data through JWT checks and RLS; inputs are validated.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none beyond the regressions the tests cover.
- **Rollback strategy:** revert the commit of this task and of the tasks that depend on it.

## Review

- [x] Independent review verdict: `PASS`
