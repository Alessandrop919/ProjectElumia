# TASK-0065: Docs: Quantitative Task Size Thresholds and Leaner Task Templates

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0065`
- **Tracking Issue:** `#102`
- **Parent User Story:** `N/A (direct user request)`
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `docs`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `none`

## Technical Objective

Make task size binding and measurable, and drop routine fields from the task template and Issue form (agent setup audit, `2026-12-18`, items 9, 10, 14, 15):

1. [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) item `11`: a task is split during planning when its estimate exceeds ANY of: 1 area; 5 files created or modified (tests excluded); ~300 changed lines (tests excluded); 1 new public interface (endpoint, exported component, table); 4 files to read beyond the area `AGENTS.md` (cite headings or line ranges, never whole design docs); 5 Execution Plan steps. Use a compact table.
2. [TASK_TEMPLATE.md](../../../../templates/TASK_TEMPLATE.md): remove `Assigned Role`; add `- **Size estimate:** \`<files> files / ~<lines> lines\`` to the header block; remove the first two `Operational Checklist` items (DoR / DoD restate the Status line) and keep only the review verdict line, renaming the section `Review`; mark `Risks and Rollback` as omittable for docs-only tasks.
3. [`.github/ISSUE_TEMPLATE/task.yml`](../../../../../.github/ISSUE_TEMPLATE/task.yml): keep `task_path`, `parent_story`, `area`, `dependencies`; replace the `objective`, `file_scope` and `verification` textareas with one required single-line `summary` input, so the Issue holds a link and a summary, never a second editable copy of the spec.

## File Scope

- **Files to read before starting:** the three files below; [REVIEW_RUBRIC.md](../../../REVIEW_RUBRIC.md) only if the review verdict wording needs it
- **Files to create / modify:**
  - Modify `docs/delivery/DEFINITION_OF_READY.md`
  - Modify `docs/templates/TASK_TEMPLATE.md`
  - Modify `.github/ISSUE_TEMPLATE/task.yml`
- **Files NOT to touch:** existing task files (no retroactive edits), `.agents/skills/**` (planner changes are `TASK-0070`), `docs/delivery/AGENT_WORKFLOW.md`

## Execution Plan

1. Rewrite DoR item `11` with the threshold table; keep it harness-neutral (no model or tool names).
2. Edit the task template header, the checklist section and the rollback note.
3. Slim the Issue form as described; keep the leading markdown block pointing to the canonical file.

## Verification and Test Plan

- **Commands to run:** no test suite applies (docs and form config). Read `task.yml` back and confirm its YAML structure (indentation, `id` uniqueness, `validations`); check every relative link in the two Markdown files resolves (`Test-Path` on each target).
- **Expected verification outcomes:** DoR `11` lists all six limits; the template has no `Assigned Role` and has `Size estimate`; `task.yml` has exactly five fields (`task_path`, `parent_story`, `area`, `dependencies`, `summary`).

## Security and Data Impact

- **Data / Auth / Storage:** none
- **Dependencies introduced:** none

## Risks and Rollback

- **Known risks:** existing task files keep the old fields; harmless, they are not edited retroactively.
- **Rollback strategy:** revert the three files.

## Operational Checklist (DoR / DoD)

- [ ] Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start (including any human approvals required by [AGENTS.md](../../../../../AGENTS.md)).
- [ ] Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- [x] Independent review verdict: `PASS — no Must fix; Should fix (runner SKILL.md step 5.1 still names the removed Operational Checklist) deferred to TASK-0070`.
