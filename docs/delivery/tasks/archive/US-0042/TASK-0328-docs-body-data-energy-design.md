# TASK-0328: Docs: design of body data and energy rules

- **ID:** `TASK-0328`
- **Tracking Issue:** `#477`
- **Parent User Story:** `US-0042` (`#446`)
- **Status:** `Done`
- **Area / Workspace:** `docs`
- **Dependencies:** `none`
- **Size estimate:** `2 files / ~180 lines`
- **Planned PR:** 1/3

## Technical Objective

Write the technical design of body data, suggested targets, and estimated calories burned, with every formula, range, and limit.

Story: [US-0042](../../../../requirements/user-stories/US-0042-body-data-suggested-targets.md).

## File Scope

- **Files to read before starting:** [US-0042](../../../../requirements/user-stories/US-0042-body-data-suggested-targets.md); [US-0043](../../../../requirements/user-stories/US-0043-session-report.md) AC-5; `supabase/AGENTS.md` checklist; `docs/designs/features/us-0028-weekly-observatory-briefing.md` (format)
- **Files to create / modify:** `docs/designs/features/us-0042-body-data.md` (new), `docs/INDEX.md`
- **Files NOT to touch:** any code; any document not listed

## Execution Plan

1. Specify the table: columns, ranges, checks, grants, and owner-only policies.
2. Suggestion: Mifflin-St Jeor, activity factors, goal change, macro split, rounding, a lower limit for calories, and the age rule. Show worked examples, including no sex given.
3. Calories burned: MET values from the 2024 Compendium of Physical Activities with their codes, effect of the average RPE, sessions with both strength and cardio, and rounding.
4. Cite a source for every number. List what the texts must say about estimates and medical advice.
5. Stop for the user's approval of the numbers and the schema.

## Verification and Test Plan

- **Commands to run:** `node scripts/verify-governance.mjs`
- **Expected verification outcomes:** `node scripts/verify-governance.mjs` passes. The user approves the design before `TASK-0329` starts.

## Security and Data Impact

- **Data / Auth / Storage:** none
- **Dependencies introduced:** `none`

## Review

- [x] Independent review verdict: `PASS` (Round 2; Round 1 `BLOCKED` on 1 `Must fix` in `[Ref 2]` PAL attribution + 4 `Nice to have` items, all resolved and verified in Round 2)
