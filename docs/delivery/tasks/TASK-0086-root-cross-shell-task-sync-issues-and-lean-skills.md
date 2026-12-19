# TASK-0086: Root: Cross-Shell Issue/Sub-Issue CLI in `task-sync.mjs` & Lean Task Planner/Runner Skills

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0086`
- **Tracking Issue:** `#128`
- **Parent User Story:** `N/A (direct user request)`
- **Status:** `In Review` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `root`
- **Dependencies:** `TASK-0084, TASK-0085`
- **Size estimate:** `5 files / ~180 lines`

## Technical Objective

Eliminate PowerShell-only syntax in the canonical planner skill, remove duplicated `AGENTS.md` prompt boilerplate in the runner skill, and make both skills work identically in Antigravity (PowerShell) and Claude Code (`Bash`) (multi-harness audit, `2026-12-19`):

1. **Extend `scripts/task-sync.mjs` (+ `scripts/task-sync.test.mjs`) with cross-shell Issue creation & sub-issue linking:**
   - Add `node scripts/task-sync.mjs create-issue <TASK-NNNN|US-NNNN> <draft|ready|blocked> --summary "<one-line summary>" [--dry-run]`:
     - Reads the canonical Markdown file (`docs/delivery/tasks/TASK-NNNN-*.md` or `docs/requirements/user-stories/US-NNNN-*.md`) to derive title, area label(s), parent story (`#M`), and dependencies.
     - Creates the GitHub Issue (`gh issue create`), adds it to `Project #1` (`gh project item-add 1 --owner Alessandrop919 --url ...`), backfills `` - **Tracking Issue:** `#N` `` in the canonical Markdown file, sets the Project `Status` field, and — when a task has a numeric Parent User Story `#M` — attaches the task as a native GitHub sub-issue via GraphQL `addSubIssue` (passed via Node `input:` stdin, zero shell quoting!) and updates/checks the parent story's `Derived Tasks` link.
     - `--dry-run` performs zero network calls and zero file writes, printing the planned actions.
2. **Slim `.agents/skills/github-task-planner/SKILL.md`:**
   - Replace the 35 lines of PowerShell-only `gh issue create` + GraphQL `ConvertTo-Json` blocks in Steps 4–5 with the single cross-shell `node scripts/task-sync.mjs create-issue ...` command.
   - Use unambiguous repository-root paths in prose alongside valid links.
3. **Slim `.agents/skills/github-task-runner/SKILL.md` and align `.claude/skills/{github-task-planner,github-task-runner}/SKILL.md`:**
   - Trim the implementer prompt checklist in Step 3 so it passes only task-specific inputs (`task file`, `area AGENTS.md`, impacted `README.md` contracts, cited design/story heading/line ranges, `File Scope`) and references root `AGENTS.md` + `AGENT_WORKFLOW.md#handoff-rules` without re-pasting repository-wide rules.
   - Clarify Step 4 (`Independent Reviewer`) across both harnesses per `TASK-0085` (read-only Git inspection via `independent-reviewer` in Claude Code, and Antigravity's read-only reviewer protocol in `docs/operations/harness/antigravity.md`, omitting subagent traceability footers per `MODEL_ROUTING.md` Rule 7).
   - Keep `.claude/skills/*` `description` frontmatter identical to `.agents/skills/*` and simplify link-resolution instructions.

## File Scope

- **Files to read before starting:** `scripts/task-sync.mjs` (lines 1–120 and CLI dispatch), `.agents/skills/github-task-planner/SKILL.md`, `.agents/skills/github-task-runner/SKILL.md`, `.claude/skills/github-task-runner/SKILL.md`
- **Files to create / modify:**
  - Modify `scripts/task-sync.mjs`
  - Modify `scripts/task-sync.test.mjs`
  - Modify `.agents/skills/github-task-planner/SKILL.md`
  - Modify `.agents/skills/github-task-runner/SKILL.md`
  - Modify `.claude/skills/github-task-planner/SKILL.md`
  - Modify `.claude/skills/github-task-runner/SKILL.md`
- **Files NOT to touch:** `docs/operations/*` (`TASK-0084`, `TASK-0085`), `docs/INDEX.md` (`TASK-0087`)

## Execution Plan

1. Design pure parsing/command-plan helpers in `scripts/task-sync.mjs` for `create-issue` (extracting title, area -> `area:*` label mapping, parent `#M`, dependencies from canonical `.md` files, and backfilling `` - **Tracking Issue:** `#N` ``).
2. Add unit tests in `scripts/task-sync.test.mjs` covering `--dry-run`, area label mapping (`apps/mobile` -> `area:mobile`, `packages/api-client` -> `area:api-client`, etc.), `Tracking Issue` backfill idempotency (refusing or skipping if `#N` is already present unless forced), and parent `#M` sub-issue payload generation.
3. Update `.agents/skills/github-task-planner/SKILL.md` Steps 4–5 to use `node scripts/task-sync.mjs create-issue`.
4. Slim `.agents/skills/github-task-runner/SKILL.md` and synchronize `.claude/skills/{github-task-planner,github-task-runner}/SKILL.md`.

## Verification and Test Plan

- **Commands to run:** `node --test scripts/task-sync.test.mjs`; `node scripts/task-sync.mjs create-issue TASK-0078 ready --summary "smoke dry run" --dry-run` (verifies read-only dry run on an existing task); verify `description` parity between `.agents/skills/*` and `.claude/skills/*` and check all links.
- **Expected verification outcomes:** all tests in `scripts/task-sync.test.mjs` pass; zero PowerShell-only blocks remain in `.agents/skills/`; wrapper descriptions match 1:1.

## Security and Data Impact

- **Data / Auth / Storage:** none. Uses `execFileSync('gh', ...)` array arguments and `input:` JSON stdin (preventing shell-injection via titles/summaries) and never reads or prints tokens.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** running `create-issue` twice on a file that already has `` - **Tracking Issue:** `#N` `` could create a duplicate GitHub Issue — guard `create-issue` so it errors cleanly if `parseTrackingIssue(text)` already returns a number!
- **Rollback strategy:** revert `scripts/task-sync.mjs`, `scripts/task-sync.test.mjs`, and the 4 `SKILL.md` files.

## Review

- [x] Independent review verdict: `PASS — Round 2 (resolved Round 1 findings: template-style Derived Tasks link regex, Tracking Issue backfill regex alignment, US-NNNN/archive unit tests, multi-backtick parsing, archive dir filtering).`
