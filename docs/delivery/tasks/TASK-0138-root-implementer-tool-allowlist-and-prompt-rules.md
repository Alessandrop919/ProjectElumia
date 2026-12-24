# TASK-0138: Root: Tool Allowlist and Prompt Rules for `area-implementer`

- **ID:** `TASK-0138`
- **Tracking Issue:** `#218`
- **Parent User Story:** `N/A (direct user request)`
- **Status:** `Ready` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `root`
- **Dependencies:** `none`
- **Size estimate:** `1 files / ~5 lines`

## Technical Objective

`area-implementer` declares no `tools`, so every spawn loads all tools and starts at 50-70k tokens, against ~13k for `independent-reviewer`. On `2026-12-24` its 17 runs used only `Bash`, `Edit`, `Read`, `Grep`, `Write`, and `Glob`. Restrict it to those six and add two prompt rules for the most repeated review findings: missing boundary tests (`TASK-0111`, `0119`, `0132`, `0135`) and whole design documents read despite cited line ranges.

## File Scope

- **Files to read before starting:** `.claude/agents/area-implementer.md`, `.claude/agents/independent-reviewer.md` (lines 1-18)
- **Files to create / modify:** `.claude/agents/area-implementer.md`
- **Files NOT to touch:** `docs/operations/harness/claude-code.md` (`TASK-0152`), `scripts/agent-audit/**` (`TASK-0139` to `TASK-0141`)

## Execution Plan

1. Add `tools: Read, Grep, Glob, Edit, Write, Bash` to the frontmatter, after `description`. Leave the hook matcher unchanged: matching unavailable tools is harmless and keeps the guard complete if the list grows.
2. Add to the prompt body: "Read only the design line ranges the task cites, never the whole document."
3. Add to the prompt body: "For every numeric or date limit, test the exact limits and the values just outside them, one invalid field at a time."

## Verification and Test Plan

- **Commands to run:** `node scripts/verify-governance.mjs`, `node --test scripts/`.
- **Expected verification outcomes:** both pass. Smoke test: the next real `area-implementer` spawn completes with the six tools and its first-turn token count is recorded in the handoff for `TASK-0152`; if none runs in the session, report it as not checked. An agent file edited mid-session may need a new session to take effect.

## Security and Data Impact

- **Data / Auth / Storage:** none. Reduces the agent's tool surface; the scope guard hook stays registered.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** a future task may need another tool (for example a browser); extend the list then.
- **Rollback strategy:** remove the `tools` line.

## Review

- [ ] Independent review verdict: `[PASS | BLOCKED — summary of resolved findings]`.
