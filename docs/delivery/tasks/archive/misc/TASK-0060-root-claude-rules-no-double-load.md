# TASK-0060: Root: Stop `.claude/rules/` From Re-reading Area `AGENTS.md` Already in Context

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0060`
- **Tracking Issue:** `#96`
- **Parent User Story:** `N/A (direct user request)`
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `root`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `none`

## Technical Objective

Claude Code already loads a subdirectory `AGENTS.md` when a file there is opened with the Read tool (https://code.claude.com/docs/en/memory, section `When Claude Code reads AGENTS.md`). The three path-scoped rules then tell Claude to read the same file "in full", loading it twice. Reword each rule so Claude reads the area `AGENTS.md` only when it is not already in context, which happens when a file is created or edited without a prior Read.

## File Scope

- **Files to read before starting:** `.claude/rules/api.md`, `.claude/rules/mobile.md`, `.claude/rules/supabase.md`; [harness/claude-code.md](../../../../operations/harness/claude-code.md) section `Adapter Layer`
- **Files to create / modify:**
  - Modify `.claude/rules/api.md`, `.claude/rules/mobile.md`, `.claude/rules/supabase.md` (body only; keep `paths` frontmatter)
- **Files NOT to touch:** area `AGENTS.md` files, root `AGENTS.md`

## Execution Plan

1. Replace the body of each rule with one sentence of the form: "If `<area>/AGENTS.md` is not already in your context, read it in full before creating or editing files here, and follow it."

## Verification and Test Plan

- **Commands to run:** none configured for `.claude/`; check frontmatter is unchanged with `git diff --stat` and `git diff .claude/rules/`.
- **Expected verification outcomes:** only the body line of each file changed; `paths` globs identical.

## Security and Data Impact

- **Data / Auth / Storage:** none
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none beyond wording.
- **Rollback strategy:** revert the three files.

## Operational Checklist (DoR / DoD)

- [x] Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start (including any human approvals required by [AGENTS.md](../../../../../AGENTS.md)).
- [x] Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- [x] Independent review verdict: `PASS` (no blocking findings; 2 non-blocking notes on wording).
